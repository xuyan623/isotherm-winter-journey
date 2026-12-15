import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { Icon } from '../../components/Icon';
import { ResponsivePhoto } from '../../components/ResponsivePhoto';
import { Seal } from '../../components/Seal';
import { MAX_TRIP_STOPS, MOMENTS, TRANSPORT_LABEL } from '../../data/taxonomy';
import { formatBudget, formatLatitude, formatTempRange, joinClassNames } from '../../lib/format';
import { getPhoto } from '../../lib/media';
import type { Destination, MediaEntry, MomentKey } from '../../types/domain';
import { AmbientCanvas } from './AmbientCanvas';
import {
  BACKDROP_CLICK_TOLERANCE,
  TENDENCY_ITEMS,
  TRANSPORT_ICON,
  TRIP_FULL_HINT,
  formatDestinationCounter,
  isDismissBlocked,
  isEditableTarget,
  momentIndex,
  neighborDestinationId,
  resolveSwipe,
  stepMoment,
} from './destination';
import styles from './DestinationDialog.module.css';

export interface DestinationDialogProps {
  destinations: Destination[];
  destinationId: string | null;
  media: Record<string, MediaEntry>;
  tripIds: string[];
  onToggleTrip: (id: string) => void;
  onSelectDestination: (id: string) => void;
  onOpenDuel: (id: string) => void;
  onClose: () => void;
}

interface DialogSurfaceProps extends Omit<DestinationDialogProps, 'destinationId'> {
  destination: Destination;
  index: number;
  total: number;
}

interface ClimateSceneProps {
  dialogRef: RefObject<HTMLDialogElement | null>;
  destination: Destination;
  media: Record<string, MediaEntry>;
  tripIds: string[];
  titleId: string;
  suppressClickUntilRef: { current: number };
  onToggleTrip: (id: string) => void;
  onOpenDuel: (id: string) => void;
}

const GAUGE_RADIUS = 26;
const GAUGE_CIRCUMFERENCE = 2 * Math.PI * GAUGE_RADIUS;
const GAUGE_TICKS = [0, 1, 2, 3, 4] as const;

