import type { CollectionColor } from '#/features/collections/collection.type';
import { useMediaObjectUrl } from '#/features/sources/source.hooks';
import type { Source } from '#/features/sources/source.type';
import { isVideoMimeType } from '#/features/sources/source.type';

import { CollectionPocket } from './collection-pocket';

export function CollectionCardPocket({
  previews,
  color,
}: {
  previews: Source[];
  color: CollectionColor | null;
}) {
  return (
    <CollectionPocket
      color={color}
      previews={previews.map((source) => ({
        id: source.id,
        width: source.width,
        height: source.height,
        media: <SourcePreviewMedia source={source} />,
      }))}
    />
  );
}

// *** SourcePreviewMedia ***
function SourcePreviewMedia({ source }: { source: Source }) {
  const objectUrl = useMediaObjectUrl(
    source.storageKey,
    source.mimeType,
    source.sizeBytes,
  );

  if (objectUrl && isVideoMimeType(source.mimeType)) {
    return (
      <video
        src={`${objectUrl}#t=0.1`}
        muted
        playsInline
        preload="metadata"
        className="size-full object-cover"
      />
    );
  }
  if (objectUrl) {
    return <img src={objectUrl} alt="" className="size-full object-cover" />;
  }
  return (
    <span className="flex size-full items-end p-1.5 t-l-4 text-muted-fg">
      {source.site?.domain ?? source.name}
    </span>
  );
}

export { SourcePreviewMedia };
