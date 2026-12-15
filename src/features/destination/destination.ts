/** Pure rules behind the ISOTHERM destination climate pod. */
import { MOMENTS } from '../../data/taxonomy';
import type { IconName, MomentKey, TransportMode } from '../../types/domain';

/** Stable hook for E2E and the in-dialog capacity notice. */
export const TRIP_FULL_HINT = '登机牌最多 4 站，先取下一枚印章再添';

/** Pointer-gesture thresholds for switching between morning, afternoon and night. */
export const SWIPE_MIN_DISTANCE = 48;
export const SWIPE_DIRECTION_RATIO = 1.35;
export const SWIPE_MAX_DURATION = 800;
export const BACKDROP_CLICK_TOLERANCE = 10;

export const TRANSPORT_ICON: Record<TransportMode, IconName> = {
  flight: 'plane',
  rail: 'train',
  road: 'road',
};

export type SwipeDirection = 'previous' | 'next';

export interface SwipeSample {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  durationMs?: number;
}

/** Wrap any signed index into [0, count); invalid input falls back to the first item. */
export function normalizeMomentIndex(index: number, total: number = MOMENTS.length): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const count = Math.max(1, Math.trunc(total));
  const value = Number.isFinite(index) ? Math.trunc(index) : 0;
  return ((value % count) + count) % count;
}

/** Step through MOMENTS cyclically: -1 from morning lands on night. */
export function stepMoment(current: MomentKey, delta: number): MomentKey {
  const currentIndex = Math.max(0, MOMENTS.findIndex((moment) => moment.key === current));
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return MOMENTS[normalizeMomentIndex(currentIndex + step, MOMENTS.length)].key;
}

export function momentIndex(key: MomentKey): number {
  return Math.max(0, MOMENTS.findIndex((moment) => moment.key === key));
}

/** Previous / next destination with wrap-around. Unknown ids and empty lists return null. */
export function neighborDestinationId(
  destinations: readonly { id: string }[],
  currentId: string | null | undefined,
  delta: number,
): string | null {
  if (destinations.length === 0 || currentId === null || currentId === undefined) return null;
  const currentIndex = destinations.findIndex((destination) => destination.id === currentId);
  if (currentIndex < 0) return null;
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  const nextIndex = normalizeMomentIndex(currentIndex + step, destinations.length);
  return destinations[nextIndex].id;
}

/** Zero-padded counter pieces: position 0 of 14 renders as 01 / 14. */
export function formatDestinationCounter(index: number, total: number): { current: string; total: string } {
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.trunc(total) : 0;
  const safeIndex = safeTotal === 0 ? 0 : normalizeMomentIndex(index, safeTotal);
  return {
    current: String(safeTotal === 0 ? 0 : safeIndex + 1).padStart(2, '0'),
    total: String(safeTotal).padStart(2, '0'),
  };
}

/**
 * Resolve a touch / pointer gesture into a moment change.
 * Short taps, mostly vertical scrolls, diagonal drags and over-long holds are ignored.
 */
export function resolveSwipe(sample: SwipeSample): SwipeDirection | null {
  const dx = sample.endX - sample.startX;
  const dy = sample.endY - sample.startY;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (sample.durationMs !== undefined && (!Number.isFinite(sample.durationMs) || sample.durationMs < 0 || sample.durationMs > SWIPE_MAX_DURATION)) {
    return null;
  }
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < SWIPE_MIN_DISTANCE) return null;
  if (absX < absY * SWIPE_DIRECTION_RATIO) return null;
  return dx < 0 ? 'next' : 'previous';
}

/** Arrow-key switching never steals input from editable fields. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"], [role="searchbox"]'));
}

/** Clicks on controls and floating surfaces must never dismiss the pod. */
export function isDismissBlocked(target: EventTarget | null): boolean {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) return false;
  return Boolean(target.closest('button, a, input, select, textarea, [data-no-dismiss="true"]'));
}

/** Label + visible glyph pairs for the four editorial tendency instruments. */
export const TENDENCY_ITEMS = [
  { key: 'crowd', label: '人气' },
  { key: 'calm', label: '松弛' },
  { key: 'photo', label: '出片' },
  { key: 'food', label: '逛吃' },
] as const;

