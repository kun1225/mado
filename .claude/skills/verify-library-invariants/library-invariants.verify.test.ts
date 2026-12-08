import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Collection } from '../../../apps/web/src/features/collections/collection.type';
import type { Source } from '../../../apps/web/src/features/sources/source.type';

// Why random walks over the real actions: the invariants are about what many
// actions leave behind together, so each step runs one action (or two at once,
// to find races) and then checks every invariant on the real IndexedDB store.
const RUNS = 300;
const ACTION_KINDS = [
  'create',
  'deleteCollection',
  'save',
  'file',
  'unfile',
  'trash',
  'restore',
  'empty',
  'create||',
  'deleteCollection||',
];
const STEPS = 40;

// OPFS is the only edge: an in-memory map stands in for the media folder.
const mediaFiles = new Map<string, Blob>();
vi.mock('../../../apps/web/src/features/sources/source-media', () => ({
  isMediaStorageSupported: false,
  compressMedia: (file: File) => Promise.resolve(file),
  writeMediaFile: (key: string, file: File) => {
    mediaFiles.set(key, file);
    return Promise.resolve();
  },
  readMediaFile: (key: string) => {
    const file = mediaFiles.get(key);
    return file ? Promise.resolve(file) : Promise.reject(new Error('missing'));
  },
  deleteMediaFile: (key: string) => {
    mediaFiles.delete(key);
    return Promise.resolve();
  },
  fetchSitePreview: vi.fn(),
  fetchSiteImage: vi.fn(),
  downloadSiteVideo: vi.fn(),
}));

type Collections =
  typeof import('../../../apps/web/src/features/collections/collection.actions');
type Sources =
  typeof import('../../../apps/web/src/features/sources/source.actions');
type Store = ReturnType<
  typeof import('../../../apps/web/src/features/storage/library-store').getLibraryStore
>;

let collections: Collections;
let sources: Sources;
let store: Store;

beforeEach(resetLibrary);

// *** resetLibrary ***
// A fresh database and fresh modules, because the app caches its open connection.
async function resetLibrary() {
  vi.resetModules();
  actionFailures.length = 0;
  indexedDB = new IDBFactory();
  mediaFiles.clear();
  collections =
    await import('../../../apps/web/src/features/collections/collection.actions');
  sources =
    await import('../../../apps/web/src/features/sources/source.actions');
  store = (
    await import('../../../apps/web/src/features/storage/library-store')
  ).getLibraryStore();
}

describe('library invariants under random actions', () => {
  it(`holds every invariant over ${RUNS} runs of ${STEPS} steps`, async () => {
    const failures: string[] = [];
    const seen = new Map<string, number>();

    // The first example of each broken invariant, shortest first, so one bug does not hide another.
    const firstByInvariant = new Map<string, string>();

    for (let seed = 1; seed <= RUNS; seed++) {
      await resetLibrary();
      const random = mulberry32(seed);
      const log: string[] = [];

      for (let step = 0; step < STEPS; step++) {
        const action = await runRandomAction(random);
        log.push(action);
        const kind = action.split('(')[0] + (action.includes('||') ? '||' : '');
        seen.set(kind, (seen.get(kind) ?? 0) + 1);
        const broken = await findBrokenInvariants();
        if (broken.length > 0) {
          for (const line of broken) {
            const code = line.split(' ')[0];
            const example = `seed ${seed}, step ${step + 1}: ${log.join(' → ')}\n  ${line}`;
            const known = firstByInvariant.get(code);
            if (!known || example.length < known.length)
              firstByInvariant.set(code, example);
          }
          break;
        }
      }
    }

    failures.push(
      ...[...firstByInvariant.keys()]
        .sort()
        .map((code) => firstByInvariant.get(code) as string),
    );
    expect(failures, 'invariants broke; one shortest example each').toEqual([]);
    // The walk really did every kind of action, many times, so a pass means something.
    for (const kind of ACTION_KINDS)
      expect(seen.get(kind) ?? 0, `${kind} ran`).toBeGreaterThan(200);
  }, 120_000);
});

