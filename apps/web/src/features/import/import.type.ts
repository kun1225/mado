import type { Collection } from '#/features/collections/collection.type';
import type { ExportManifest } from '#/features/export/export.type';
import type { FontSourceGroup } from '#/features/sources/font-source.type';
import type { Source } from '#/features/sources/source.type';
import type { TextSourceFormat } from '#/features/sources/text-source.type';

/** `path` starts with the picked folder's name, like `Trip/Day 1/beach.jpg`. */
export type ImportFile = {
  path: string;
  file: File;
};

/** A stored file of a source and the media key it is saved under. */
export type ImportMediaFile = {
  key: string;
  file: File;
};

/** Trash included, so a trashed source is never brought back as a copy. */
export type ImportExistingIds = {
  collectionIds: ReadonlySet<string>;
  sourceIds: ReadonlySet<string>;
};

export type ImportPlanInput = {
  files: ImportFile[];
  manifest: ExportManifest | null;
  existing: ImportExistingIds;
  newId: () => string;
  now: Date;
};

/** The plan stays pure, so the body is read from `file` only when the source is saved. */
export type ImportTextFile = {
  file: File;
  format: TextSourceFormat;
  fileName: string;
};

/**
 * `record` comes from `library.json` and keeps its id. `file` is its media or
 * thumbnail, `text` is the body of a text source, and `fontFiles[i]` is the
 * file of `source.font.faces[i]`.
 * `file` comes from a plain folder and goes through `createSource`, and
 * `font` is a family of loose font files from one folder.
 */
export type ImportItem =
  | {
      kind: 'record';
      source: Source;
      file: File | null;
      text: ImportTextFile | null;
      fontFiles: File[];
    }
  | { kind: 'file'; file: File; collectionId: string | null }
  | { kind: 'font'; group: FontSourceGroup; collectionId: string | null };

export type ImportPlan = {
  collections: Collection[];
  items: ImportItem[];
  /** Sources whose id is already in this library. */
  existingCount: number;
  /** Files that are not images, videos or text, or sources whose file is gone. */
  skippedCount: number;
};

export type ImportProgress = {
  done: number;
  total: number;
};

export type ImportResult = {
  sourceCount: number;
  collectionCount: number;
  existingCount: number;
  skippedCount: number;
  failedCount: number;
  /** A broken `library.json` falls back to the folder rule. */
  manifestUnreadable: boolean;
  /** Only plain-folder files. Files from an export were compressed before. */
  newSources: Source[];
};
