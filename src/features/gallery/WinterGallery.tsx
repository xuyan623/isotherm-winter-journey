import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type TransitionEvent as ReactTransitionEvent,
} from 'react';
import { Icon } from '../../components/Icon';
import { ResponsivePhoto } from '../../components/ResponsivePhoto';
import { Seal } from '../../components/Seal';
import { formatLatitude, formatTempRange, joinClassNames } from '../../lib/format';
import { getPhoto } from '../../lib/media';
import type { Destination, MediaEntry, MoodId } from '../../types/domain';
import {
  filterDestinations,
  galleryEmptyCopy,
  galleryStatusLabel,
  getGalleryNavState,
  panelFormat,
} from './galleryModel';
import styles from './WinterGallery.module.css';

export interface WinterGalleryProps {
  destinations: Destination[];
  media: Record<string, MediaEntry>;
  activeMood: MoodId | null;
  onOpenDestination: (id: string) => void;
  onClearMood: () => void;
}

/** Mouse travel before a press becomes a drag; shorter presses stay native button clicks. */
const DRAG_THRESHOLD_PX = 6;
/** Released drags past this travel commit to the next snap in the drag direction. */
const DRAG_SNAP_COMMIT_PX = 24;
/** Grace period that lets a post-drag click be swallowed even if no click is dispatched. */
const CLICK_SUPPRESS_MS = 140;
/** Short editorial subtitle beneath the exhibition title. */
const SUBTITLE = '十四帧寒暖，一卷冬色';

/**
 * Reachable scroll offsets where each mounted frame starts, after scroll-padding
 * and clamping to the track's maximum scroll. Used only to bias the CSS snap
 * toward the drag direction once a mouse drag is clearly intentional.
 */
function readSnapPositions(track: HTMLDivElement): number[] {
  const trackRect = track.getBoundingClientRect();
  const computed = window.getComputedStyle(track);
  const snapPadding = Number.parseFloat(computed.scrollPaddingLeft) || Number.parseFloat(computed.paddingLeft) || 0;
  const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
  const positions: number[] = [];
  for (const child of Array.from(track.children)) {
    if (!(child instanceof HTMLElement) || !child.hasAttribute('data-gallery-panel')) continue;
    const rawLeft = child.getBoundingClientRect().left - trackRect.left + track.scrollLeft - snapPadding;
    positions.push(Math.min(maxScroll, Math.max(0, Math.round(rawLeft))));
  }
  return [...new Set(positions)].sort((a, b) => a - b);
}

/**
 * Winter Gallery: a paper-white exhibition wall showing morning photographs as a
 * horizontal roll of mixed film formats. The section is fully controlled by App:
 * destinations/media supply content, activeMood filters it and opening a panel or
 * clearing the mood is delegated back through callbacks.
 */
