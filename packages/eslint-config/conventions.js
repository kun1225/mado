import { readFileSync } from 'node:fs';
import path from 'node:path';

const FILE_ROLES = [
  'actions',
  'hooks',
  'route',
  'store',
  'model',
  'type',
  'test',
  'spec',
];
const KEBAB_CASE = '^[a-z0-9]+(-[a-z0-9]+)*$';
// Why: the web tsconfig maps both to src/, so either spelling must be checked.
const SRC_ALIASES = ['#/', '@/'];
const AREAS_BELOW_ROUTES = ['features', 'components', 'hooks'];
const DOMAIN_MAP_ARROW = /^\s*([a-z-]+)\s*-->(?:\|[^|]*\|)?\s*([a-z-]+)\s*$/gm;
// Why: an exported constant such as LANDING_H2 is not a component, and only PascalCase names are.
const PASCAL_CASE = /^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]*)*$/;
const VAGUE_ENDINGS = [
  'Wrapper',
  'Container',
  'Content',
  'Component',
  'Section',
  'Item',
];

/** The rules that turn "File Names" and "Component Names" in AGENTS.md and the domain map in apps/web/ARCHITECTURE.md into lint errors. */
export const conventionsPlugin = {
  meta: { name: '@repo/conventions' },
  rules: {
    'file-name': {
      meta: {
        type: 'suggestion',
        docs: { description: 'File names follow "File Names" in AGENTS.md' },
        schema: [
          {
            type: 'object',
            properties: { topic: { type: 'string' } },
            additionalProperties: false,
          },
        ],
        messages: {
          topic:
            '"{{fileName}}": the part before the first dot must be kebab-case, like site-safe-fetch.ts. See "File Names" in AGENTS.md.',
          role: `"{{fileName}}": ".{{role}}" is not a file role. Use one of ${FILE_ROLES.join(', ')}, or a dash if it is part of the name.`,
        },
      },
      create: createFileNameCheck,
    },
    'import-boundaries': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Imports follow the layers and the domain map in apps/web/ARCHITECTURE.md',
        },
        schema: [
          {
            type: 'object',
            properties: {
              srcDir: { type: 'string' },
              domains: {
                type: 'object',
                additionalProperties: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
            },
            required: ['srcDir', 'domains'],
            additionalProperties: false,
          },
        ],
        messages: {
          domain:
            'features/{{from}} may not import features/{{to}}: the domain map in apps/web/ARCHITECTURE.md has no arrow "{{from}} --> {{to}}". Add the arrow if this dependency is intended.',
          routes:
            '{{from}}/ may not import routes/: routes compose features, never the other way.',
          hooksImportFeature:
            'hooks/ holds hooks with no domain, so it imports no feature.',
        },
      },
      create: createImportBoundaryCheck,
    },
    'component-name': {
      meta: {
        type: 'suggestion',
        docs: {
          description: 'Components follow "Component Names" in AGENTS.md',
        },
        schema: [],
        messages: {
          noMatch:
            '"{{fileName}}" must export the component "{{expected}}": the file name is the component name in kebab-case. See "Component Names" in AGENTS.md.',
          vague:
            '"{{name}}" ends in "{{ending}}", which says nothing. Name what it is. See "Component Names" in AGENTS.md.',
        },
      },
      create: createComponentNameCheck,
    },
  },
};

/** Reads the arrows of the mermaid graph under "## Domain map" into `{ from: [to, ...] }`. */
export function readDomainMap(markdownPath) {
  const markdown = readFileSync(markdownPath, 'utf8');
  const mermaid = markdown
    .split('## Domain map')[1]
    ?.split('```mermaid')[1]
    ?.split('```')[0];
  if (!mermaid) {
    throw new Error(
      `No mermaid graph under "## Domain map" in ${markdownPath}`,
    );
  }
  return [...mermaid.matchAll(DOMAIN_MAP_ARROW)].reduce(
    (map, [, from, to]) => ({ ...map, [from]: [...(map[from] ?? []), to] }),
    {},
  );
}

// *** createFileNameCheck ***
function createFileNameCheck(context) {
  const topicPattern = new RegExp(context.options[0]?.topic ?? KEBAB_CASE);
  return {
    Program(node) {
      const problem = findFileNameProblem(
        path.basename(context.filename),
        topicPattern,
      );
      if (problem) context.report({ node, ...problem });
    },
  };
}

