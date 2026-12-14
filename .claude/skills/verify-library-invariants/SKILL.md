---
name: verify-library-invariants
description: Runs thousands of random user actions (create, delete, file, trash, restore, empty, and races between them) on the real IndexedDB store, and random libraries through export then import, and checks the rules the library data must always keep. Use when you change collection.actions.ts, source.actions.ts, the trash, counts or previews, export-layout.ts or import-plan.ts.
---

# Verify the library invariants

## Run it

From the repo root:

```bash
pnpm --filter web exec vitest run --config vitest.verify.config.ts library-invariants
```

```bash
pnpm --filter web exec vitest run --config vitest.verify.config.ts roundtrip
```

Each takes a few seconds. They use the real actions and the real store (`fake-indexeddb`); only OPFS media files are a `Map`. They are not part of `pnpm --filter web test` or CI: they take longer than the unit tests. Every rule below holds today.

A failure prints the shortest example found for each broken rule: the seed, the step, and the actions that led there.

## The rules

`library-invariants.verify.test.ts`: 300 runs × 40 random steps. Every action kind runs more than 200 times.

| Code | Rule                                                                                           | Today |
| ---- | ---------------------------------------------------------------------------------------------- | ----- |
| I1   | No collection is its own ancestor                                                              | Holds |
| I2   | A live collection's parent is null or live                                                     | Holds |
| I3   | A live save is filed only in live collections (after `fetchAllCollections` heals pending ones) | Holds |
| I4   | No duplicate ids in `collectionIds`                                                            | Holds |
| I5   | Every record with a `storageKey` still has its file                                            | Holds |
| I6   | `updatedAt` ≥ `createdAt`                                                                      | Holds |
| I7   | No file without a record                                                                       | Holds |
| I8   | Trashed saves never show in the library, and every live save does                              | Holds |
| I9   | A card's `saveCount` equals what opening it shows, with and without subfolders                 | Holds |
| I10  | A card's previews are saves that opening it shows                                              | Holds |
| A1   | Trash sets `deletedAt` and keeps the file                                                      | Holds |
| A2   | Restore clears `deletedAt`                                                                     | Holds |
| A3   | Empty trash removes the record and its file                                                    | Holds |

`export-import-roundtrip.verify.test.ts`: 500 random libraries with names picked to collide after export cleans them (case, NFC/NFD, `/`, `..`, `CON`, `library.json`, emoji, 200 characters).

| Code | Rule                                                                 | Today |
| ---- | -------------------------------------------------------------------- | ----- |
| R1   | Collections come back with the same id, name, parent and color       | Holds |
| R2   | Every source comes back with the same fields, and nothing is skipped | Holds |
| R3   | Every source comes back with its own file and text, not a neighbor's | Holds |
| R4   | Importing the same export again adds nothing                         | Holds |

"Holds" means no counterexample in these runs, not a proof. Each check was tested by breaking the code on purpose (trash keeps the folder link, restore does nothing, empty skips files, count ignores subfolders, trash does nothing, no name-collision suffix, import drops parents); every one of those breaks was caught.

## Counterexamples found, and fixed

1. **Create inside a folder while that folder is deleted (I2).** `deleteCollection(P)`, then `createCollection(child of P)` one microtask later, left a live folder under a deleted parent. The folder never showed in the tree, and its saves were lost from view. Cause: `createCollection` checked the parent and wrote outside `withLibraryLock`. **Fix:** `createCollection` now runs inside the lock.
2. **The same orphan through sync (reasoned, not run).** Device A deletes P while device B creates a child in P. `applyServerRecords` merges each record alone, with no parent check. **Fix:** `fetchAllCollections` deletes a live folder that has a deleted ancestor (`deleteOrphans`), and its saves go to the trash. A missing parent is left alone, since sync may bring it later.
3. **A parent loop from `library.json` (I1).** A hand-edited file with `A.parent = B` and `B.parent = A` imported as is, and `collectBranchIds` never returned, so the library page froze. **Fix:** `buildImportPlan` moves the first collection of a loop to the top, and `collectBranchIds` visits each folder once.

Each fix has a unit test in `collection.actions.test.ts` or `import-plan.test.ts`. Each test was run against the old code and failed there.
