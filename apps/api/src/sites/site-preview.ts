import * as cheerio from 'cheerio';

import { getFramePolicy } from './site-frame-policy.js';
import {
  fetchSiteJson,
  isRejectedUrlError,
  safeFetch,
  SafeFetchError,
} from './site-safe-fetch.js';
import type {
  SitePreview,
  SitePreviewDependencies,
  SitePreviewEmbed,
  SitePreviewFetchedPage,
  SitePreviewHtmlMetadata,
  SitePreviewVideo,
} from './site-preview.type.js';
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

  const $ = cheerio.load(html);
  const readMetaContent = (selector: string) =>
    $(selector).first().attr('content');

  const faviconHref = $('link[rel~="icon"]').first().attr('href');

  return {
    title: cleanText(
      readMetaContent('meta[property="og:title"]') ??
        readMetaContent('meta[name="twitter:title"]') ??
        $('title').first().text(),
      MAX_TITLE,
    ),
    description: cleanText(
      readMetaContent('meta[property="og:description"]') ??
        readMetaContent('meta[name="description"]') ??
        readMetaContent('meta[name="twitter:description"]'),
      MAX_DESCRIPTION,
    ),
    favicon:
      resolveHttpUrl(faviconHref, pageUrl) ??
      new URL('/favicon.ico', pageUrl).href,
    ogImage: resolveHttpUrl(
      readMetaContent('meta[property="og:image"]') ??
        readMetaContent('meta[name="twitter:image"]'),
      pageUrl,
    ),
  };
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

  let id: string | null | undefined = null;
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
