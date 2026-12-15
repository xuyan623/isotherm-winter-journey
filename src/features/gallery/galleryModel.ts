/** Pure gallery rules: filtering, labels, film formats and scroll affordances. */

import { MOOD_LABEL } from '../../data/taxonomy';
import type { Destination, MoodId } from '../../types/domain';

/** Film-strip formats assigned by position inside the currently visible roll. */
export type PanelFormat = 'portrait' | 'landscape' | 'slender' | 'medium' | 'letterbox';

/**
 * Fourteen-frame rhythm of tall, wide and narrow formats so no two neighbours share
 * the same silhouette. Filtered views reuse the rhythm from the first frame.
 */
export const PANEL_FORMATS: readonly PanelFormat[] = [
  'portrait',
  'landscape',
  'slender',
  'medium',
  'letterbox',
  'portrait',
  'landscape',
  'portrait',
  'slender',
  'landscape',
  'medium',
  'letterbox',
  'portrait',
  'landscape',
];

/** Arrow availability derived from the current horizontal scroll position. */
export interface GalleryNavState {
  canGoBack: boolean;
  canGoForward: boolean;
}

/** Short copy for an exhibition wall without any matching frames. */
export interface GalleryEmptyCopy {
  title: string;
  hint: string;
}

/**
 * Keeps every destination when no mood is active; otherwise keeps only places
 * tagged with the active mood. Never mutates the incoming collection.
 */
export function filterDestinations(
  destinations: readonly Destination[],
  activeMood: MoodId | null,
): Destination[] {
  if (activeMood === null) return [...destinations];
  return destinations.filter((d) => d.moods.includes(activeMood));
}

/** Visible filter summary, e.g. `追雪 · 5 幅` or `全部 · 14 幅`. */
export function galleryStatusLabel(activeMood: MoodId | null, count: number): string {
  const label = activeMood === null ? '全部' : MOOD_LABEL[activeMood];
  return `${label} · ${count} 幅`;
}

/** Resolves the format for a visible index, wrapping cleanly for longer rolls. */
export function panelFormat(index: number): PanelFormat {
  const length = PANEL_FORMATS.length;
  const normalized = ((Math.trunc(index) % length) + length) % length;
  return PANEL_FORMATS[normalized];
}

/**
 * Converts raw scroll metrics into arrow states. One pixel of tolerance absorbs
 * sub-pixel scroll offsets from browser zoom, while non-overflowing tracks keep
 * both arrows disabled.
 */
export function getGalleryNavState(scrollLeft: number, clientWidth: number, scrollWidth: number): GalleryNavState {
  const maxScroll = Math.max(0, scrollWidth - clientWidth);
  return {
    canGoBack: scrollLeft > 1,
    canGoForward: maxScroll > 1 && scrollLeft < maxScroll - 1,
  };
}

/** Short empty-wall copy that names the active mood when there is one. */
export function galleryEmptyCopy(activeMood: MoodId | null): GalleryEmptyCopy {
  if (activeMood === null) {
    return { title: '长卷暂未上墙', hint: '冬色还在显影，稍后再来。' };
  }
  return {
    title: `「${MOOD_LABEL[activeMood]}」这一格还没显影`,
    hint: '换一种心绪，长卷里还有别的冬天。',
  };
}
