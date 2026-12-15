import { useState } from 'react';
import { largestSource, makeSrcSet } from '../lib/media';
import { joinClassNames } from '../lib/format';
import type { MediaEntry } from '../types/domain';

export interface ResponsivePhotoProps {
  image: MediaEntry | undefined;
  /** Accessible description; falls back to the manifest alt when omitted. */
  alt?: string;
  sizes?: string;
  className?: string;
  imgClassName?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
  /** Object-position for art-directed crops. */
  position?: string;
}

/**
 * Renders an art-directed AVIF/WebP photograph and a graceful colour-block fallback
 * if the manifest entry is missing or the file cannot be decoded.
 */
export function ResponsivePhoto({
  image,
  alt,
  sizes = '100vw',
  className,
  imgClassName,
  loading = 'lazy',
  fetchPriority = 'auto',
  position,
}: ResponsivePhotoProps) {
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const failed = image ? failedKey === image.key : false;

  const label = alt ?? image?.alt ?? '冬境照片';

  if (!image || failed) {
    return (
      <div
        className={joinClassNames(className, 'photo-fallback')}
        role="img"
        aria-label={`${label}（影像暂不可用）`}
        style={{ background: image?.color ?? 'var(--ink-soft)' }}
      >
        <span className="photo-fallback__mark" aria-hidden="true">
          影像暂歇
        </span>
      </div>
    );
  }

  const webpSrc = largestSource(image.webp) ?? largestSource(image.avif);
  const style = position ? { objectPosition: position } : undefined;

  return (
    <picture className={className}>
      {image.avif.length > 0 ? (
        <source type="image/avif" srcSet={makeSrcSet(image.avif)} sizes={sizes} />
      ) : null}
      {image.webp.length > 0 ? (
        <source type="image/webp" srcSet={makeSrcSet(image.webp)} sizes={sizes} />
      ) : null}
      <img
        className={imgClassName}
        src={webpSrc}
        alt={label}
        width={image.width}
        height={image.height}
        loading={loading}
        decoding="async"
        fetchPriority={fetchPriority}
        style={style}
        onError={() => setFailedKey(image.key)}
        draggable={false}
      />
    </picture>
  );
}