// *** findFileNameProblem ***
function findFileNameProblem(fileName, topicPattern) {
  const [topic, ...rest] = fileName.split('.');
  const roles = rest.slice(0, -1);
  if (!topicPattern.test(topic))
    return { messageId: 'topic', data: { fileName } };
  const badRole = roles.find((role) => !FILE_ROLES.includes(role));
  if (badRole) return { messageId: 'role', data: { fileName, role: badRole } };
  return undefined;
}

// *** createImportBoundaryCheck ***
function createImportBoundaryCheck(context) {
  const { srcDir, domains } = context.options[0];
  const from = locateInSrc(srcDir, context.filename);
  if (!from) return {};

  const checkSource = (node) => {
    const specifier = node.source?.value;
    if (typeof specifier !== 'string') return;
    const to = locateInSrc(
      srcDir,
      resolveSpecifier(srcDir, context.filename, specifier),
    );
    const problem = to && findBoundaryProblem(from, to, domains);
    if (problem) context.report({ node: node.source, ...problem });
  };

  return {
    ImportDeclaration: checkSource,
    ExportNamedDeclaration: checkSource,
    ExportAllDeclaration: checkSource,
    ImportExpression: checkSource,
  };
}

// *** locateInSrc ***
function locateInSrc(srcDir, file) {
  if (!file) return undefined;
  const relative = path.relative(srcDir, file);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return undefined;
  const [area, domain] = relative.split(path.sep);
  return { area, domain: area === 'features' ? domain : undefined };
}

// *** resolveSpecifier ***
function resolveSpecifier(srcDir, fromFile, specifier) {
  const alias = SRC_ALIASES.find((prefix) => specifier.startsWith(prefix));
  if (alias) return path.join(srcDir, specifier.slice(alias.length));
  if (specifier.startsWith('.'))
    return path.resolve(path.dirname(fromFile), specifier);
  return undefined;
}

// *** findBoundaryProblem ***
function findBoundaryProblem(from, to, domains) {
  if (to.area === 'routes' && AREAS_BELOW_ROUTES.includes(from.area)) {
    return { messageId: 'routes', data: { from: from.area } };
  }
  if (from.area === 'hooks' && to.area === 'features') {
    return { messageId: 'hooksImportFeature' };
  }
  const crossesDomains = from.domain && to.domain && from.domain !== to.domain;
  if (crossesDomains && !(domains[from.domain] ?? []).includes(to.domain)) {
    return { messageId: 'domain', data: { from: from.domain, to: to.domain } };
  }
  return undefined;
}

// *** createComponentNameCheck ***
function createComponentNameCheck(context) {
  const fileName = path.basename(context.filename);
  if (!fileName.endsWith('.tsx')) return {};
  const exported = [];
  return {
    ExportNamedDeclaration(node) {
      exported.push(
        ...exportedIds(node).filter(({ name }) => PASCAL_CASE.test(name)),
      );
    },
    'Program:exit'(program) {
      if (exported.length === 0) return;
      const expected = toPascalCase(fileName.replace(/\.tsx$/, ''));
      if (!exported.some(({ name }) => name === expected)) {
        context.report({
          node: program,
          messageId: 'noMatch',
          data: { fileName, expected },
        });
      }
      for (const id of exported) {
        const ending = VAGUE_ENDINGS.find((word) => id.name.endsWith(word));
        if (ending) {
          context.report({
            node: id,
            messageId: 'vague',
            data: { name: id.name, ending },
          });
        }
      }
    },
  };
}

// *** exportedIds ***
function exportedIds({ declaration, specifiers }) {
  if (declaration?.type === 'FunctionDeclaration' && declaration.id)
    return [declaration.id];
  if (declaration?.type === 'VariableDeclaration')
    return declaration.declarations
      .map(({ id }) => id)
      .filter(({ type }) => type === 'Identifier');
  return specifiers
    .filter(({ exportKind }) => exportKind !== 'type')
    .map(({ exported }) => exported)
    .filter(({ type }) => type === 'Identifier');
}

// *** toPascalCase ***
function toPascalCase(kebab) {
  return kebab
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}
