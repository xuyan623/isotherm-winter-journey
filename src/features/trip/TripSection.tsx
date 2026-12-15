import {
  useEffect,
  useId,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type SyntheticEvent,
} from 'react';
import { Icon } from '../../components/Icon';
import { Seal } from '../../components/Seal';
import { MAX_STOP_DAYS, MAX_TRIP_STOPS, MIN_STOP_DAYS } from '../../data/taxonomy';
import { formatTempRange, signedTemp } from '../../lib/format';
import { POSTER_FILENAME, POSTER_HEIGHT, POSTER_WIDTH, renderTripPoster } from '../../lib/poster';
import {
  encodeTrip,
  formatTripBudget,
  formatTripTempRange,
  moveStop,
  normalizeTrip,
  removeStop,
  setStopDays,
  summarizeTrip,
  temperaturePosition,
} from '../../lib/trip';
import type { Destination, TripStop } from '../../types/domain';
import styles from './TripSection.module.css';

export interface TripSectionProps {
  destinations: Destination[];
  trip: TripStop[];
  onChange: (stops: TripStop[]) => void;
  onOpenDestination: (id: string) => void;
  shareUrl: string;
  onGoExplore: () => void;
}

type CopyStatus = 'idle' | 'copying' | 'copied' | 'manual';
type PosterPhase = 'idle' | 'generating' | 'ready' | 'error';

const POSTER_ERROR_MESSAGE = '没能盖出这张登机牌，请稍后重试。';

/**
 * Clipboard action mounted with a trip + URL key. A new key remounts the component, so any
 * previous success or manual-copy hint disappears without a state-resetting effect.
 */
function CopyTripLink({ shareUrl }: { shareUrl: string }): JSX.Element {
  const [status, setStatus] = useState<CopyStatus>('idle');
  const inFlightRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (status !== 'manual') return;
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [status]);

  const handleCopy = async (): Promise<void> => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setStatus('copying');
    try {
      const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
      if (!clipboard || typeof clipboard.writeText !== 'function') {
        throw new Error('clipboard-unavailable');
      }
      await clipboard.writeText(shareUrl);
      setStatus('copied');
    } catch {
      setStatus('manual');
    } finally {
      inFlightRef.current = false;
    }
  };

  return (
    <div className={styles.copyBlock}>
      <button
        type="button"
        className={styles.secondaryAction}
        onClick={() => {
          void handleCopy();
        }}
        disabled={status === 'copying'}
        aria-busy={status === 'copying' || undefined}
        data-testid="copy-trip-link"
      >
        <Icon name={status === 'copied' ? 'check' : 'copy'} size={18} />
        <span>复制行程链接</span>
      </button>
      <p className={styles.copyStatus} role="status" aria-live="polite" data-testid="copy-status">
        {status === 'copied' ? (
          <>
            <Icon name="check" size={16} />
            <span>已复制</span>
          </>
        ) : null}
      </p>
      {status === 'manual' ? (
        <div className={styles.copyFallback} data-testid="copy-fallback">
          <p className={styles.copyFallbackText}>
            <Icon name="info" size={16} />
            <span>请手动复制链接</span>
          </p>
          <input
            ref={inputRef}
            className={styles.copyInput}
            type="text"
            readOnly
            value={shareUrl}
            aria-label="行程分享链接"
            onFocus={(event) => event.currentTarget.select()}
            data-testid="share-url-input"
          />
        </div>
      ) : null}
    </div>
  );
}

