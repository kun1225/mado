import { TextLink } from '@repo/ui/text-link';

import { SourceFontFooter } from '#/features/sources/components/source-font-footer';
import { SourceTextDocument } from '#/features/sources/components/source-text-document';
import { useFontFaces } from '#/features/sources/font.hooks';
import {
  DEFAULT_FONT_SAMPLE,
  toCoverFace,
  toFontFaceStyle,
} from '#/features/sources/font-source';
import type { FontSourceContent } from '#/features/sources/font-source.type';
import {
  useCompressingSourceIds,
  useMediaObjectUrl,
} from '#/features/sources/source.hooks';
import type { Source } from '#/features/sources/source.type';
import { isVideoMimeType } from '#/features/sources/source.type';

/** One source, big enough to judge. It only shows; editing stays in the detail dialog. */
export function ReviewSource({ source }: { source: Source }) {
  return (
    <figure className="flex w-full flex-col items-center gap-3">
      {/* A fixed height, so the name stays in one place between two sources. */}
      <div className="flex h-[max(16rem,calc(100svh-18rem))] w-full items-center justify-center">
        <ReviewSourceBody source={source} />
      </div>
      <figcaption className="max-w-full text-center">
        <p className="truncate t-l-2">{source.name}</p>
        {source.url && (
          <TextLink
            href={source.url}
            target="_blank"
            rel="noreferrer"
            tone="muted"
            underline="hover"
            size="sm"
            className="block truncate"
          >
            {source.site?.domain ?? source.url}
          </TextLink>
        )}
      </figcaption>
    </figure>
  );
}

// *** ReviewSourceBody ***
function ReviewSourceBody({ source }: { source: Source }) {
  if (source.font) return <ReviewFont source={source} font={source.font} />;

  if (source.text) {
    return (
      <div className="h-full w-full max-w-3xl overflow-y-auto rounded-md bg-muted px-6 py-8">
        <SourceTextDocument text={source.text} />
      </div>
    );
  }

  if (source.storageKey === null) {
    return <ReviewMessage>No preview image</ReviewMessage>;
  }

  return <ReviewMedia source={source} />;
}

// *** ReviewMedia ***
function ReviewMedia({ source }: { source: Source }) {
  const objectUrl = useMediaObjectUrl(
    source.storageKey,
    source.mimeType,
    source.sizeBytes,
  );
  const isVideo = isVideoMimeType(source.mimeType);
  // The original may be a format this browser can't play until it is compressed.
  const isCompressing = useCompressingSourceIds().has(source.id);

  if (isVideo && isCompressing) {
    return <ReviewMessage>Optimizing…</ReviewMessage>;
  }
  if (objectUrl === null) return null;

  return isVideo ? (
    <video
      src={objectUrl}
      aria-label={source.name}
      controls
      autoPlay
      loop
      muted
      playsInline
      className="max-h-full max-w-full rounded-md"
    />
  ) : (
    <img
      src={objectUrl}
      alt={source.name}
      className="max-h-full max-w-full rounded-md object-contain"
    />
  );
}

// *** ReviewFont ***
function ReviewFont({
  source,
  font,
}: {
  source: Source;
  font: FontSourceContent;
}) {
  const cover = toCoverFace(font);
  const { family, failed } = useFontFaces(source.id, [cover], true);

  return (
    <div className="flex w-full max-w-3xl flex-col rounded-md border border-border bg-white text-fg dark:bg-bg">
      <p
        style={family ? toFontFaceStyle(family, cover) : undefined}
        className="px-6 py-16 t-h-4 text-pretty wrap-break-word"
      >
        {font.sample ?? DEFAULT_FONT_SAMPLE}
      </p>
      <SourceFontFooter name={source.name} font={font} failed={failed} />
    </div>
  );
}

// *** ReviewMessage ***
function ReviewMessage({ children }: { children: string }) {
  return (
    <p className="rounded-md bg-muted px-8 py-16 t-b-3 text-muted-fg">
      {children}
    </p>
  );
}