// *** runRandomAction ***
async function runRandomAction(random: () => number): Promise<string> {
  const all = await store.listCollections();
  const live = all.filter((collection) => !collection.deletedAt);
  const records = await store.listSources();
  const pick = <T>(items: T[]): T | undefined =>
    items[Math.floor(random() * items.length)];
  const roll = random();

  // Errors are fine: an action may refuse. Only the state it leaves counts.
  const quietly = (task: Promise<unknown>) => task.catch(() => undefined);

  if (roll < 0.2) {
    const parent = random() < 0.5 ? pick(live) : undefined;
    await quietly(collections.createCollection({ parentId: parent?.id }));
    return `create(${short(parent?.id)})`;
  }
  if (roll < 0.3) {
    const target = pick(live);
    if (!target) return 'skip';
    await quietly(collections.deleteCollection(target.id));
    return `deleteCollection(${short(target.id)})`;
  }
  if (roll < 0.5) {
    const ids = live.filter(() => random() < 0.4).map(({ id }) => id);
    const id = crypto.randomUUID();
    await seedSource(id, ids);
    return `save(${ids.map(short).join('+') || 'none'})`;
  }
  if (roll < 0.6) {
    const source = pick(records);
    const target = pick(live);
    if (!source || !target) return 'skip';
    const add = random() < 0.6;
    await quietly(
      sources.updateSource(source.id, {
        [add ? 'addCollectionIds' : 'removeCollectionIds']: [target.id],
      }),
    );
    return `${add ? 'file' : 'unfile'}(${short(source.id)},${short(target.id)})`;
  }
  if (roll < 0.7) {
    const source = pick(records);
    if (!source) return 'skip';
    await quietly(sources.deleteSources([source.id]));
    await expectRecord(
      source.id,
      (record) => !!record?.deletedAt,
      'A1 trash did not trash',
    );
    return `trash(${short(source.id)})`;
  }
  if (roll < 0.78) {
    const source = pick(records.filter(({ deletedAt }) => deletedAt));
    if (!source) return 'skip';
    await quietly(sources.restoreSources([source.id]));
    await expectRecord(
      source.id,
      (record) => record?.deletedAt === null,
      'A2 restore did not restore',
    );
    return `restore(${short(source.id)})`;
  }
  if (roll < 0.84) {
    const source = pick(records.filter(({ deletedAt }) => deletedAt));
    if (!source) return 'skip';
    await quietly(sources.hardDeleteSources([source.id]));
    await expectRecord(
      source.id,
      (record) => record === undefined,
      'A3 emptying the trash kept the record',
    );
    return `empty(${short(source.id)})`;
  }
  if (roll < 0.92) {
    // Race: a folder made inside a parent while that parent is deleted (two tabs, or a slow click).
    const parent = pick(live);
    if (!parent) return 'skip';
    const create = () =>
      quietly(collections.createCollection({ parentId: parent.id }));
    const remove = () => quietly(collections.deleteCollection(parent.id));
    // Both start orders, because which read reaches IndexedDB first decides the race.
    await Promise.all(
      random() < 0.5 ? [create(), remove()] : [remove(), create()],
    );
    return `create(${short(parent.id)})||deleteCollection(${short(parent.id)})`;
  }
  // Race: a save filed into a folder while that folder is deleted.
  const source = pick(records.filter(({ deletedAt }) => !deletedAt));
  const target = pick(live);
  if (!source || !target) return 'skip';
  const remove = () => quietly(collections.deleteCollection(target.id));
  const file = () =>
    quietly(sources.updateSource(source.id, { addCollectionIds: [target.id] }));
  await Promise.all(random() < 0.5 ? [remove(), file()] : [file(), remove()]);
  return `deleteCollection(${short(target.id)})||file(${short(source.id)},${short(target.id)})`;
}

// *** expectRecord ***
// What one action promises about the save it touched, on top of the invariants.
const actionFailures: string[] = [];

async function expectRecord(
  id: string,
  holds: (record: Source | undefined) => boolean,
  message: string,
) {
  if (!holds(await store.getSource(id)))
    actionFailures.push(`${message}: ${short(id)}`);
}

