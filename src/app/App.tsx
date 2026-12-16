import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { DESTINATIONS } from '../data/destinations';
import { SITE as SITE_COPY } from '../data/taxonomy';
import type { Destination, MoodId, TripStop } from '../types/domain';
import { MEDIA } from '../lib/content';
import { normalizeTrip, toggleStop } from '../lib/trip';
import {
  buildShareSearch,
  parseUrlState,
  readStoredTrip,
  resolveInitialTrip,
  updateSearchParams,
  writeStoredTrip,
} from '../lib/urlState';
import { SiteHeader, type NavTarget } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import { Toast, type ToastData } from '../components/Toast';
import { ScrollHairline } from '../components/ScrollHairline';
import { AtlasExperience } from '../features/atlas/AtlasExperience';
import { WinterGallery } from '../features/gallery/WinterGallery';
import styles from './App.module.css';

// First-screen bundles stay lean: chapters and overlays below the fold are fetched
// on demand and prefetched during idle time so opening them still feels instant.
const DuelSection = lazy(() => import('../features/compare/DuelSection').then((module) => ({ default: module.DuelSection })));
const TripSection = lazy(() => import('../features/trip/TripSection').then((module) => ({ default: module.TripSection })));
const DestinationDialog = lazy(() =>
  import('../features/destination/DestinationDialog').then((module) => ({ default: module.DestinationDialog })),
);
const SourcesDialog = lazy(() => import('../components/SourcesDialog').then((module) => ({ default: module.SourcesDialog })));

type ToastTarget = 'trip';

interface AppToast extends ToastData {
  target?: ToastTarget;
}

interface InitialState {
  place: string | null;
  versus: [string, string];
  trip: TripStop[];
  storage: Storage | null;
}

function getBrowserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readInitialState(): InitialState {
  const search = window.location.search;
  const storage = getBrowserStorage();
  const parsed = parseUrlState(search, DESTINATIONS, SITE_COPY.defaultVersus);
  const trip = resolveInitialTrip(search, storage, DESTINATIONS);
  return { place: parsed.place, versus: parsed.versus, trip, storage };
}

