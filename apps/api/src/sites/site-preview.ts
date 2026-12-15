import { Parser } from 'htmlparser2';

import { getFramePolicy } from './site-frame-policy.js';
import type {
  SitePreview,
  SitePreviewDependencies,
  SitePreviewEmbed,
  SitePreviewFetchedPage,
  SitePreviewHtmlMetadata,
  SitePreviewHtmlTags,
  SitePreviewVideo,
} from './site-preview.type.js';
import {
  fetchSiteJson,
  isRejectedUrlError,
  safeFetch,
  SafeFetchError,
} from './site-safe-fetch.js';
import { getXPostId, getXPostVideo } from './x-post.js';

export async function getSitePreview(
  url: URL,
  {
    appOrigin,
    fetchPage = safeFetch,
    fetchVideo = (postUrl) =>
      getXPostVideo(postUrl, { fetchJson: fetchSiteJson }),
  }: SitePreviewDependencies,
): Promise<SitePreview> {
  const [page, video] = await Promise.all([
    fetchOrNull(url, fetchPage),
    // The video is a bonus. Without it, the source is still a normal website.
    fetchVideo(url).catch((): SitePreviewVideo | null => null),
  ]);
  const finalUrl = page?.finalUrl ?? url;
  const metadata =
    page?.html != null ? readHtmlMetadata(page.html, finalUrl) : EMPTY_METADATA;

  return {
    url: url.href,
    finalUrl: finalUrl.href,
    domain: finalUrl.hostname.replace(/^www\./, ''),
    ...metadata,
    embed: chooseEmbed(getProviderEmbed(url), page, appOrigin),
    video,
  };
}

const EMPTY_METADATA: SitePreviewHtmlMetadata = {
  title: null,
  description: null,
  favicon: null,
  ogImage: null,
};

// *** fetchOrNull ***
async function fetchOrNull(
  url: URL,
  fetchPage: (url: URL) => Promise<SitePreviewFetchedPage>,
): Promise<SitePreviewFetchedPage | null> {
  try {
    return await fetchPage(url);
  } catch (error) {
    if (error instanceof SafeFetchError && !isRejectedUrlError(error)) {
      return null;
    }
    throw error;
  }
}

// *** readHtmlMetadata ***
export function readHtmlMetadata(
  html: string,
  pageUrl: URL,
): SitePreviewHtmlMetadata {
  const MAX_TITLE = 300;
  const MAX_DESCRIPTION = 1000;

  const { properties, names, iconHref, title } = readHtmlTags(html);

  return {
    title: cleanText(
      properties.get('og:title') ?? names.get('twitter:title') ?? title,
      MAX_TITLE,
    ),
    description: cleanText(
      properties.get('og:description') ??
        names.get('description') ??
        names.get('twitter:description'),
      MAX_DESCRIPTION,
    ),
    favicon:
      resolveHttpUrl(iconHref, pageUrl) ??
      new URL('/favicon.ico', pageUrl).href,
    ogImage: resolveHttpUrl(
      properties.get('og:image') ?? names.get('twitter:image'),
      pageUrl,
    ),
  };
}

// Browsers stop nesting at 512 too, so a real page never gets this deep.
const MAX_TAG_DEPTH = 512;

// *** readHtmlTags ***
/**
 * Reads the tags as a stream and builds no tree. Anyone can send us a page, and
 * building a tree from 1 MB of nested tags took minutes of CPU. The parser's own
 * list of open tags gets slow the same way, so reading stops at a depth limit.
 */
function readHtmlTags(html: string): SitePreviewHtmlTags {
  const properties = new Map<string, string | undefined>();
  const names = new Map<string, string | undefined>();
  let iconHref: string | undefined;
  let hasIcon = false;
  let title: string | undefined;
  let isInTitle = false;
  let depth = 0;

  const parser = new Parser({
    onopentag(tag, attributes) {
      depth += 1;
      if (depth > MAX_TAG_DEPTH) parser.pause();

      if (tag === 'meta') {
        setFirst(properties, attributes.property, attributes.content);
        setFirst(names, attributes.name, attributes.content);
      } else if (tag === 'link' && !hasIcon && isIconRel(attributes.rel)) {
        hasIcon = true;
        iconHref = attributes.href;
      } else if (tag === 'title' && title === undefined) {
        title = '';
        isInTitle = true;
      }
    },
    ontext(text) {
      if (isInTitle) title += text;
    },
    onclosetag(tag) {
      depth -= 1;
      if (tag === 'title') isInTitle = false;
    },
  });
  parser.end(html);

  return { properties, names, iconHref, title };
}

