import { describe, expect, it } from 'vitest';

import type { Collection } from '../../../apps/web/src/features/collections/collection.type';
import { buildExportLayout } from '../../../apps/web/src/features/export/export-layout';
import { exportManifestSchema } from '../../../apps/web/src/features/export/export-manifest';
import type { ImportFile } from '../../../apps/web/src/features/import/import.type';
import { buildImportPlan } from '../../../apps/web/src/features/import/import-plan';
import type { Source } from '../../../apps/web/src/features/sources/source.type';

// Names chosen to collide after the export cleans them: case, NFC/NFD, unsafe characters, reserved words.
const NAMES = [
  'Moodboard',
  'moodboard',
  'MOODBOARD',
  'Café',
  'Café',
  'a/b',
  'a-b',
  'a:b',
  '..',
  '.hidden',
  'trailing. ',
  'CON',
  'library.json',
  'Unsorted',
  '咖啡 😀',
  'x'.repeat(200),
  ' ',
];

const RUNS = 500;

describe('export, then import, gives the same library (random libraries)', () => {
  it(`holds R1–R4 for ${RUNS} random libraries`, () => {
    const broken = new Map<string, { seed: number; detail: string }>();
    for (let seed = 1; seed <= RUNS; seed += 1) {
      for (const problem of checkRoundTrip(seed)) {
        const [code] = problem.split(' ');
        if (!broken.has(code)) broken.set(code, { seed, detail: problem });
      }
    }
    expect([...broken.values()]).toEqual([]);
  });
});

// *** checkRoundTrip ***
function checkRoundTrip(seed: number): string[] {
  const random = mulberry32(seed);
  const { collections, sources, bytes } = randomLibrary(random);
  const layout = buildExportLayout(collections, sources, new Date(2026, 11, 9));
  // Through JSON and the schema, like a real unzipped export.
  const manifest = exportManifestSchema.parse(
    JSON.parse(JSON.stringify(layout.manifest)),
  );
  const files: ImportFile[] = layout.files.map((file) => ({
    path: `${layout.rootName}/${file.path}`,
    file: new File(
      ['text' in file ? file.text : (bytes.get(file.sourceId) ?? '')],
      file.path.split('/').at(-1) ?? file.path,
    ),
  }));
  let nextId = 0;
  const newId = () => `new-${(nextId += 1)}`;
  const empty = {
    collectionIds: new Set<string>(),
    sourceIds: new Set<string>(),
  };
  const plan = buildImportPlan({
    files,
    manifest,
    existing: empty,
    newId,
    now: new Date(),
  });

  const problems = [
    ...checkCollections(collections, plan.collections),
    ...checkSources(sources, plan, bytes),
  ];

  const again = buildImportPlan({
    files,
    manifest,
    existing: {
      collectionIds: new Set(collections.map(({ id }) => id)),
      sourceIds: new Set(sources.map(({ id }) => id)),
    },
    newId,
    now: new Date(),
  });
  if (again.collections.length > 0 || again.items.length > 0)
    problems.push('R4 a second import of the same export adds records again');
  if (again.existingCount !== sources.length)
    problems.push(
      `R4 existingCount ${again.existingCount} != ${sources.length}`,
    );

  return problems.map((problem) => `${problem} (seed ${seed})`);
}

// *** checkCollections ***
function checkCollections(before: Collection[], after: Collection[]): string[] {
  const shape = ({ id, name, parentId, color }: Collection) => ({
    id,
    name,
    parentId,
    color,
  });
  const expected = JSON.stringify(before.map(shape));
  const actual = JSON.stringify(after.map(shape));
  return expected === actual
    ? []
    : [`R1 collections changed: ${expected} -> ${actual}`];
}

// *** checkSources ***
function checkSources(
  before: Source[],
  plan: ReturnType<typeof buildImportPlan>,
  bytes: Map<string, string>,
): string[] {
  const problems: string[] = [];
  if (plan.skippedCount !== 0) problems.push(`R2 skipped ${plan.skippedCount}`);
  const records = new Map(
    plan.items.flatMap((item) =>
      item.kind === 'record' ? [[item.source.id, item]] : [],
    ),
  );
  for (const source of before) {
    const item = records.get(source.id);
    if (!item) {
      problems.push(`R2 source ${source.id} (${source.kind}) is lost`);
      continue;
    }
    const { name, kind, url, note, tags, collectionIds } = item.source;
    const same =
      name === source.name &&
      kind === source.kind &&
      url === source.url &&
      note === source.note &&
      JSON.stringify(tags) === JSON.stringify(source.tags) &&
      JSON.stringify(collectionIds) === JSON.stringify(source.collectionIds);
    if (!same) problems.push(`R2 source ${source.id} fields changed`);
    // R3 catches two sources whose cleaned names collide and swap files.
    if (source.storageKey && item.file?.size !== bytes.get(source.id)?.length)
      problems.push(`R3 source ${source.id} came back with another file`);
    if (
      source.text &&
      item.text?.file.size !== new Blob([source.text.body]).size
    )
      problems.push(`R3 source ${source.id} came back with another text`);
  }
  return problems;
}

// *** randomLibrary ***
function randomLibrary(random: () => number) {
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];
  const collections: Collection[] = [];
  for (let index = 0; index < Math.floor(random() * 8); index += 1) {
    collections.push({
      id: `c${index}`,
      name: pick(NAMES),
      // Only earlier ids, so the tree has no loop (import loops are a known counterexample, see SKILL.md).
      parentId:
        index > 0 && random() < 0.6 ? `c${Math.floor(random() * index)}` : null,
      color: null,
      saveCount: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
    });
  }

  const sources: Source[] = [];
  const bytes = new Map<string, string>();
  for (let index = 0; index < Math.floor(random() * 10); index += 1) {
    const id = `s${index}`;
    const kind = pick(['image', 'video', 'website', 'text'] as const);
    const collectionIds = [
      ...new Set(
        collections.filter(() => random() < 0.3).map(({ id: cid }) => cid),
      ),
    ];
    // A distinct length per source, so a swapped file shows up as a size mismatch.
    const content = `bytes-${id}-${'#'.repeat(index)}`;
    const hasFile = kind === 'image' || kind === 'video' || random() < 0.5;
    if (hasFile) bytes.set(id, content);
    sources.push({
      id,
      name: pick(NAMES),
      url: kind === 'website' ? `https://example.com/${index}` : null,
      note: random() < 0.3 ? 'a note' : null,
      tags: random() < 0.3 ? ['style:minimal'] : [],
      collectionIds,
      kind,
      ...(kind === 'text' && {
        text: {
          body: `body ${id} ${'~'.repeat(index)}`,
          format: 'plain' as const,
          fileName: 'a.txt',
        },
      }),
      fileName: hasFile ? (kind === 'video' ? 'clip.mp4' : 'pic.png') : '',
      mimeType: hasFile ? (kind === 'video' ? 'video/mp4' : 'image/png') : '',
      sizeBytes: content.length,
      width: null,
      height: null,
      durationSeconds: null,
      storageKey: hasFile ? `key-${id}` : null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
    });
  }
  return { collections, sources, bytes };
}

// *** mulberry32 ***
function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