export function WinterGallery({
  destinations,
  media,
  activeMood,
  onOpenDestination,
  onClearMood,
}: WinterGalleryProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [nav, setNav] = useState({ canGoBack: false, canGoForward: false });

  const visibleDestinations = useMemo(
    () => filterDestinations(destinations, activeMood),
    [destinations, activeMood],
  );
  const hasPanels = visibleDestinations.length > 0;
  const statusLabel = galleryStatusLabel(activeMood, visibleDestinations.length);
  const emptyCopy = galleryEmptyCopy(activeMood);

  /** Re-reads the track metrics that decide whether the arrows can move further. */
  const syncNav = useCallback(() => {
    const track = trackRef.current;
    if (!track) {
      setNav((previous) => (previous.canGoBack || previous.canGoForward ? { canGoBack: false, canGoForward: false } : previous));
      return;
    }
    const next = getGalleryNavState(track.scrollLeft, track.clientWidth, track.scrollWidth);
    setNav((previous) =>
      previous.canGoBack === next.canGoBack && previous.canGoForward === next.canGoForward ? previous : next,
    );
  }, []);

  /** Detaches an in-flight mouse drag when a new filter result replaces the roll. */
  const cancelActiveDrag = useCallback(() => {
    const cleanup = dragCleanupRef.current;
    if (!cleanup) return;
    cleanup();
    setIsDragging(false);
  }, []);

  // A new filter result always starts again from the first frame of the roll.
  useLayoutEffect(() => {
    cancelActiveDrag();
    const track = trackRef.current;
    if (track) track.scrollLeft = 0;
    syncNav();
  }, [activeMood, destinations, cancelActiveDrag, syncNav]);

  // Track width changes (viewport resize, sidebar, orientation) change arrow availability.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    syncNav();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncNav);
    observer.observe(track);
    return () => observer.disconnect();
  }, [activeMood, destinations, syncNav]);

  useEffect(
    () => () => {
      dragCleanupRef.current?.();
      if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    },
    [],
  );

  /**
   * Desktop mouse drag: the press is only promoted to a drag after the pointer
   * travels at least DRAG_THRESHOLD_PX. Shorter travel is left untouched so the
   * native button click opens the destination; longer travel suppresses that one
   * click and scrolls the track one-to-one with the pointer. Touch and pen are
   * ignored here so horizontal swipes use native scrolling and vertical pans
   * remain owned by the page.
   */
  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    if (dragCleanupRef.current) return;
    const track = trackRef.current;
    if (!track) return;
    const el: HTMLDivElement = track;

    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = null;
    }
    suppressClickRef.current = false;

    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startScrollLeft = el.scrollLeft;
    let dragging = false;

    function releaseCapture() {
      try {
        if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
      } catch {
        // The pointer can already be gone; there is nothing left to release.
      }
    }

    function detach() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      window.removeEventListener('blur', onEnd);
      if (dragCleanupRef.current === cleanup) dragCleanupRef.current = null;
    }

    function cleanup() {
      detach();
      releaseCapture();
    }

    function onMove(moveEvent: PointerEvent) {
      if (moveEvent.pointerId !== pointerId) return;
      const deltaX = moveEvent.clientX - startX;
      if (!dragging) {
        if (Math.abs(deltaX) < DRAG_THRESHOLD_PX) return;
        dragging = true;
        suppressClickRef.current = true;
        try {
          el.setPointerCapture(pointerId);
        } catch {
          // Window listeners keep the drag alive when pointer capture is unavailable.
        }
        setIsDragging(true);
      }
      el.scrollLeft = startScrollLeft - deltaX;
    }

    function onEnd(endEvent: Event) {
      if (endEvent.type !== 'blur') {
        const endedPointerId = (endEvent as PointerEvent).pointerId;
        if (endedPointerId !== pointerId) return;
      }
      detach();
      releaseCapture();
      if (!dragging) return;

      // Snap is paused during the drag so movement stays 1:1 with the pointer.
      // Before restoring it, commit intentional travel to the adjacent snap in
      // the drag direction; otherwise CSS snaps to the nearest frame as usual.
      const releasedAt = el.scrollLeft;
      const travelled = releasedAt - startScrollLeft;
      if (Math.abs(travelled) >= DRAG_SNAP_COMMIT_PX) {
        const snapPositions = readSnapPositions(el);
        if (snapPositions.length > 0) {
          let target = snapPositions[0];
          for (const position of snapPositions) {
            if (Math.abs(position - releasedAt) < Math.abs(target - releasedAt)) target = position;
          }
          if (travelled > 0) {
            const next = snapPositions.find((position) => position > startScrollLeft + 1);
            if (next !== undefined && target < next) target = next;
          } else {
            const previous = [...snapPositions].reverse().find((position) => position < startScrollLeft - 1);
            if (previous !== undefined && target > previous) target = previous;
          }
          el.scrollLeft = target;
        }
      }

      setIsDragging(false);
      syncNav();
      // The click generated by this drag arrives right after pointerup; clear the
      // guard afterwards in case the browser chose not to synthesize a click.
      if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = window.setTimeout(() => {
        suppressClickRef.current = false;
        suppressTimerRef.current = null;
      }, CLICK_SUPPRESS_MS);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    window.addEventListener('blur', onEnd);
    dragCleanupRef.current = cleanup;
  }

  /** Swallows only the single click that follows a completed mouse drag. */
  function handleTrackClickCapture(event: ReactMouseEvent<HTMLDivElement>) {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = null;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  /** Arrow keys step focus through the mounted panels without hijacking vertical keys. */
  function handleTrackKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const panel = target.closest<HTMLButtonElement>('button[data-gallery-panel]');
    if (!panel || !event.currentTarget.contains(panel)) return;
    const panels = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-gallery-panel]'));
    const currentIndex = panels.indexOf(panel);
    if (currentIndex < 0) return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    panels[currentIndex + step]?.focus();
  }

  /** Re-checks the arrow states once a hover/focus bloom settles and changes track width. */
  function handleTransitionEnd(event: ReactTransitionEvent<HTMLDivElement>) {
    if (event.propertyName === 'flex-basis') syncNav();
  }

  /** Arrows move by exactly one visible screen, snapping off when reduced motion is requested. */
  function scrollByScreen(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track) return;
    const reduceMotion =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollBy({ left: direction * track.clientWidth, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  return (
    <section
      id="gallery"
      className={joinClassNames('theme-paper', styles.gallery)}
      aria-labelledby="gallery-title"
      data-active-mood={activeMood ?? 'all'}
    >
      <div className={styles.shell}>
        <header className={styles.masthead}>
          <div className={styles.titleBlock}>
            <p className={styles.kicker} aria-hidden="true">
              <span className={styles.kickerRule} />
              <span>冬日显影</span>
              <span className={styles.kickerLatin}>Winter Reel</span>
            </p>
            <h2 id="gallery-title" className={styles.title}>冬境长卷</h2>
            <p className={styles.subtitle}>{SUBTITLE}</p>
          </div>
          <div className={styles.side}>
            <div className={styles.filterState}>
              <p className={styles.status} aria-live="polite" aria-atomic="true" data-testid="gallery-status">
                <span className={styles.statusMark} aria-hidden="true" />
                <span>{statusLabel}</span>
              </p>
              {activeMood !== null && hasPanels ? (
                <button type="button" className={styles.clearButton} onClick={onClearMood}>
                  看全部
                </button>
              ) : null}
            </div>
            <div className={styles.nav} role="group" aria-label="冬境长卷浏览">
              <button
                type="button"
                className={styles.navButton}
                aria-label="向左浏览冬境长卷"
                disabled={!hasPanels || !nav.canGoBack}
                onClick={() => scrollByScreen(-1)}
              >
                <Icon name="arrow-left" size={20} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                className={styles.navButton}
                aria-label="向右浏览冬境长卷"
                disabled={!hasPanels || !nav.canGoForward}
                onClick={() => scrollByScreen(1)}
              >
                <Icon name="arrow-right" size={20} strokeWidth={1.5} />
              </button>
            </div>
          </div>
        </header>
      </div>

      <div className={styles.stage}>
        <div className={styles.shell}>
          {hasPanels ? (
            <div
              ref={trackRef}
              className={styles.track}
              data-dragging={isDragging ? 'true' : undefined}
              onPointerDown={handlePointerDown}
              onClickCapture={handleTrackClickCapture}
              onKeyDown={handleTrackKeyDown}
              onScroll={syncNav}
              onTransitionEnd={handleTransitionEnd}
              onDragStart={(event) => event.preventDefault()}
            >
              {visibleDestinations.map((destination, index) => {
                const format = panelFormat(index);
                const frameNumber = String(index + 1).padStart(2, '0');
                return (
                  <button
                    key={destination.id}
                    type="button"
                    className={joinClassNames(styles.panel, styles[format])}
                    data-gallery-panel=""
                    data-format={format}
                    data-accent={destination.accent}
                    data-testid={`gallery-panel-${destination.id}`}
                    onClick={() => onOpenDestination(destination.id)}
                  >
                    <ResponsivePhoto
                      image={getPhoto(media, destination.id, 'morning')}
                      className={styles.photo}
                      imgClassName={styles.photoImg}
                      sizes="(max-width: 640px) 80vw, (max-width: 1100px) 50vw, 40rem"
                      loading={index < 2 ? 'eager' : 'lazy'}
                      fetchPriority={index === 0 ? 'high' : 'auto'}
                    />
                    <span className={styles.scrim} aria-hidden="true" />
                    <span className={styles.railPerf} aria-hidden="true" />
                    <span className={styles.frameTag} aria-hidden="true">
                      <span className={styles.tagDot} />
                      <span>胶片 {frameNumber}</span>
                    </span>
                    <span className={styles.caption}>
                      <span className={styles.origin}>
                        <span>{destination.region}</span>
                        <span className={styles.originRule} aria-hidden="true" />
                        <span className={styles.latitude}>{formatLatitude(destination.coordinates[1])}</span>
                      </span>
                      <span className={styles.nameRow}>
                        <span className={styles.name}>{destination.name}</span>
                        <Seal char={destination.seal} size="md" className={styles.seal} />
                      </span>
                      <span className={styles.footer}>
                        <span className={styles.temperature}>
                          <Icon name="thermo" size={15} strokeWidth={1.7} />
                          <span className={styles.tempLabel}>温区</span>
                          <span className={styles.tempValue}>{formatTempRange(destination.winter)}</span>
                        </span>
                        <span className={styles.enter} aria-hidden="true">
                          <span>展卷</span>
                          <Icon name="arrow-right" size={16} strokeWidth={1.7} />
                        </span>
                      </span>
                    </span>
                    <span className="sr-only">，打开{destination.name}冬境切片</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className={styles.empty} data-testid="gallery-empty">
              <div className={styles.emptyMark} aria-hidden="true">
                <Icon name="snow" size={26} strokeWidth={1.3} />
              </div>
              <p className={styles.emptyTitle}>{emptyCopy.title}</p>
              <p className={styles.emptyHint}>{emptyCopy.hint}</p>
              <button type="button" className={styles.emptyAction} onClick={onClearMood}>
                看全部
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
