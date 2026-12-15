import { BlockList, isIP } from 'node:net';

import type {
  SitePreviewFetchedPage,
  SitePreviewImage,
  SitePreviewSafeFetchErrorCode,
  SitePreviewSafeFetchOptions,
} from './site-preview.type.js';

const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
]);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export async function safeFetch(
  startUrl: URL,
  options: SitePreviewSafeFetchOptions = {},
): Promise<SitePreviewFetchedPage> {
  const { res, finalUrl } = await followRedirects(startUrl, options);
  const html = isHtml(res.headers.get('content-type'))
    ? await readText(res)
    : null;
  if (html === null) discard(res);
  return { finalUrl, status: res.status, headers: res.headers, html };
}

export class SafeFetchError extends Error {
  constructor(
    readonly code: SitePreviewSafeFetchErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'SafeFetchError';
  }
}

const REJECTED_CODES = new Set(['blocked-address', 'unsupported-protocol']);

// *** isRejectedUrlError ***
export function isRejectedUrlError(error: unknown): boolean {
  return error instanceof SafeFetchError && REJECTED_CODES.has(error.code);
}

// *** fetchSiteImage ***
/** The browser cannot download it because of CORS, so the server does. */
export async function fetchSiteImage(
  startUrl: URL,
  options: SitePreviewSafeFetchOptions = {},
): Promise<SitePreviewImage> {
  const { res } = await followRedirects(startUrl, options, 'image/*');

  const type = (res.headers.get('content-type') ?? '')
    .split(';')[0]!
    .trim()
    .toLowerCase();
  if (!res.ok || !IMAGE_TYPES.has(type)) {
    discard(res);
    throw new Error('Not a usable image');
  }

  return { type, body: await readBytes(res) };
}

// *** fetchSiteJson ***
export async function fetchSiteJson(
  startUrl: URL,
  options: SitePreviewSafeFetchOptions = {},
): Promise<unknown> {
  const { res } = await followRedirects(startUrl, options, 'application/json');
  if (!res.ok) {
    discard(res);
    throw new Error(`Request failed with status ${res.status}`);
  }
  return JSON.parse(await readText(res));
}

const PAGE_ACCEPT = 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5';

// *** followRedirects ***
/** Check the address on every redirect, so a redirect cannot lead into our private network. */
async function followRedirects(
  startUrl: URL,
  {
    timeoutMs = TIMEOUT_MS,
    allowPrivateAddresses = false,
  }: SitePreviewSafeFetchOptions,
  accept = PAGE_ACCEPT,
): Promise<{ res: Response; finalUrl: URL }> {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = startUrl;

  try {
    for (let redirects = 0; ; redirects++) {
      assertAllowedUrl(url, allowPrivateAddresses);
      const res = await fetch(url, {
        signal,
        redirect: 'manual',
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; MadoBot/1.0)',
          accept,
          'accept-language': 'en',
        },
      });

      const location = res.headers.get('location');
      if (REDIRECT_STATUSES.has(res.status) && location) {
        discard(res);
        if (redirects >= MAX_REDIRECTS) {
          throw new SafeFetchError('too-many-redirects', 'Too many redirects');
        }
        url = new URL(location, url);
        continue;
      }

      return { res, finalUrl: url };
    }
  } catch (error) {
    if (error instanceof SafeFetchError) throw error;
    if (signal.aborted)
      throw new SafeFetchError('timeout', 'Request timed out', {
        cause: error,
      });
    throw new SafeFetchError('request-failed', 'Request failed', {
      cause: error,
    });
  }
}

// *** assertAllowedUrl ***
/**
 * fetch() cannot check the address a host name resolves to, so only IP hosts
 * and localhost are checked here. Workers cannot reach private networks anyway.
 */
function assertAllowedUrl(url: URL, allowPrivate: boolean): void {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SafeFetchError(
      'unsupported-protocol',
      `Cannot fetch ${url.protocol}`,
    );
  }
  // `localhost.` is the same host as `localhost`.
  const host = url.hostname.replace(/^\[|\]$|\.$/g, '');
  if (!allowPrivate && isPrivateHost(host)) {
    throw new SafeFetchError(
      'blocked-address',
      `${host} is not a public address`,
    );
  }
}

// *** isPrivateHost ***
function isPrivateHost(host: string): boolean {
  if (isIP(host)) return isPrivateAddress(host);
  return host === 'localhost' || host.endsWith('.localhost');
}

const privateRanges = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  privateRanges.addSubnet(address, prefix, 'ipv4');
}
// Teredo and 6to4 look public but hide an IPv4 address inside, so block them.
for (const [address, prefix] of [
  ['2001::', 32],
  ['2002::', 16],
] as const) {
  privateRanges.addSubnet(address, prefix, 'ipv6');
}

// *** isPrivateAddress ***
export function isPrivateAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return true;
  return family === 4
    ? privateRanges.check(address, 'ipv4')
    : isPrivateIpv6(address);
}

// *** isPrivateIpv6 ***
/**
 * Only 2000::/3 is public IPv6, so we block everything else.
 * We check the first group by hand because BlockList cannot say "outside 2000::/3".
 */
function isPrivateIpv6(address: string): boolean {
  const firstGroup = Number.parseInt(address.split(':')[0] ?? '', 16);
  if (Number.isNaN(firstGroup) || (firstGroup & 0xe000) !== 0x2000) return true;
  return privateRanges.check(address, 'ipv6');
}

// *** isHtml ***
function isHtml(contentType: string | null): boolean {
  return /^(text\/html|application\/xhtml\+xml)\b/i.test(contentType ?? '');
}

// *** discard ***
/** Free the connection when we do not need the body. */
function discard(res: Response): void {
  void res.body?.cancel().catch(() => {});
}

// *** readText ***
/** A page cut off half way still has useful tags, so keep what arrived. */
async function readText(res: Response): Promise<string> {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for await (const chunk of res.body ?? []) {
      chunks.push(chunk);
      size += chunk.length;
      if (size >= MAX_BODY_BYTES) break;
    }
  } catch {
    // A broken body still leaves us the headers and the part we read.
  }

  const charset = /charset=["']?([\w-]+)/i.exec(
    res.headers.get('content-type') ?? '',
  )?.[1];
  let decoderLabel = 'utf-8';
  try {
    decoderLabel = new TextDecoder(charset).encoding;
  } catch {
    // Unknown charset label: use utf-8.
  }
  return new TextDecoder(decoderLabel).decode(
    await new Blob(chunks).arrayBuffer(),
  );
}

// *** readBytes ***
async function readBytes(res: Response): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > MAX_IMAGE_BYTES) throw new Error('Image is too large');
    chunks.push(chunk);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
