import type { SitePreviewFramePolicy } from './site-preview.type.js';

const DEFAULT_PORTS: Record<string, string> = {
  'http:': '80',
  'https:': '443',
};

const SCHEME_SOURCE = /^[a-z][a-z0-9+.-]*:$/;
const HOST_SOURCE =
  /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*|\*\.[^:/*]+|[^:/*]+)(?::(\*|\d+))?(?:\/.*)?$/;

export function getFramePolicy(
  headers: Headers,
  appOrigin: string,
  pageProtocol = 'https:',
): SitePreviewFramePolicy {
  const csp = checkCsp(
    headers.get('content-security-policy') ?? '',
    new URL(appOrigin),
    pageProtocol,
  );
  if (csp) return csp;

  const values = (headers.get('x-frame-options') ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase());
  const disagree = new Set(values).size > 1;
  if (
    disagree ||
    values.some((value) => value === 'deny' || value === 'sameorigin')
  ) {
    return { allowed: false, reason: 'x-frame-options' };
  }
  return { allowed: true };
}

// *** checkCsp ***
function checkCsp(
  header: string,
  origin: URL,
  pageProtocol: string,
): SitePreviewFramePolicy | null {
  let found = false;
  for (const policy of header.split(',')) {
    const sources = readFrameAncestors(policy);
    if (!sources) continue;
    found = true;
    if (
      !sources.some((source) => sourceMatches(source, origin, pageProtocol))
    ) {
      return { allowed: false, reason: 'csp' };
    }
  }
  return found ? { allowed: true } : null;
}

// *** readFrameAncestors ***
function readFrameAncestors(policy: string): string[] | null {
  for (const directive of policy.split(';')) {
    const [name, ...sources] = directive.trim().split(/\s+/);
    if (name?.toLowerCase() === 'frame-ancestors') return sources;
  }
  return null;
}

// *** sourceMatches ***
function sourceMatches(
  source: string,
  origin: URL,
  pageProtocol: string,
): boolean {
  const value = source.toLowerCase();
  if (value === '*') return true;
  if (value.startsWith("'")) return false;
  if (SCHEME_SOURCE.test(value))
    return schemeMatches(value.slice(0, -1), origin);
  return hostSourceMatches(value, origin, pageProtocol);
}

// *** schemeMatches ***
/** The spec lets a page upgrade to https, so "http" matches both. */
function schemeMatches(sourceScheme: string, origin: URL): boolean {
  const scheme = origin.protocol.slice(0, -1);
  return (
    sourceScheme === scheme || (sourceScheme === 'http' && scheme === 'https')
  );
}

// *** hostSourceMatches ***
function hostSourceMatches(
  source: string,
  origin: URL,
  pageProtocol: string,
): boolean {
  const match = HOST_SOURCE.exec(source);
  if (!match) return false;
  const [, scheme, host = '', port] = match;

  if (!schemeMatches(scheme ?? pageProtocol.slice(0, -1), origin)) return false;

  const hostMatches =
    host === '*' ||
    (host.startsWith('*.')
      ? origin.hostname.endsWith(host.slice(1))
      : origin.hostname === host);
  if (!hostMatches) return false;

  if (port === '*') return true;
  if (port === undefined) return origin.port === '';
  return (
    origin.port === port ||
    (origin.port === '' && DEFAULT_PORTS[origin.protocol] === port)
  );
}
