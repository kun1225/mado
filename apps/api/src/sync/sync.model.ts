import {
  bigint,
  index,
  jsonb,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';

import { user } from '../auth/auth.model.js';
import type { SyncKind, SyncRecordData } from './sync.type.js';

// One sequence for every user: a version only has to grow, not be dense.
export const libraryRecordVersion = pgSequence('library_record_version_seq');

export const libraryRecord = pgTable(
  'library_record',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    // Made on the device, so a record keeps one id everywhere.
    id: uuid('id').notNull(),
    kind: text('kind').$type<SyncKind>().notNull(),
    data: jsonb('data').$type<SyncRecordData>(),
    // Number mode is safe: the sequence would need 2^53 writes to overflow it.
    version: bigint('version', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    index('library_record_user_id_version_idx').on(table.userId, table.version),
  ],
);