function buildUrl(search: string): string {
  return `${window.location.pathname}${search ? `?${search}` : ''}`;
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function LazyChapter() {
  // No id on the placeholder: the real section appears once its chunk lands, so
  // scroll/query helpers never latch onto a node that React is about to replace.
  return <div className={styles.lazyChapter} aria-hidden="true" />;
}

export function App() {
  const [initial] = useState<InitialState>(readInitialState);
  const storageRef = useRef<Storage | null>(initial.storage);
  const [mood, setMood] = useState<MoodId | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(initial.place);
  const [versus, setVersus] = useState<[string, string]>(initial.versus);
  const [trip, setTrip] = useState<TripStop[]>(initial.trip);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [toast, setToast] = useState<AppToast | null>(null);

  const tripRef = useRef<TripStop[]>(initial.trip);
  const placeRef = useRef<string | null>(initial.place);
  const lastPlaceTriggerRef = useRef<HTMLElement | null>(null);
  const pushedPlaceRef = useRef(false);
  const afterPopRef = useRef<(() => void) | null>(null);
  const toastCounterRef = useRef(0);

  const replaceRoute = useCallback((patch: Parameters<typeof updateSearchParams>[1], sourceSearch?: string) => {
    const search = updateSearchParams(sourceSearch ?? window.location.search, patch);
    window.history.replaceState(window.history.state ?? null, '', buildUrl(search));
  }, []);

  const showToast = useCallback((message: string, actionLabel?: string, target?: ToastTarget) => {
    toastCounterRef.current += 1;
    setToast({ id: toastCounterRef.current, message, actionLabel, target });
  }, []);

  const scrollToTarget = useCallback((target: NavTarget) => {
    const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
    if (target === 'top') {
      window.scrollTo({ top: 0, behavior });
      return;
    }
    let attempts = 0;
    const scrollWhenReady = () => {
      const section = document.getElementById(target);
      if (section) {
        section.scrollIntoView({ behavior, block: 'start' });
        return;
      }
      attempts += 1;
      if (attempts <= 120) window.requestAnimationFrame(scrollWhenReady);
    };
    window.requestAnimationFrame(scrollWhenReady);
  }, []);

  const persistTrip = useCallback(
    (next: TripStop[], options?: { skipRoute?: boolean; search?: string }) => {
      const normalized = normalizeTrip(next, DESTINATIONS);
      tripRef.current = normalized;
      setTrip(normalized);
      writeStoredTrip(storageRef.current, normalized);
      if (!options?.skipRoute) replaceRoute({ trip: normalized }, options?.search);
    },
    [replaceRoute],
  );

  useEffect(() => {
    writeStoredTrip(storageRef.current, trip);
  }, [trip]);

  useEffect(() => {
    const handlePopState = () => {
      const search = window.location.search;
      const parsed = parseUrlState(search, DESTINATIONS, SITE_COPY.defaultVersus);
      // Leaving an open destination sheet must not undo trip edits made inside it.
      // Shared or local-trip links can leave a stale `trip` value on the previous
      // history entry; restore the live trip and heal that entry's URL.
      const leavingPlace = placeRef.current !== null && parsed.place === null;
      placeRef.current = parsed.place;
      setPlaceId(parsed.place);
      setVersus(parsed.versus);
      if (leavingPlace) {
        setTrip(tripRef.current);
        const healedSearch = updateSearchParams(search, { trip: tripRef.current });
        window.history.replaceState(window.history.state ?? null, '', buildUrl(healedSearch));
      } else if (parsed.trip !== null) {
        tripRef.current = parsed.trip;
        setTrip(parsed.trip);
      } else {
        const stored = readStoredTrip(storageRef.current, DESTINATIONS);
        tripRef.current = stored;
        setTrip(stored);
      }
      pushedPlaceRef.current = false;
      const after = afterPopRef.current;
      afterPopRef.current = null;
      after?.();
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let idleHandle: number | null = null;
    let timer: number | null = null;
    let cancelled = false;
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    const prefetch = () => {
      if (cancelled) return;
      void Promise.all([
        import('../features/compare/DuelSection'),
        import('../features/trip/TripSection'),
        import('../features/destination/DestinationDialog'),
        import('../components/SourcesDialog'),
      ]);
    };
    const schedulePrefetch = () => {
      if (cancelled) return;
      if (typeof idleWindow.requestIdleCallback === 'function') {
        idleHandle = idleWindow.requestIdleCallback(prefetch, { timeout: 2500 });
      } else {
        timer = window.setTimeout(prefetch, 1400);
      }
    };
    // Wait until the browser has finished its first-load work before warming
    // interactive overlays; on-demand import() still covers immediate clicks.
    if (document.readyState === 'complete') schedulePrefetch();
    else window.addEventListener('load', schedulePrefetch, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener('load', schedulePrefetch);
      if (idleHandle !== null) idleWindow.cancelIdleCallback?.(idleHandle);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  const openPlace = useCallback(
    (id: string) => {
      if (!DESTINATIONS.some((destination) => destination.id === id)) return;
      if (placeId === null) {
        const active = document.activeElement;
        lastPlaceTriggerRef.current =
          active instanceof HTMLElement && active !== document.body
            ? active
            : document.querySelector<HTMLElement>('[data-testid="random-winter"]');
      }
      const search = updateSearchParams(window.location.search, { place: id });
      if (placeId === null) {
        window.history.pushState({ isothermPlace: true }, '', buildUrl(search));
        pushedPlaceRef.current = true;
      } else {
        window.history.replaceState(window.history.state ?? null, '', buildUrl(search));
      }
      placeRef.current = id;
      setPlaceId(id);
    },
    [placeId],
  );

  const closePlace = useCallback(() => {
    if (placeId === null) return;
    const restoreTriggerFocus = () => {
      const trigger = lastPlaceTriggerRef.current;
      if (!trigger?.isConnected) return;
      window.requestAnimationFrame(() => trigger.focus({ preventScroll: true }));
    };
    if (pushedPlaceRef.current) {
      pushedPlaceRef.current = false;
      afterPopRef.current = () => {
        setPlaceId(null);
        restoreTriggerFocus();
      };
      window.history.back();
    } else {
      replaceRoute({ place: null });
      placeRef.current = null;
      setPlaceId(null);
      restoreTriggerFocus();
    }
  }, [placeId, replaceRoute]);

  const selectPlace = useCallback(
    (id: string) => {
      if (!DESTINATIONS.some((destination) => destination.id === id)) return;
      replaceRoute({ place: id });
      placeRef.current = id;
      setPlaceId(id);
    },
    [replaceRoute],
  );

  const openDuelFromPlace = useCallback(
    (id: string) => {
      const other = versus[1] === id ? versus[0] : versus[1];
      const fallback = DESTINATIONS.find((destination) => destination.id !== id)?.id ?? id;
      const nextPair: [string, string] = [id, other !== id ? other : fallback];
      const finish = () => {
        setVersus(nextPair);
        replaceRoute({ versus: nextPair, place: null });
        placeRef.current = null;
        setPlaceId(null);
        scrollToTarget('duel');
      };
      if (pushedPlaceRef.current) {
        pushedPlaceRef.current = false;
        afterPopRef.current = finish;
        window.history.back();
      } else {
        finish();
      }
    },
    [replaceRoute, scrollToTarget, versus],
  );

  const handleToggleTrip = useCallback(
    (id: string) => {
      const result = toggleStop(trip, id, DESTINATIONS);
      if (result.result === 'full') {
        showToast('登机牌最多 4 站，先移除一枚印章再添', '查看登机牌', 'trip');
        return;
      }
      if (result.result === 'unchanged') return;
      persistTrip(result.stops);
      const destination = DESTINATIONS.find((item) => item.id === id);
      if (result.result === 'added') {
        showToast(`已把「${destination?.name ?? ''}」盖进登机牌`, '查看登机牌', 'trip');
      } else {
        showToast(`已从登机牌移除「${destination?.name ?? ''}」`);
      }
    },
    [persistTrip, showToast, trip],
  );

  const handleTripChange = useCallback(
    (next: TripStop[]) => {
      persistTrip(next);
    },
    [persistTrip],
  );

  const handlePairChange = useCallback(
    (next: [string, string]) => {
      setVersus(next);
      replaceRoute({ versus: next });
    },
    [replaceRoute],
  );

  const handleToastAction = useCallback(() => {
    const target = toast?.target;
    setToast(null);
    if (target) scrollToTarget(target);
  }, [scrollToTarget, toast]);

  const scrollToSources = useCallback(() => setSourcesOpen(true), []);

  const currentDestination: Destination | null = DESTINATIONS.find((destination) => destination.id === placeId) ?? null;
  const search = window.location.search;
  const shareSearch = buildShareSearch(search, trip);
  const shareUrl = `${window.location.origin}${window.location.pathname}${shareSearch ? `?${shareSearch}` : ''}`;
  const tripIds = trip.map((stop) => stop.id);

  return (
    <div className={styles.app} data-testid="app-shell">
      <a className="skip-link" href="#main-content">跳到主要内容</a>
      <ScrollHairline />
      <SiteHeader tripCount={trip.length} onNavigate={scrollToTarget} />
      <main id="main-content" className={styles.main}>
        <AtlasExperience
          destinations={DESTINATIONS}
          activeMood={mood}
          occluded={placeId !== null || sourcesOpen}
          onMoodChange={setMood}
          onOpenDestination={openPlace}
        />
        <WinterGallery
          destinations={DESTINATIONS}
          media={MEDIA}
          activeMood={mood}
          onOpenDestination={openPlace}
          onClearMood={() => setMood(null)}
        />
        <Suspense fallback={<LazyChapter />}>
          <DuelSection
            destinations={DESTINATIONS}
            media={MEDIA}
            pair={versus}
            onPairChange={handlePairChange}
            onOpenDestination={openPlace}
          />
        </Suspense>
        <Suspense fallback={<LazyChapter />}>
          <TripSection
            destinations={DESTINATIONS}
            trip={trip}
            onChange={handleTripChange}
            onOpenDestination={openPlace}
            shareUrl={shareUrl}
            onGoExplore={() => scrollToTarget('atlas')}
          />
        </Suspense>
      </main>
      <SiteFooter onOpenSources={scrollToSources} onNavigateTop={() => scrollToTarget('top')} />
      <Suspense fallback={null}>
        {currentDestination ? (
          <DestinationDialog
            destinations={DESTINATIONS}
            destinationId={currentDestination.id}
            media={MEDIA}
            tripIds={tripIds}
            onToggleTrip={handleToggleTrip}
            onSelectDestination={selectPlace}
            onOpenDuel={openDuelFromPlace}
            onClose={closePlace}
          />
        ) : null}
      </Suspense>
      <Suspense fallback={null}>
        {sourcesOpen ? <SourcesDialog destinations={DESTINATIONS} media={MEDIA} onClose={() => setSourcesOpen(false)} /> : null}
      </Suspense>
      <Toast toast={toast} onAction={handleToastAction} onDismiss={() => setToast(null)} />
    </div>
  );
}