/** Three drifting isotherm contours used as the pod masthead mark. */
function IsothermMark() {
  return (
    <svg
      className={styles.brandMark}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 7.4c2.7-1.9 5-1.9 7.2 0s4.6 1.9 7.3 0 3.1-1.4 3.1-1.4" />
      <path d="M2.5 12.2c3.3-2.1 6.3-2.1 9.4 0s6.1 2.1 9.6 0" />
      <path d="M3.8 16.8c2.6-1.6 4.7-1.6 6.8 0s4.2 1.6 6.8 0 3.4-1.2 3.4-1.2" />
      <circle cx="12" cy="12.2" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

interface TendencyGaugeProps {
  id: string;
  label: string;
  score: number;
}

/** Square-ticked ring meter: one filled arc segment per tendency point. */
function TendencyGauge({ id, label, score }: TendencyGaugeProps) {
  const safeScore = Math.min(5, Math.max(1, score));
  const arc = GAUGE_CIRCUMFERENCE * (safeScore / 5);
  return (
    <div
      className={styles.gauge}
      role="meter"
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={5}
      aria-valuenow={safeScore}
      aria-valuetext={`${safeScore} / 5`}
      data-testid={`destination-tendency-${id}`}
    >
      <div className={styles.gaugeRing}>
        <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
          <circle cx="32" cy="32" r={GAUGE_RADIUS} className={styles.gaugeTrack} />
          <circle
            cx="32"
            cy="32"
            r={GAUGE_RADIUS}
            className={styles.gaugeArc}
            strokeDasharray={`${arc} ${GAUGE_CIRCUMFERENCE - arc}`}
            transform="rotate(-90 32 32)"
          />
          {GAUGE_TICKS.map((tick) => {
            const angle = ((-90 + tick * 72) * Math.PI) / 180;
            const cosine = Math.cos(angle);
            const sine = Math.sin(angle);
            return (
              <line
                key={tick}
                x1={32 + cosine * 30.2}
                y1={32 + sine * 30.2}
                x2={32 + cosine * 31.8}
                y2={32 + sine * 31.8}
                className={styles.gaugeTick}
              />
            );
          })}
        </svg>
        <span className={styles.gaugeValue} aria-hidden="true">
          {safeScore}
        </span>
      </div>
      <span className={styles.gaugeLabel} aria-hidden="true">
        {label}
      </span>
    </div>
  );
}

/**
 * ISOTHERM climate pod. The parent mounts this only while destinationId is set
 * and keeps it in sync with the address bar; this component owns the native
 * modal lifecycle, focus return and body scroll lock.
 */
export function DestinationDialog({
  destinations,
  destinationId,
  media,
  tripIds,
  onToggleTrip,
  onSelectDestination,
  onOpenDuel,
  onClose,
}: DestinationDialogProps): JSX.Element | null {
  const destination = destinationId === null ? undefined : destinations.find((item) => item.id === destinationId);
  if (!destination) return null;
  return (
    <DialogSurface
      destination={destination}
      destinations={destinations}
      index={destinations.findIndex((item) => item.id === destination.id)}
      total={destinations.length}
      media={media}
      tripIds={tripIds}
      onToggleTrip={onToggleTrip}
      onSelectDestination={onSelectDestination}
      onOpenDuel={onOpenDuel}
      onClose={onClose}
    />
  );
}

function DialogSurface({
  destination,
  destinations,
  index,
  total,
  media,
  tripIds,
  onToggleTrip,
  onSelectDestination,
  onOpenDuel,
  onClose,
}: DialogSurfaceProps): JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const pressRef = useRef<{ x: number; y: number; backdrop: boolean } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const titleId = `destination-title-${destination.id}`;
  const counter = formatDestinationCounter(Math.max(0, index), total);
  const hasNeighbors = total > 1;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const body = document.body;
    const alreadyLocked = body.classList.contains('is-locked');
    if (!alreadyLocked) body.classList.add('is-locked');
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    closeButtonRef.current?.focus({ preventScroll: true });
    return () => {
      if (!alreadyLocked) body.classList.remove('is-locked');
      if (dialog.open) {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      }
      if (previousFocus && previousFocus.isConnected && previousFocus !== document.body) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  // When the URL swaps destinations, a focused control inside the keyed scene is replaced.
  // Keep keyboard users inside the modal by falling back to the close button.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog?.open) return;
    const active = document.activeElement;
    if (!active || active === document.body || active === dialog) {
      closeButtonRef.current?.focus({ preventScroll: true });
    }
  }, [destination.id]);

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    onClose();
  };

  const handleDialogPointerDown = (event: ReactPointerEvent<HTMLDialogElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      pressRef.current = null;
      return;
    }
    pressRef.current = {
      x: event.clientX,
      y: event.clientY,
      backdrop: event.target === event.currentTarget || !isDismissBlocked(event.target),
    };
  };

  const handleDialogClick = (event: ReactMouseEvent<HTMLDialogElement>) => {
    const press = pressRef.current;
    pressRef.current = null;
    if (!press || !press.backdrop) return;
    if (performance.now() < suppressClickUntilRef.current) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > BACKDROP_CLICK_TOLERANCE) return;
    if (isDismissBlocked(event.target)) return;
    onClose();
  };

  const goPrevious = () => {
    const previousId = neighborDestinationId(destinations, destination.id, -1);
    if (previousId && previousId !== destination.id) onSelectDestination(previousId);
  };

  const goNext = () => {
    const nextId = neighborDestinationId(destinations, destination.id, 1);
    if (nextId && nextId !== destination.id) onSelectDestination(nextId);
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      data-accent={destination.accent}
      aria-labelledby={titleId}
      data-testid="destination-dialog"
      data-destination-id={destination.id}
      onCancel={handleCancel}
      onPointerDown={handleDialogPointerDown}
      onClick={handleDialogClick}
    >
      <div className={styles.pod}>
        <header className={styles.topbar}>
          <div className={styles.brand} data-no-dismiss="true">
            <IsothermMark />
            <span className={styles.brandLatin}>ISOTHERM</span>
            <span className={styles.brandRule} aria-hidden="true" />
            <span className={styles.brandCn}>冬境切片</span>
          </div>
          <nav className={styles.nav} aria-label="冬境导航" data-no-dismiss="true">
            <span className={styles.counter} data-testid="destination-counter" aria-label={`第 ${Math.max(0, index) + 1} 处，共 ${total} 处`}>
              <span className={styles.counterCurrent}>{counter.current}</span>
              <span className={styles.counterSep} aria-hidden="true">/</span>
              <span className={styles.counterTotal}>{counter.total}</span>
            </span>
            <button
              type="button"
              className={styles.navBtn}
              aria-label="上一处冬境"
              data-testid="destination-prev"
              disabled={!hasNeighbors}
              onClick={goPrevious}
            >
              <Icon name="arrow-left" size={18} />
              <span className={styles.navLabel}>上一处</span>
            </button>
            <button
              type="button"
              className={styles.navBtn}
              aria-label="下一处冬境"
              data-testid="destination-next"
              disabled={!hasNeighbors}
              onClick={goNext}
            >
              <Icon name="arrow-right" size={18} />
              <span className={styles.navLabel}>下一处</span>
            </button>
            <button
              ref={closeButtonRef}
              type="button"
              className={joinClassNames(styles.navBtn, styles.iconBtn, styles.closeBtn)}
              aria-label="关闭冬境切片"
              data-testid="destination-close"
              onClick={onClose}
            >
              <Icon name="close" size={20} />
            </button>
          </nav>
        </header>
        <ClimateScene
          key={destination.id}
          dialogRef={dialogRef}
          destination={destination}
          media={media}
          tripIds={tripIds}
          titleId={titleId}
          suppressClickUntilRef={suppressClickUntilRef}
          onToggleTrip={onToggleTrip}
          onOpenDuel={onOpenDuel}
        />
      </div>
    </dialog>
  );
}

