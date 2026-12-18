import { execFile } from 'node:child_process';
import { cp, readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

import { describe, expect, it } from 'vitest';

describe('the schema', () => {
  it('exports every model, so drizzle-kit sees every table', async () => {
    const files = await readdir(SRC, { recursive: true });
    const schema = await readFile(path.join(import.meta.dirname, 'schema.ts'));
    const missing = files
      .filter((file) => file.endsWith('.model.ts'))
      .map((file) => `'../${file.replace(/\.ts$/, '.js')}'`)
      .filter((specifier) => !`${schema}`.includes(specifier));
    expect(missing, 'Export these from src/database/schema.ts').toEqual([]);
  });

  it('matches the migrations: drizzle-kit has nothing new to write', async () => {
    const files = await filesAfterGenerate();
    expect(
      files,
      'A model changed without a migration. Run `pnpm --filter api db:generate --name <what-changed>`.',
    ).toEqual(await readdir(path.join(API, 'drizzle')));
  }, 60_000);
});

// *** filesAfterGenerate ***
// Why: drizzle-kit writes into a copy, so a failing test leaves the real folder as it was.
async function filesAfterGenerate(): Promise<string[]> {
  await rm(CHECK_DIR, { recursive: true, force: true });
  await cp(path.join(API, 'drizzle'), CHECK_DIR, { recursive: true });
  await promisify(execFile)(
    process.execPath,
    [
      'node_modules/drizzle-kit/bin.cjs',
      'generate',
      '--dialect=postgresql',
      '--schema=./src/database/schema.ts',
      // Why: drizzle-kit puts "./" before this path, so it must be relative.
      `--out=${path.relative(API, CHECK_DIR)}`,
    ],
    // Why: drizzle-kit asks a question when a column may be renamed. No one answers it here.
    { cwd: API, timeout: 50_000 },
  );
  const files = await readdir(CHECK_DIR);
  await rm(CHECK_DIR, { recursive: true });
  return files;
}

const API = path.join(import.meta.dirname, '../..');
const SRC = path.join(API, 'src');
// Why: node_modules is ignored by git, so a crash mid-test leaves nothing to commit.
const CHECK_DIR = path.join(API, 'node_modules/.drizzle-check');