/** Winter boarding pass with seal collection, stay controls, summary stub and PNG export. */
export function TripSection({
  destinations,
  trip,
  onChange,
  onOpenDestination,
  shareUrl,
  onGoExplore,
}: TripSectionProps): JSX.Element {
  const safeDestinations = Array.isArray(destinations)
    ? destinations.filter((item): item is Destination => Boolean(item) && typeof item.id === 'string' && typeof item.name === 'string')
    : [];
  const stops = normalizeTrip(Array.isArray(trip) ? trip : [], safeDestinations);
  const summary = summarizeTrip(stops, safeDestinations);
  const empty = stops.length === 0;
  const destinationById = new Map<string, Destination>();
  for (const destination of safeDestinations) {
    if (!destinationById.has(destination.id)) destinationById.set(destination.id, destination);
  }
  const tripKey = encodeTrip(stops);
  const copyContextKey = JSON.stringify([shareUrl ?? '', tripKey]);

  const posterTitleId = useId();
  const [posterPhase, setPosterPhase] = useState<PosterPhase>('idle');
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [posterError, setPosterError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const generationRef = useRef(0);
  const generatingRef = useRef(false);
  const latestTripKeyRef = useRef(tripKey);
  const generating = posterPhase === 'generating';

  useEffect(() => {
    latestTripKeyRef.current = tripKey;
  }, [tripKey]);

  /* Invalidate any in-flight canvas render when the section unmounts. */
  useEffect(() => {
    return () => {
      generationRef.current += 1;
      generatingRef.current = false;
    };
  }, []);

  /* Native modal lifecycle: showModal on open, close + focus restoration on exit. */
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (dialogOpen) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
      return;
    }
    if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      const opener = openerRef.current;
      if (opener && opener.isConnected) opener.focus();
      else exportButtonRef.current?.focus();
    }
  }, [dialogOpen]);

  /* Keep the page behind the modal from scrolling while it is open. */
  useEffect(() => {
    if (!dialogOpen) return;
    const wasLocked = document.body.classList.contains('is-locked');
    document.body.classList.add('is-locked');
    return () => {
      if (!wasLocked) document.body.classList.remove('is-locked');
    };
  }, [dialogOpen]);

  const closeDialog = (): void => {
    generationRef.current += 1;
    generatingRef.current = false;
    setDialogOpen(false);
    setPosterUrl(null);
    setPosterPhase('idle');
    setPosterError(null);
  };

  const runGeneration = async (): Promise<void> => {
    if (generatingRef.current || empty) return;
    generatingRef.current = true;
    const run = generationRef.current + 1;
    generationRef.current = run;
    const sourceTripKey = tripKey;
    const dialog = dialogRef.current;
    if (!dialog?.open) {
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      openerRef.current = active instanceof HTMLElement && active !== document.body ? active : exportButtonRef.current;
    }
    setPosterPhase('generating');
    setPosterError(null);
    setPosterUrl(null);
    try {
      const canvas = await renderTripPoster({ stops, destinations: safeDestinations, generatedAt: new Date() });
      const dataUrl = canvas.toDataURL('image/png');
      if (run !== generationRef.current) return;
      if (latestTripKeyRef.current !== sourceTripKey) {
        setPosterPhase('idle');
        return;
      }
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png')) {
        throw new Error('poster-encoding-failed');
      }
      setPosterUrl(dataUrl);
      setPosterPhase('ready');
      setDialogOpen(true);
    } catch {
      if (run !== generationRef.current) return;
      setPosterUrl(null);
      setPosterPhase('error');
      setPosterError(POSTER_ERROR_MESSAGE);
    } finally {
      if (run === generationRef.current) generatingRef.current = false;
    }
  };

  const handleDialogCancel = (event: SyntheticEvent<HTMLDialogElement>): void => {
    event.preventDefault();
    closeDialog();
  };

  const handleDialogClick = (event: ReactMouseEvent<HTMLDialogElement>): void => {
    if (event.target === event.currentTarget) closeDialog();
  };

 const handleNativeClose = (): void => {
   if (dialogOpen) closeDialog();
 };

  /* Keep Tab and Shift+Tab cycling through the visible controls of the modal. */
  const handleDialogKeyDown = (event: ReactKeyboardEvent<HTMLDialogElement>): void => {
    if (event.key !== 'Tab') return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0);
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
      return;
    }
    if (active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

 const remainingStamps = Math.max(0, MAX_TRIP_STOPS - stops.length);

  return (
    <section id="trip" className={styles.trip} aria-labelledby="trip-title">
      <div className={styles.contours} aria-hidden="true" />
      <div className={styles.inner}>
        <header className={styles.head}>
          <p className={styles.kicker}>
            <span className={styles.kickerLine} aria-hidden="true" />
            <span>ISOTHERM · 冬境印存</span>
          </p>
          <div className={styles.headingRow}>
            <h2 id="trip-title" className={styles.title}>
              寒假登机牌
            </h2>
            <p className={styles.lede}>把想去的冬天，盖进同一张票根。</p>
          </div>
        </header>

        <div className={styles.board}>
          <article className={styles.ticket} data-testid="boarding-pass" aria-label="寒假登机牌票根">
            <header className={styles.ticketHead}>
              <div className={styles.ticketBrand}>
                <span className={styles.brandWord}>等温线</span>
                <span className={styles.brandLatin}>ISOTHERM</span>
              </div>
              <p className={styles.ticketMeta}>
                <span>寒假登机牌</span>
                <span className={styles.metaDivider} aria-hidden="true">
                  /
                </span>
                <span>冬境印存</span>
                <span className={styles.metaCount}>
                  {String(summary.count).padStart(2, '0')} / {String(MAX_TRIP_STOPS).padStart(2, '0')}
                </span>
              </p>
            </header>

            <div className={styles.ticketBody}>
              {empty ? (
                <div className={styles.empty} data-testid="trip-empty">
                  <div className={styles.emptyMark} aria-hidden="true">
                    <span className={styles.emptySeal}>
                      <Seal char="冬" size="lg" tone="outline" plain />
                    </span>
                    <span className={styles.emptyPlus}>
                      <Icon name="plus" size={14} />
                    </span>
                  </div>
                  <h3 className={styles.emptyTitle}>还没盖下第一枚冬境印</h3>
                  <p className={styles.emptyCopy}>从一处冬境开始，把假期盖成票根。</p>
                  <button type="button" className={styles.exploreButton} onClick={onGoExplore} data-testid="go-explore">
                    <span>去寻一个冬天</span>
                    <Icon name="arrow-right" size={18} />
                  </button>
                </div>
              ) : (
                <div className={styles.listWrap}>
                  <div className={styles.listHead}>
                    <h3 className={styles.listTitle}>冬境印存</h3>
                    <span className={styles.listLatin} aria-hidden="true">WINTER STOPS</span>
                    <span className={styles.listHint}>{remainingStamps === 0 ? '已满 4 站' : `还可盖 ${remainingStamps} 枚`}</span>
                  </div>
                  <ol className={styles.stops} aria-label="已选冬境">
                    {stops.map((stop, index) => {
                      const destination = destinationById.get(stop.id);
                      if (!destination) return null;
                      const name = destination.name;
                      const lowDisabled = stop.days <= MIN_STOP_DAYS;
                      const highDisabled = stop.days >= MAX_STOP_DAYS;
                      return (
                        <li key={stop.id} className={styles.stop} data-testid={`trip-stop-${stop.id}`}>
                          <span className={styles.ordinal} aria-hidden="true">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span className={styles.sealWrap} data-accent={destination.accent}>
                            <Seal char={destination.seal} size="lg" tone="accent" />
                          </span>
                          <div className={styles.stopMain}>
                            <button
                              type="button"
                              className={styles.stopName}
                              onClick={() => onOpenDestination(stop.id)}
                              title={`查看${name}`}
                            >
                              <span className={styles.stopNameText}>{name}</span>
                              <Icon name="arrow-right" size={17} className={styles.nameArrow} />
                            </button>
                            <p className={styles.stopMeta}>
                              <span className={styles.stopRegion}>{destination.region}</span>
                              <span className={styles.metaDot} aria-hidden="true">
                                ·
                              </span>
                              <span className={styles.stopTemp}>参考温区 {formatTempRange(destination.winter)}</span>
                            </p>
                          </div>
                          <div className={styles.stopControls}>
                            <div className={styles.stepper} role="group" aria-label={`${name}停留天数`}>
                              <button
                                type="button"
                                className={styles.stepButton}
                                aria-label={`减少${name}停留天数`}
                                disabled={lowDisabled}
                                onClick={() => onChange(setStopDays(stops, stop.id, stop.days - 1))}
                                data-testid={`days-minus-${stop.id}`}
                              >
                                <Icon name="minus" size={16} />
                              </button>
                              <output className={styles.daysOutput} aria-label={`${name}停留 ${stop.days} 天`} aria-live="polite">
                                <span className={styles.daysValue}>{stop.days}</span>
                                <span className={styles.daysUnit}>天</span>
                              </output>
                              <button
                                type="button"
                                className={styles.stepButton}
                                aria-label={`增加${name}停留天数`}
                                disabled={highDisabled}
                                onClick={() => onChange(setStopDays(stops, stop.id, stop.days + 1))}
                                data-testid={`days-plus-${stop.id}`}
                              >
                                <Icon name="plus" size={16} />
                              </button>
                            </div>
                            <div className={styles.orderGroup} role="group" aria-label={`${name}排序与移除`}>
                              <button
                                type="button"
                                className={styles.orderButton}
                                aria-label={`上移${name}`}
                                disabled={index === 0}
                                onClick={() => onChange(moveStop(stops, index, -1))}
                                data-testid={`move-up-${stop.id}`}
                              >
                                <Icon name="arrow-up" size={16} />
                              </button>
                              <button
                                type="button"
                                className={styles.orderButton}
                                aria-label={`下移${name}`}
                                disabled={index === stops.length - 1}
                                onClick={() => onChange(moveStop(stops, index, 1))}
                                data-testid={`move-down-${stop.id}`}
                              >
                                <Icon name="arrow-down" size={16} />
                              </button>
                              <span className={styles.controlDivider} aria-hidden="true" />
                              <button
                                type="button"
                                className={`${styles.orderButton} ${styles.removeButton}`}
                                aria-label={`移除${name}`}
                                onClick={() => onChange(removeStop(stops, stop.id))}
                                data-testid={`remove-${stop.id}`}
                              >
                                <Icon name="close" size={16} />
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </div>

            <div className={styles.perf} aria-hidden="true">
              <span className={styles.perfLine} />
              <span className={styles.perfLabel}>存根</span>
              <span className={styles.perfLine} />
            </div>

            <footer className={styles.stub} data-testid="trip-summary">
              <div className={styles.stubHead}>
                <h3 className={styles.stubTitle}>行程汇总</h3>
                <p className={styles.headline} data-testid="trip-headline">
                  <strong>{summary.count}</strong> 站 · 共 <strong>{summary.totalDays}</strong> 天
                </p>
                <p className={styles.sealCount} data-testid="trip-seal-count">
                  印章数 <strong>{summary.count}</strong> 枚
                </p>
              </div>
              <div className={styles.figures}>
                <div className={styles.budgetBlock}>
                  <p className={styles.metricLabel}>
                    人均预算
                    <span className={styles.estimateTag}>估算</span>
                  </p>
                  <p className={styles.budgetValue} data-testid="trip-budget">
                    {empty ? '—' : formatTripBudget(summary)}
                  </p>
                  <p className={styles.budgetScope}>不含出发地往返大交通 · 非报价</p>
                </div>
                <div className={styles.tempBlock}>
                  <div className={styles.tempHead}>
                    <p className={styles.metricLabel}>
                      温区带
                      <span className={styles.metricNote}>1–2 月参考</span>
                    </p>
                    <p className={styles.tempRange} data-testid="trip-temp-range">
                      {empty ? '—' : formatTripTempRange(summary)}
                    </p>
                  </div>
                  <div className={styles.tempRail} role="group" aria-label="参考温区带">
                    <div className={styles.tempTrack}>
                      {empty
                        ? null
                        : stops.map((stop) => {
                            const destination = destinationById.get(stop.id);
                            if (!destination) return null;
                            const midpoint = (destination.winter.low + destination.winter.high) / 2;
                            const position = temperaturePosition(midpoint, summary.tempLow, summary.tempHigh);
                            return (
                              <span
                                key={stop.id}
                                className={styles.tempTick}
                                data-accent={destination.accent}
                                style={{ left: `${(position * 100).toFixed(2)}%` }}
                                role="img"
                                aria-label={`${destination.name}，参考温区 ${formatTempRange(destination.winter)}`}
                                title={`${destination.name} ${formatTempRange(destination.winter)}`}
                                data-testid={`temp-tick-${stop.id}`}
                              />
                            );
                          })}
                    </div>
                  </div>
                  <div className={styles.tempExtremes}>
                    <span>
                      最冷 <strong>{empty ? '—' : signedTemp(summary.tempLow)}</strong>
                    </span>
                    <span>
                      最热 <strong>{empty ? '—' : signedTemp(summary.tempHigh)}</strong>
                    </span>
                  </div>
                </div>
              </div>
            </footer>
          </article>

          <aside className={styles.rail} aria-label="票务操作">
            <div className={styles.railHead}>
              <p className={styles.railKicker}>
                <span className={styles.kickerMark} aria-hidden="true" />
                <span>TICKET DESK · 票务台</span>
              </p>
              <h3 className={styles.railTitle}>把这一程，裁下带走。</h3>
              <p className={styles.railCopy}>
                {empty ? '先盖下一枚冬境印，再取走你的登机牌。' : '票据为 1080 × 1350 像素 PNG，可保存收藏。'}
              </p>
            </div>
            <div className={styles.actions}>
              <button
                ref={exportButtonRef}
                type="button"
                className={styles.primaryAction}
                onClick={() => {
                  void runGeneration();
                }}
                disabled={empty || generating}
                aria-busy={generating || undefined}
                data-testid="download-ticket"
              >
                <Icon name={generating ? 'sparkle' : 'download'} size={20} />
                <span>{generating ? '正在盖印…' : '下载我的寒假登机牌'}</span>
              </button>
              {!dialogOpen && posterPhase === 'error' && posterError ? (
                <div className={styles.actionError} role="alert" data-testid="poster-error">
                  <p>
                    <Icon name="info" size={17} />
                    <span>{posterError}</span>
                  </p>
                  <button
                    type="button"
                    className={styles.retryButton}
                    onClick={() => {
                      void runGeneration();
                    }}
                  >
                    重试
                  </button>
                </div>
              ) : null}
              <CopyTripLink key={copyContextKey} shareUrl={shareUrl ?? ''} />
            </div>
            <div className={styles.railNotes}>
              <p>最多 4 站 · 每站停留 1–8 天</p>
              <p>温区为 1–2 月气候参考，非实时预报</p>
            </div>
          </aside>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        className={styles.posterDialog}
        aria-labelledby={posterTitleId}
        data-testid="poster-dialog"
       onCancel={handleDialogCancel}
       onClick={handleDialogClick}
       onClose={handleNativeClose}
        onKeyDown={handleDialogKeyDown}
     >
        {dialogOpen ? (
          <div className={styles.posterPanel}>
            <header className={styles.posterHead}>
              <div>
                <p className={styles.posterKicker}>ISOTHERM · PREVIEW</p>
                <h2 id={posterTitleId} className={styles.posterTitle}>
                  登机牌预览
                </h2>
              </div>
              <p className={styles.posterNote}>
                {posterPhase === 'ready' ? '已盖上这一程的冬境印。' : posterPhase === 'error' ? '盖印中断，请再试一次。' : '印泥未干，稍候片刻。'}
              </p>
            </header>
            <div className={styles.posterStage} aria-busy={generating || undefined}>
              {generating ? (
                <div className={styles.posterLoading} role="status" data-testid="poster-loading">
                  <span className={styles.loadingMark} aria-hidden="true">
                    冬
                  </span>
                  <p>正在盖印…</p>
                </div>
              ) : null}
              {posterPhase === 'ready' && posterUrl ? (
                <img
                  className={styles.posterImage}
                  src={posterUrl}
                  width={POSTER_WIDTH}
                  height={POSTER_HEIGHT}
                  alt="等温线寒假登机牌票据预览"
                  data-testid="poster-image"
                />
              ) : null}
              {posterPhase === 'error' && posterError ? (
                <div className={styles.posterError} role="alert" data-testid="poster-dialog-error">
                  <p>{posterError}</p>
                  <button
                    type="button"
                    className={styles.posterRetry}
                    onClick={() => {
                      void runGeneration();
                    }}
                  >
                    重试
                  </button>
                </div>
              ) : null}
            </div>
            <footer className={styles.posterActions}>
              {posterPhase === 'ready' && posterUrl ? (
                <a className={styles.saveButton} href={posterUrl} download={POSTER_FILENAME} data-testid="save-png">
                  <Icon name="download" size={18} />
                  <span>保存 PNG</span>
                </a>
              ) : null}
              <button
                type="button"
                className={styles.regenButton}
                onClick={() => {
                  void runGeneration();
                }}
                disabled={generating}
                aria-busy={generating || undefined}
                data-testid="regenerate-poster"
              >
                <Icon name="sparkle" size={18} />
                <span>{generating ? '正在盖印…' : '重新生成'}</span>
              </button>
              <button type="button" className={styles.closeButton} onClick={closeDialog} data-testid="close-poster">
                关闭
              </button>
            </footer>
          </div>
        ) : null}
      </dialog>
    </section>
  );
}