// *** findBrokenInvariants ***
async function findBrokenInvariants(): Promise<string[]> {
  const broken: string[] = actionFailures.splice(0);
  const all = (await store.listCollections()) as Collection[];
  const byId = new Map(all.map((collection) => [collection.id, collection]));
  const isLive = (id: string | null) =>
    !!id && !byId.get(id)?.deletedAt && byId.has(id);

  // I1 Collections form a tree: walking up from any folder ends.
  for (const collection of all) {
    const seen = new Set<string>();
    let current: string | null = collection.id;
    while (current && byId.has(current)) {
      if (seen.has(current)) {
        broken.push(`I1 parent loop through ${short(collection.id)}`);
        break;
      }
      seen.add(current);
      current = byId.get(current)?.parentId ?? null;
    }
  }
  if (broken.length > 0) return broken; // Every check below walks the tree.

  // I2 A live folder sits at the top or inside a live folder, so it can be reached in the UI.
  for (const collection of all) {
    if (collection.deletedAt || collection.parentId === null) continue;
    if (!isLive(collection.parentId))
      broken.push(
        `I2 live ${short(collection.id)} is inside deleted or missing ${short(collection.parentId)}`,
      );
  }

  // Reading the list is what users do, and it finishes interrupted deletes, so check after it.
  const listed = await collections.fetchAllCollections();
  const records = await store.listSources();
  const allAfter = await store.listCollections();
  const liveIds = new Set(
    allAfter.filter((c) => !c.deletedAt).map(({ id }) => id),
  );

  for (const source of records) {
    // I3 A save in the library is filed only in live folders.
    if (!source.deletedAt) {
      const dangling = source.collectionIds.filter((id) => !liveIds.has(id));
      if (dangling.length > 0)
        broken.push(
          `I3 live save ${short(source.id)} filed in gone ${dangling.map(short).join(',')}`,
        );
    }
    // I4 No folder twice in one save.
    if (new Set(source.collectionIds).size !== source.collectionIds.length)
      broken.push(`I4 save ${short(source.id)} lists a folder twice`);
    // I5 Every kept record (live or in the trash) still has its file.
    if (source.storageKey && !mediaFiles.has(source.storageKey))
      broken.push(`I5 save ${short(source.id)} lost its file`);
    // I6 Time moves forward.
    if (source.updatedAt < source.createdAt)
      broken.push(`I6 save ${short(source.id)} updated before created`);
  }

  // I7 Emptying the trash leaves no file behind.
  const keys = new Set(records.map(({ storageKey }) => storageKey));
  for (const key of mediaFiles.keys())
    if (!keys.has(key)) broken.push(`I7 orphan file ${short(key)}`);

  // I8 The trash never shows in the library, and the library shows every live save.
  const visible = await sources.fetchAllSources();
  const visibleIds = new Set(visible.map(({ id }) => id));
  for (const source of records)
    if (visibleIds.has(source.id) === !!source.deletedAt)
      broken.push(
        `I8 save ${short(source.id)} shown=${visibleIds.has(source.id)} trashed=${!!source.deletedAt}`,
      );

  // I9 A folder card's count is the number of saves its page shows, with and without subfolders.
  for (const includeFolders of [true, false]) {
    const cards = includeFolders
      ? listed
      : await collections.fetchAllCollections({ includeFolders });
    for (const card of cards) {
      const page = await sources.fetchSourcesByCollection(card.id, {
        includeFolders,
      });
      if (page.length !== card.saveCount)
        broken.push(
          `I9 ${short(card.id)} card says ${card.saveCount}, page shows ${page.length} (includeFolders=${includeFolders})`,
        );
      // I10 A card's previews come from its own page.
      const pageIds = new Set(page.map(({ id }) => id));
      const previews = collections.pickPreviewSources(
        listed,
        visible,
        card.id,
        { includeFolders },
      );
      for (const preview of previews)
        if (!pageIds.has(preview.id))
          broken.push(
            `I10 ${short(card.id)} previews ${short(preview.id)}, which its page does not show`,
          );
    }
  }

  return broken;
}

// *** seedSource ***
// What createSource leaves behind for an image, without decoding one.
async function seedSource(id: string, collectionIds: string[]) {
  const now = new Date().toISOString();
  mediaFiles.set(id, new Blob(['x']));
  const source: Source = {
    id,
    name: 'shot',
    url: null,
    note: null,
    tags: [],
    collectionIds,
    kind: 'image',
    fileName: 'shot.png',
    mimeType: 'image/png',
    sizeBytes: 1,
    width: 10,
    height: 10,
    durationSeconds: null,
    storageKey: id,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  await store.putSources([source]);
}

// *** short ***
function short(id: string | null | undefined): string {
  return id ? id.slice(0, 4) : 'top';
}

// *** mulberry32 ***
// Seeded, so a failing log replays exactly.
function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