/** Keyed by destination id: the moment state, scroll position and capacity notice reset on every new place. */
function ClimateScene({
  dialogRef,
  destination,
  media,
  tripIds,
  titleId,
  suppressClickUntilRef,
  onToggleTrip,
  onOpenDuel,
}: ClimateSceneProps): JSX.Element {
  const [activeMoment, setActiveMoment] = useState<MomentKey>('morning');
  const [hintAttempt, setHintAttempt] = useState(0);
  const swipeRef = useRef<{ pointerId: number; x: number; y: number; at: number } | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      // Native modal dialogs can let activeElement rest on <body> for one Tab
      // between the last and first controls. Keep the cycle unbroken inside.
      if (event.key === 'Tab') {
        const focusables = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((element) => element.getClientRects().length > 0);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const activeElement = document.activeElement;
        if (!dialog.contains(activeElement)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
          return;
        }
        if (event.shiftKey && activeElement === first) {
          event.preventDefault();
          last.focus();
          return;
        }
        if (!event.shiftKey && activeElement === last) {
          event.preventDefault();
          first.focus();
          return;
        }
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      setActiveMoment((current) => stepMoment(current, delta));
    };
    dialog.addEventListener('keydown', handleKeyDown);
    return () => dialog.removeEventListener('keydown', handleKeyDown);
  }, [dialogRef]);

  const activeIndex = momentIndex(activeMoment);
  const activeMeta = MOMENTS[activeIndex];
  const activeCopy = destination.moments[activeMoment];
  const inTrip = tripIds.includes(destination.id);
  const isTripFull = tripIds.length >= MAX_TRIP_STOPS;
  const showFullHint = hintAttempt > 0 && !inTrip && isTripFull;

  const handleToggleTrip = () => {
    if (!inTrip && isTripFull) setHintAttempt((count) => count + 1);
    else setHintAttempt(0);
    onToggleTrip(destination.id);
  };

  const handleSwipeStart = (event: ReactPointerEvent<HTMLElement>) => {
    if (!event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target;
    if (target instanceof Element && target.closest('button, a, input, select, textarea, [role="button"]')) return;
    swipeRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now() };
  };

  const handleSwipeEnd = (event: ReactPointerEvent<HTMLElement>) => {
    const start = swipeRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    swipeRef.current = null;
    const direction = resolveSwipe({
      startX: start.x,
      startY: start.y,
      endX: event.clientX,
      endY: event.clientY,
      durationMs: performance.now() - start.at,
    });
    if (!direction) return;
    suppressClickUntilRef.current = performance.now() + 400;
    setActiveMoment((current) => stepMoment(current, direction === 'next' ? 1 : -1));
  };

  const handleSwipeCancel = (event: ReactPointerEvent<HTMLElement>) => {
    if (swipeRef.current?.pointerId === event.pointerId) swipeRef.current = null;
  };

  return (
    <>
      <div
        className={styles.stage}
        data-pod-backdrop="true"
        data-testid="destination-backdrop"
        data-moment={activeMoment}
      >
        <div className={styles.slides} key={`slides-${destination.id}`}>
          {MOMENTS.map((moment) => {
            const isActive = moment.key === activeMoment;
            const photo = getPhoto(media, destination.id, moment.key);
            return (
              <div
                key={moment.key}
                className={joinClassNames(styles.slide, isActive && styles.slideActive)}
                aria-hidden={isActive ? undefined : true}
                data-testid={`destination-slide-${moment.key}`}
                data-active={isActive ? 'true' : 'false'}
              >
                <ResponsivePhoto
                  image={photo}
                  alt={isActive ? photo?.alt : ''}
                  sizes="100vw"
                  className={styles.photo}
                  imgClassName={styles.photoImg}
                  loading={isActive ? 'eager' : 'lazy'}
                  fetchPriority={isActive ? 'high' : 'low'}
                />
              </div>
            );
          })}
        </div>
        <div className={styles.scrim} />
        <AmbientCanvas
          className={styles.ambient}
          atmosphere={destination.atmosphere}
          accent={destination.accent}
          moment={activeMoment}
        />
      </div>

      <div className={styles.viewport} data-testid="destination-viewport" data-moment={activeMoment}>
        <div className={styles.view}>
          <div className={styles.grid}>
            <section
              className={styles.hero}
              data-testid="destination-hero"
              aria-labelledby={titleId}
              onPointerDown={handleSwipeStart}
              onPointerUp={handleSwipeEnd}
              onPointerCancel={handleSwipeCancel}
            >
              <div className={styles.heroCopy} key={`hero-${destination.id}`}>
                <div className={styles.captionLive} aria-live="polite" aria-atomic="true">
                  <p className={styles.caption} key={`${destination.id}-${activeMoment}`} data-testid="destination-caption" data-moment={activeMoment}>
                    <span className={styles.captionKicker}>{activeMeta.longLabel}</span>
                    <span className={styles.captionRule} aria-hidden="true" />
                    <span className={styles.captionText}>{activeCopy.caption}</span>
                  </p>
                </div>
                <h2 id={titleId} className={styles.title} data-testid="destination-title">
                  {destination.name}
                </h2>
                <div className={styles.heroLower}>
                  <p className={styles.invite}>{destination.invite}</p>
                  <p className={styles.meta}>
                    <span className={styles.metaLat}>{formatLatitude(destination.coordinates[1])}</span>
                    <span className={styles.metaDot} aria-hidden="true">·</span>
                    <span className={styles.metaRegion}>{destination.region}</span>
                    <span className={styles.metaRule} aria-hidden="true" />
                    <span className={styles.metaTemp} data-testid="destination-hero-temp">
                      <Icon name="thermo" size={14} />
                      <span className="sr-only">参考温区</span>
                      <span>{formatTempRange(destination.winter)}</span>
                    </span>
                  </p>
                  {destination.advisory ? (
                    <p className={styles.advisory} data-testid="destination-advisory">
                      <Icon name="info" size={13} />
                      <span>{destination.advisory}</span>
                    </p>
                  ) : null}
                </div>
              </div>
              <div className={styles.sealStamp}>
                <Seal char={destination.seal} size="xl" tone="accent" />
              </div>
            </section>

            <aside className={styles.rail} aria-label="行前读数" data-no-dismiss="true">
              <div className={styles.moments} role="group" aria-label="选择时刻">
                {MOMENTS.map((moment) => {
                  const isActive = moment.key === activeMoment;
                  return (
                    <button
                      key={moment.key}
                      type="button"
                      className={styles.momentBtn}
                      aria-pressed={isActive}
                      aria-label={moment.longLabel}
                      data-testid={`destination-moment-${moment.key}`}
                      onClick={() => setActiveMoment(moment.key)}
                    >
                      <span className={styles.momentGlyph} aria-hidden="true" data-glyph={moment.label} />
                      <span className={styles.momentLong} aria-hidden="true">
                        {moment.longLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              <dl className={styles.stats} aria-label="行前参考">
                <div className={styles.stat}>
                  <dt className={styles.statLabel}>
                    <Icon name="thermo" size={15} />
                    <span>参考温区</span>
                  </dt>
                  <dd className={styles.statValue} data-testid="destination-temp">
                    {formatTempRange(destination.winter)}
                  </dd>
                  <dd className={styles.statNote}>1–2 月参考</dd>
                </div>
                <div className={styles.stat}>
                  <dt className={styles.statLabel}>
                    <Icon name="calendar" size={15} />
                    <span>建议停留</span>
                  </dt>
                  <dd className={styles.statValue} data-testid="destination-stay">
                    <span>{destination.recommendedDays}</span>
                    <span className={styles.statUnit}>天</span>
                  </dd>
                </div>
                <div className={styles.stat}>
                  <dt className={styles.statLabel}>
                    <Icon name="wallet" size={15} />
                    <span>日均预算</span>
                  </dt>
                  <dd className={joinClassNames(styles.statValue, styles.statValueBudget)} data-testid="destination-budget">
                    {formatBudget(destination.dailyBudget)}
                  </dd>
                  <dd className={joinClassNames(styles.statNote, styles.statNoteBudget)}>
                    <span>元/人·天</span>
                    <span className={styles.estimate}>估算</span>
                  </dd>
                </div>
                <div className={styles.stat}>
                  <dt className={styles.statLabel}>
                    <Icon name="compass" size={15} />
                    <span>到达方式</span>
                  </dt>
                  <dd className={styles.arrivalList} data-testid="destination-access">
                    {destination.access.length > 0 ? (
                      destination.access.map((mode) => (
                        <span key={mode} className={styles.arrivalMode}>
                          <Icon name={TRANSPORT_ICON[mode]} size={15} />
                          <span>{TRANSPORT_LABEL[mode]}</span>
                        </span>
                      ))
                    ) : (
                      <span className={styles.arrivalMode}>—</span>
                    )}
                  </dd>
                </div>
              </dl>

              <div className={styles.tendency}>
                <p className={styles.railKicker}>编辑倾向</p>
                <div className={styles.gauges}>
                  {TENDENCY_ITEMS.map((item) => (
                    <TendencyGauge key={item.key} id={item.key} label={item.label} score={destination.scores[item.key]} />
                  ))}
                </div>
              </div>
            </aside>
          </div>

          <div className={styles.strip}>
            <div className={styles.tagGroup}>
              <span className={styles.tagGroupLabel}>值得做</span>
              <ul className={styles.tagList} aria-label="值得做">
                {destination.experiences.slice(0, 4).map((item, itemIndex) => (
                  <li key={`${item.label}-${itemIndex}`} className={styles.experienceTag}>
                    <Icon name={item.icon} size={17} />
                    <span>{item.label}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className={styles.tagGroup}>
              <span className={styles.tagGroupLabel}>带上</span>
              <ul className={styles.tagList} aria-label="带上">
                {destination.packing.slice(0, 2).map((item, itemIndex) => (
                  <li key={`${item}-${itemIndex}`} className={styles.packingTag}>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      <footer className={styles.dock} data-no-dismiss="true">
        <div
          className={joinClassNames(styles.hintRegion, showFullHint && styles.hintRegionOn)}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-testid="destination-trip-hint"
          data-state={showFullHint ? 'visible' : 'idle'}
        >
          {showFullHint ? (
            <p key={hintAttempt} className={styles.hint} data-testid="destination-trip-hint-text">
              <Icon name="info" size={16} />
              <span>{TRIP_FULL_HINT}</span>
            </p>
          ) : null}
        </div>
        <div className={styles.dockActions}>
          <button
            type="button"
            className={styles.primaryBtn}
            aria-pressed={inTrip}
            data-state={inTrip ? 'sealed' : 'idle'}
            data-testid="destination-toggle-trip"
            onClick={handleToggleTrip}
          >
            {inTrip ? (
              <span className={styles.stampSeal} aria-hidden="true">
                <Seal char={destination.seal} size="xs" tone="cinnabar" />
              </span>
            ) : (
              <Icon name="plus" size={18} />
            )}
            <span>{inTrip ? '已盖印' : '加入行程'}</span>
          </button>
          <button
            type="button"
            className={styles.duelBtn}
            data-testid="destination-duel"
            onClick={() => onOpenDuel(destination.id)}
          >
            <Icon name="swap" size={18} />
            <span>去对决</span>
          </button>
        </div>
      </footer>
    </>
  );
}
