import { strict as assert } from 'node:assert';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { RuleTester } from 'eslint';

import { conventionsPlugin, readDomainMap } from './conventions.js';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester();
const SRC = '/repo/apps/web/src';
const DOMAINS = { settings: ['auth'], auth: ['storage'] };
const BOUNDARY_OPTIONS = [{ srcDir: SRC, domains: DOMAINS }];

ruleTester.run('file-name', conventionsPlugin.rules['file-name'], {
  valid: [
    { code: '', filename: '/x/site-safe-fetch.ts' },
    { code: '', filename: '/x/source.actions.ts' },
    { code: '', filename: '/x/sync-file.store.test.ts' },
    { code: '', filename: '/x/scroll-fade.tsx' },
    {
      code: '',
      filename: '/x/routes/$collectionId.tsx',
      options: [{ topic: '^(__root|\\$[a-zA-Z]+|[a-z0-9]+(-[a-z0-9]+)*)$' }],
    },
  ],
  invalid: [
    {
      code: '',
      filename: '/x/SourceCard.tsx',
      errors: [{ messageId: 'topic' }],
    },
    {
      code: '',
      filename: '/x/source_card.ts',
      errors: [{ messageId: 'topic' }],
    },
    {
      code: '',
      filename: '/x/source.utils.ts',
      errors: [{ messageId: 'role' }],
    },
    {
      code: '',
      filename: '/x/source.actions.spec.helper.ts',
      errors: [{ messageId: 'role' }],
    },
  ],
});

ruleTester.run(
  'import-boundaries',
  conventionsPlugin.rules['import-boundaries'],
  {
    valid: [
      boundaryCase(
        'features/settings/a.ts',
        "import { x } from '#/features/auth/auth.actions';",
      ),
      boundaryCase(
        'features/settings/a.ts',
        "import { x } from '#/features/settings/b';",
      ),
      boundaryCase(
        'features/settings/a.ts',
        "import { x } from '#/components/masonry';",
      ),
      boundaryCase('features/settings/a.ts', "import { x } from 'react';"),
      boundaryCase(
        'routes/index.tsx',
        "import { x } from '#/features/storage/s';",
      ),
      boundaryCase(
        'components/dock.tsx',
        "import { x } from '#/features/storage/s';",
      ),
      boundaryCase(
        'hooks/use-in-view.ts',
        "import { x } from './use-local-preference';",
      ),
    ],
    invalid: [
      boundaryCase(
        'features/settings/a.ts',
        "import { x } from '#/features/storage/s';",
        'domain',
      ),
      boundaryCase(
        'features/settings/a.ts',
        "import { x } from '../storage/s';",
        'domain',
      ),
      boundaryCase(
        'features/settings/a.ts',
        "export { x } from '@/features/storage/s';",
        'domain',
      ),
      boundaryCase(
        'features/settings/a.ts',
        "const m = import('#/features/storage/s');",
        'domain',
      ),
      boundaryCase(
        'features/canvas/a.ts',
        "import { x } from '#/features/auth/a';",
        'domain',
      ),
      boundaryCase(
        'features/auth/a.ts',
        "import { Route } from '#/routes/index';",
        'routes',
      ),
      boundaryCase(
        'components/dock.tsx',
        "import { Route } from '#/routes/index';",
        'routes',
      ),
      boundaryCase(
        'hooks/use-x.ts',
        "import { x } from '#/features/auth/a';",
        'hooksImportFeature',
      ),
    ],
  },
);

describe('readDomainMap', () => {
  it('reads every arrow of the mermaid block under "## Domain map"', () => {
    const file = writeMarkdown(
      [
        '## Layers',
        '```mermaid',
        'graph LR',
        '  ignored --> block',
        '```',
        '## Domain map',
        '```mermaid',
        'graph LR',
        '  auth -->|sets the account| storage',
        '  auth --> flags',
        '  settings -->|auth forms| auth',
        '```',
      ].join('\n'),
    );

    assert.deepEqual(readDomainMap(file), {
      auth: ['storage', 'flags'],
      settings: ['auth'],
    });
  });

  it('throws when the doc has no domain map', () => {
    assert.throws(
      () => readDomainMap(writeMarkdown('# Nothing here')),
      /Domain map/,
    );
  });
});

ruleTester.run('component-name', conventionsPlugin.rules['component-name'], {
  valid: [
    componentCase('source-card.tsx', 'export function SourceCard() {}'),
    componentCase(
      'tag-canvas.tsx',
      'export function TagCanvas() {}\nfunction Side() {}',
    ),
    componentCase(
      'source-detail-text.tsx',
      'export function SourceDetailText() {}\nexport function SourceDetailTextDiscardDialog() {}',
    ),
    componentCase(
      'legal-page.tsx',
      "export const LEGAL_CONTACT_EMAIL = 'a';\nexport function LegalPage() {}",
    ),
    componentCase('use-in-view.tsx', 'export function useInView() {}'),
    componentCase('scroll-fade.ts', 'export function Anything() {}'),
  ],
  invalid: [
    componentCase('landing-try-mado.tsx', 'export function TryMado() {}', [
      'noMatch',
    ]),
    componentCase('index.tsx', 'export function ActionDock() {}', ['noMatch']),
    componentCase('player-wrapper.tsx', 'export function PlayerWrapper() {}', [
      'vague',
    ]),
    componentCase(
      'legal-page.tsx',
      'export function LegalPage() {}\nexport { LegalSection };\nfunction LegalSection() {}',
      ['vague'],
    ),
  ],
});

// *** componentCase ***
function componentCase(fileName, code, messageIds) {
  const base = { code, filename: path.join(SRC, 'features/x', fileName) };
  return messageIds
    ? { ...base, errors: messageIds.map((messageId) => ({ messageId })) }
    : base;
}

// *** boundaryCase ***
function boundaryCase(fromFile, code, messageId) {
  const filename = path.join(SRC, fromFile);
  const base = { code, filename, options: BOUNDARY_OPTIONS };
  return messageId ? { ...base, errors: [{ messageId }] } : base;
}

// *** writeMarkdown ***
function writeMarkdown(content) {
  const file = path.join(
    mkdtempSync(path.join(tmpdir(), 'domain-map-')),
    'ARCHITECTURE.md',
  );
  writeFileSync(file, content);
  return file;
}
