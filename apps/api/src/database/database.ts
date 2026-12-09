import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import * as schema from './schema.js';

export function createDatabase(
  connectionString: string,
  options: Omit<pg.PoolConfig, 'connectionString'> = {},
) {
  const pool = new pg.Pool({ connectionString, ...options });
  return { db: drizzle(pool, { schema }), pool };
}
