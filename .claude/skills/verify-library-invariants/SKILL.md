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

Each takes a few seconds. They use the real actions and the real store (`fake-indexeddb`); only OPFS media files are a `Map`. They are not part of `pnpm --filter web test` or CI, because one of them fails today on purpose (see below).

A failure prints the shortest example found for each broken rule: the seed, the step, and the actions that led there.

## The rules

`library-invariants.verify.test.ts`: 300 runs × 40 random steps. Every action kind runs more than 200 times.

| Code | Rule                                                                                           | Today      |
| ---- | ---------------------------------------------------------------------------------------------- | ---------- |
| I1   | No collection is its own ancestor                                                              | Holds      |
| I2   | A live collection's parent is null or live                                                     | **Broken** |
| I3   | A live save is filed only in live collections (after `fetchAllCollections` heals pending ones) | Holds      |
| I4   | No duplicate ids in `collectionIds`                                                            | Holds      |
| I5   | Every record with a `storageKey` still has its file                                            | Holds      |
| I6   | `updatedAt` ≥ `createdAt`                                                                      | Holds      |
| I7   | No file without a record                                                                       | Holds      |
| I8   | Trashed saves never show in the library, and every live save does                              | Holds      |
| I9   | A card's `saveCount` equals what opening it shows, with and without subfolders                 | Holds      |
| I10  | A card's previews are saves that opening it shows                                              | Holds      |
| A1   | Trash sets `deletedAt` and keeps the file                                                      | Holds      |
| A2   | Restore clears `deletedAt`                                                                     | Holds      |
| A3   | Empty trash removes the record and its file                                                    | Holds      |

`export-import-roundtrip.verify.test.ts`: 500 random libraries with names picked to collide after export cleans them (case, NFC/NFD, `/`, `..`, `CON`, `library.json`, emoji, 200 characters).

| Code | Rule                                                                 | Today |
| ---- | -------------------------------------------------------------------- | ----- |
| R1   | Collections come back with the same id, name, parent and color       | Holds |
| R2   | Every source comes back with the same fields, and nothing is skipped | Holds |
| R3   | Every source comes back with its own file and text, not a neighbor's | Holds |
| R4   | Importing the same export again adds nothing                         | Holds |

"Holds" means no counterexample in these runs, not a proof. Each check was tested by breaking the code on purpose (trash keeps the folder link, restore does nothing, empty skips files, count ignores subfolders, trash does nothing, no name-collision suffix, import drops parents); every one of those breaks was caught.

## Counterexamples found

1. **Create inside a folder while that folder is deleted (I2).** `createCollection(child of P)` and `deleteCollection(P)` at the same time leave a live folder under a deleted parent. The child never shows up in the tree, and its saves are lost from view. Cause: `createCollection` checks the parent and writes outside `withLibraryLock`, while `deleteCollection` runs inside it. Two tabs, or a slow click, are enough.
2. **The same orphan through sync (reasoned, not run).** Device A deletes P while device B creates a child in P. `applyServerRecords` merges each record alone, with no parent check, so both devices end with the I2 orphan.
3. **A parent loop from `library.json` (I1).** A hand-edited file with `A.parent = B` and `B.parent = A` imports as is. `collectBranchIds` then never returns and the library page freezes. `formal-verify-collection-tree` reproduces it.

## Fixes, not applied yet

- Run `createCollection` inside `withLibraryLock`, and check that the parent is live there. Fixes 1.
- In `finishPendingDeletes`, treat a live collection under a deleted or missing parent as deleted too. Fixes 1 and 2 for data already broken.
- In `toCollectionRecord`, drop a parent that closes a loop, and give `collectBranchIds` a visited set. Fixes 3.

After a fix, both commands should pass. Then add them to CI.
