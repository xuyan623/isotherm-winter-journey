import type { MediaEntry, MomentKey } from '../types/domain';

/** Media keys use the stable `${destinationId}-${moment}` convention. */
export function photoKey(destinationId: string, moment: MomentKey): string {
  return `${destinationId}-${moment}`;
}

export function getPhoto(
  media: Record<string, MediaEntry>,
  destinationId: string,
  moment: MomentKey,
): MediaEntry | undefined {
  return media[photoKey(destinationId, moment)];
}

export function makeSrcSet(variants: { src: string; width: number }[]): string {
  return variants.map((variant) => `${variant.src} ${variant.width}w`).join(', ');
}

export function largestSource(variants: { src: string; width: number }[]): string | undefined {
  return variants.length ? variants[variants.length - 1].src : undefined;
}
