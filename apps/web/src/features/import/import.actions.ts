import type { Collection } from '#/features/collections/collection.type';
import type { ExportManifest } from '#/features/export/export.type';
import { exportManifestSchema } from '#/features/export/export-manifest';
import { createFontSource } from '#/features/sources/font.actions';
import type { FontSourceResult } from '#/features/sources/font-source.type';
import { createSource } from '#/features/sources/source.actions';
import type { Source } from '#/features/sources/source.type';
import {
  deleteMediaFile,
  writeMediaFile,
} from '#/features/sources/source-media';
import { textBodySchema } from '#/features/sources/text-source';
import type { TextSourceContent } from '#/features/sources/text-source.type';
import { getLibraryStore } from '#/features/storage/library-store';

import type {
  ImportExistingIds,
  ImportFile,
  ImportItem,
  ImportMediaFile,
  ImportProgress,
  ImportResult,
  ImportTextFile,
} from './import.type';
import { buildImportPlan, findManifestFile } from './import-plan';

/**
 * Saves one source at a time: a picked folder can be many GB, and the browser
 * only reads each file from disk when we ask for it.
 */
export async function importLibrary(
  pickedFiles: File[],
  onProgress: (progress: ImportProgress) => void,
): Promise<ImportResult> {
  const files = pickedFiles.map(toImportFile);
  const { manifest, unreadable } = await readManifest(files);
  const plan = buildImportPlan({
    files,
    manifest,
    existing: await readExistingIds(),
    newId: () => crypto.randomUUID(),
    now: new Date(),
  });
  // First, so every source's collections exist when it shows up.
  await saveCollections(plan.collections);

  const saved: Source[] = [];
  let failedCount = 0;
  for (const [index, item] of plan.items.entries()) {
    try {
      const { source, error } = await saveItem(item);
      saved.push(source);
      // A font family saves with some styles skipped; count it like a failed file.
      if (error !== undefined) throw error;
    } catch (error) {
      // Every later file would fail the same way.
      if (isQuotaError(error)) throw error;
      console.error('Failed to import a file', error);
      failedCount += 1;
    }
    onProgress({ done: index + 1, total: plan.items.length });
  }

  return {
    sourceCount: saved.length,
    collectionCount: plan.collections.length,
    existingCount: plan.existingCount,
    skippedCount: plan.skippedCount,
    failedCount,
    manifestUnreadable: unreadable,
    newSources: manifest ? [] : saved,
  };
}

/** Our own errors wrap the browser's, so the whole `cause` chain is checked. */
export function isQuotaError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'QuotaExceededError' || isQuotaError(error.cause);
}

// *** toImportFile ***
function toImportFile(file: File): ImportFile {
  return { path: file.webkitRelativePath || file.name, file };
}

// *** readManifest ***
// Users can edit `library.json` by hand, so a broken one falls back to the folder rule.
async function readManifest(
  files: ImportFile[],
): Promise<{ manifest: ExportManifest | null; unreadable: boolean }> {
  const file = findManifestFile(files);
  if (!file) return { manifest: null, unreadable: false };

  try {
    const manifest = exportManifestSchema.parse(JSON.parse(await file.text()));
    return { manifest, unreadable: false };
  } catch {
    return { manifest: null, unreadable: true };
  }
}

// *** readExistingIds ***
// Trash included, so a trashed source is not brought back as a copy. A deleted
// collection is left out, so the import brings it back instead of linking
// sources to a collection that the next list would trash them from.
async function readExistingIds(): Promise<ImportExistingIds> {
  const store = getLibraryStore();
  const [collections, sources] = await Promise.all([
    store.listCollections(),
    store.listSources(),
  ]);

  return {
    collectionIds: new Set(
      collections.filter(({ deletedAt }) => !deletedAt).map(({ id }) => id),
    ),
    sourceIds: new Set(sources.map(({ id }) => id)),
  };
}

// *** saveCollections ***
async function saveCollections(collections: Collection[]): Promise<void> {
  if (collections.length === 0) return;

  await getLibraryStore().putCollections(collections);
}

// *** saveItem ***
async function saveItem(item: ImportItem): Promise<FontSourceResult> {
  if (item.kind === 'file') {
    const source = await createSource({
      file: item.file,
      collectionId: item.collectionId,
    });
    return { source, error: undefined };
  }
  if (item.kind === 'font') {
    return createFontSource(item.group, item.collectionId);
  }

  const { file, fontFiles } = item;
  // Read before writing the thumbnail, so a broken text leaves no file behind.
  const source: Source = item.text
    ? { ...item.source, text: await readImportText(item.text) }
    : item.source;
  const faces = source.font?.faces ?? [];

  await saveSourceWithFiles(source, [
    ...(file && source.storageKey ? [{ key: source.storageKey, file }] : []),
    ...faces.map((face, index) => ({
      key: face.storageKey,
      file: fontFiles[index],
    })),
  ]);

  return { source, error: undefined };
}

// *** saveSourceWithFiles ***
/** Files first, so a card never shows a missing file. A failed save leaves no file behind. */
export async function saveSourceWithFiles(
  source: Source,
  files: ImportMediaFile[],
): Promise<void> {
  const written: string[] = [];

  try {
    for (const { key, file } of files) {
      // Tracked before each write, since a failed write can leave a partial file.
      written.push(key);
      await writeMediaFile(key, file);
    }
    // `addSource`, not a put: another tab may have saved this id since we checked.
    await getLibraryStore().addSource(source);
  } catch (error) {
    // Settled, so a failed cleanup never hides why the save failed.
    await Promise.allSettled(written.map((key) => deleteMediaFile(key)));
    throw new Error(`Failed to save "${source.name}".`, { cause: error });
  }
}

// *** readImportText ***
async function readImportText(
  text: ImportTextFile,
): Promise<TextSourceContent> {
  return {
    body: textBodySchema.parse(await text.file.text()),
    format: text.format,
    fileName: text.fileName,
  };
}