// *** setFirst ***
function setFirst(
  values: Map<string, string | undefined>,
  key: string | undefined,
  value: string | undefined,
): void {
  if (key !== undefined && !values.has(key)) values.set(key, value);
}

// *** isIconRel ***
function isIconRel(rel: string | undefined): boolean {
  return rel?.toLowerCase().split(/\s+/).includes('icon') ?? false;
}

// *** cleanText ***
function cleanText(value: string | undefined, max: number): string | null {
  const text = value?.replace(/\s+/g, ' ').trim().slice(0, max);
  return text ? text : null;
}

// *** resolveHttpUrl ***
function resolveHttpUrl(value: string | undefined, base: URL): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim(), base);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.href
      : null;
  } catch {
    return null;
  }
}

// *** getProviderEmbed ***
export function getProviderEmbed(url: URL): string | null {
  for (const provider of PROVIDERS) {
    const src = provider(url);
    if (src) return src;
  }
  return null;
}

const YOUTUBE_ID = /^[\w-]{11}$/;

// *** stripWww ***
function stripWww(hostname: string): string {
  return hostname.replace(/^(www|m)\./, '');
}

// *** youtube ***
function youtube(url: URL): string | null {
  const host = stripWww(url.hostname);
  const [, first, second] = url.pathname.split('/');

  let id: string | null | undefined;
  if (host === 'youtu.be') id = first;
  else if (host === 'youtube.com') {
    id =
      first === 'shorts' || first === 'embed'
        ? second
        : url.searchParams.get('v');
  } else return null;

  return id && YOUTUBE_ID.test(id)
    ? `https://www.youtube-nocookie.com/embed/${id}`
    : null;
}

// *** vimeo ***
function vimeo(url: URL): string | null {
  if (stripWww(url.hostname) !== 'vimeo.com') return null;
  const id = /^\/(\d+)\/?$/.exec(url.pathname)?.[1];
  return id ? `https://player.vimeo.com/video/${id}` : null;
}

// *** spotify ***
function spotify(url: URL): string | null {
  if (url.hostname !== 'open.spotify.com') return null;
  const match = /^\/(track|album|playlist|episode|show|artist)\/(\w+)/.exec(
    url.pathname,
  );
  return match
    ? `https://open.spotify.com/embed/${match[1]}/${match[2]}`
    : null;
}

// *** figma ***
function figma(url: URL): string | null {
  if (stripWww(url.hostname) !== 'figma.com') return null;
  if (!/^\/(file|design|proto|board)\/\w+/.test(url.pathname)) return null;
  return `https://www.figma.com/embed?embed_host=mado&url=${encodeURIComponent(url.href)}`;
}

// *** x ***
/**
 * x.com blocks framing, so this undocumented page (the one widgets.js uses)
 * is the only way to embed a post.
 */
function x(url: URL): string | null {
  const id = getXPostId(url);
  return id
    ? `https://platform.twitter.com/embed/Tweet.html?id=${id}&dnt=true`
    : null;
}

const PROVIDERS = [youtube, vimeo, spotify, figma, x];

// *** chooseEmbed ***
function chooseEmbed(
  providerSrc: string | null,
  page: SitePreviewFetchedPage | null,
  appOrigin: string,
): SitePreviewEmbed {
  if (providerSrc) return { mode: 'provider', src: providerSrc };
  if (!page || page.status >= 400)
    return { mode: 'none', reason: 'fetch-failed' };
  if (page.html === null) return { mode: 'none', reason: 'not-html' };

  const policy = getFramePolicy(
    page.headers,
    appOrigin,
    page.finalUrl.protocol,
  );
  return policy.allowed
    ? { mode: 'iframe', src: page.finalUrl.href }
    : { mode: 'none', reason: policy.reason };
}
