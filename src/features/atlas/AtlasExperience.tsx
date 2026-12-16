/**
 * ISOTHERM atlas — first-screen living isotherm field and Winter Compass.
 *
 * Integration contract:
 *   <AtlasExperience destinations activeMood onMoodChange onOpenDestination />
 * Renders the complete <section id="atlas" aria-labelledby="hero-title">.
 * Global header/footer stay outside. React owns semantic HTML controls and
 * filtered state; IsothermField owns WebGL2; atlasMap owns the shared d3-geo
 * projection used by mask, leaders and all 14 coordinate buttons.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type JSX } from 'react';
import { Icon } from '../../components/Icon';
import { Seal } from '../../components/Seal';
import { MOODS, SITE } from '../../data/taxonomy';
import { formatTempRange, joinClassNames } from '../../lib/format';
import type { Destination, MoodId } from '../../types/domain';
import { AtlasFallback } from './AtlasFallback';
import { AtlasInset } from './AtlasInset';
import { IsothermField, probeWebGL2 } from './IsothermField';
import { MOOD_FIELD_CAPTIONS } from './atlasAtmosphere';
import { computeAtlasLayout, createAtlasMask, leaderEnd, type AtlasLayout } from './atlasMap';
import { describeMoodView, nextMoodForToggle, pickRandomDestination, resolveMoodView } from './atlasModel';
import styles from './AtlasExperience.module.css';

export interface AtlasExperienceProps {
  destinations: Destination[];
  activeMood: MoodId | null;
  onMoodChange: (mood: MoodId | null) => void;
  onOpenDestination: (id: string) => void;
  /** True while a native modal dialog covers the first screen. */
  occluded?: boolean;
}

/** Spin duration shared by the dial CSS animation and the commit timer (ms). */
export const RANDOM_SPIN_MS = 1100;

const TAGLINE_PARTS = SITE.tagline.split('0℃');
const DIAL_TICKS = Array.from({ length: 60 }, (_, index) => index);

interface DialStyle extends CSSProperties {
  '--dial-from': string;
  '--dial-to': string;
  '--spin-duration': string;
}

type DialAngle = { from: number; to: number };

/**
 * First-screen atlas section. All pointer/animation work happens in
 * IsothermField; React state only changes on discrete UI events (mood, hover,
 * focus, random spin start/end), never inside requestAnimationFrame.
 */
export function AtlasExperience({ destinations, activeMood, onMoodChange, onOpenDestination, occluded = false }: AtlasExperienceProps): JSX.Element {
  const sectionRef = useRef<HTMLElement>(null);
  const mastheadRef = useRef<HTMLDivElement>(null);
  const consoleRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<IsothermField | null>(null);
  const layoutRef = useRef<AtlasLayout | null>(null);
  const measureKeyRef = useRef('');
  const onOpenRef = useRef(onOpenDestination);
  const spinTimerRef = useRef<number | null>(null);
  const randomizingRef = useRef(false);

  const [layout, setLayout] = useState<AtlasLayout | null>(null);
  const [useFallback, setUseFallback] = useState<boolean>(() => !probeWebGL2());
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [randomizing, setRandomizing] = useState(false);
  const [seekingId, setSeekingId] = useState<string | null>(null);
  const [dial, setDial] = useState<DialAngle>({ from: 0, to: 1080 });

  const view = useMemo(() => resolveMoodView(destinations, activeMood), [destinations, activeMood]);
  const announcement = describeMoodView(view);
  const currentMood = view.mood;
  const fieldCaption = MOOD_FIELD_CAPTIONS[currentMood ?? 'neutral'];

  /* Keep the latest callback in a ref so a long spin timer never calls a stale handler. */
  useEffect(() => {
    onOpenRef.current = onOpenDestination;
  }, [onOpenDestination]);

  /* ── Measurement: section, title block and console drive projection + declutter. ── */
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    let cancelled = false;

    const measure = () => {
      if (cancelled) return;
      const rect = section.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (width < 2 || height < 2) return;
      const mastRect = mastheadRef.current?.getBoundingClientRect();
      const consoleRect = consoleRef.current?.getBoundingClientRect();
      const relative = (box: DOMRect | undefined) => {
        if (!box || box.width <= 0 || box.height <= 0) return null;
        return { x0: box.left - rect.left, y0: box.top - rect.top, x1: box.right - rect.left, y1: box.bottom - rect.top };
      };
      const headerBottom = Number.parseFloat(getComputedStyle(section).paddingTop) || 72;
      const obstacles = { masthead: relative(mastRect), console: relative(consoleRect), headerBottom };
      const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const key = `${width}x${height}@${deviceDpr}|${JSON.stringify(obstacles)}|${destinations.map((item) => item.id + ':' + item.coordinates.join(',')).join(';')}`;
      if (key === measureKeyRef.current && layoutRef.current) return;
      measureKeyRef.current = key;
      const next = computeAtlasLayout(width, height, destinations, deviceDpr, obstacles);
      layoutRef.current = next;
      setLayout(next);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(section);
    if (mastheadRef.current) observer.observe(mastheadRef.current);
    if (consoleRef.current) observer.observe(consoleRef.current);
    window.addEventListener('resize', measure);
    /* Web-font swap can change the title/console boxes without changing section width. */
    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.ready.then(measure).catch(() => undefined);
    }
    return () => {
      cancelled = true;
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [destinations]);

  /* ── WebGL2 lifecycle. Created once per fallback state; StrictMode-safe. ── */
  useEffect(() => {
    if (useFallback) return;
    const canvas = canvasRef.current;
    const target = sectionRef.current;
    if (!canvas || !target) return;
    let engine: IsothermField | null = null;
    try {
      const rect = target.getBoundingClientRect();
      const initialLayout = layoutRef.current;
      engine = new IsothermField({
        canvas,
        interactionTarget: target,
        width: initialLayout?.width ?? Math.max(1, Math.round(rect.width)),
        height: initialLayout?.height ?? Math.max(1, Math.round(rect.height)),
        dpr: initialLayout?.dpr ?? Math.min(window.devicePixelRatio || 1, 2),
        mask: initialLayout ? createAtlasMask(initialLayout) : null,
        onContextLost: () => {
          engineRef.current = null;
          setUseFallback(true);
        },
      });
      engineRef.current = engine;
      canvas.dataset.renderer = 'webgl2';
    } catch {
      engine?.destroy();
      engineRef.current = null;
      /* Defer the state flip out of the effect body; the canvas stays hidden behind the fallback plate. */
      queueMicrotask(() => setUseFallback(true));
      return;
    }
    return () => {
      engine?.destroy();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, [useFallback]);

  /* Push new viewport/mask after every measured layout change. */
  useEffect(() => {
    if (useFallback || !layout) return;
    const engine = engineRef.current;
    if (!engine) return;
    engine.resize(layout.width, layout.height, layout.dpr);
    engine.setMask(createAtlasMask(layout));
  }, [layout, useFallback]);

  /* Dialog backdrops hide the shader, so do not keep drawing it behind the top layer. */
  useEffect(() => {
    engineRef.current?.setOccluded(occluded);
  }, [occluded, useFallback]);

  /* Mood changes are interpolated in the render loop; reduced-motion snaps one static frame. */
  useEffect(() => {
    engineRef.current?.setMood(activeMood);
  }, [activeMood, useFallback]);

  /* Hover / keyboard focus spotlights the destination's true projected coordinate. */
  const spotlightId = [hoverId, focusId].find((id): id is string => Boolean(id && view.matchedIds.has(id))) ?? null;
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (!spotlightId || !layout) {
      engine.setBeaconFocus(null);
      return;
    }
    const anchor = layout.anchors[spotlightId];
    engine.setBeaconFocus(anchor ? { x: anchor.x / layout.width, y: anchor.y / layout.height } : null);
  }, [spotlightId, layout, useFallback]);

  /* Clear a pending spin timer on unmount. */
  useEffect(
    () => () => {
      if (spinTimerRef.current !== null) {
        window.clearTimeout(spinTimerRef.current);
        spinTimerRef.current = null;
      }
      randomizingRef.current = false;
    },
    [],
  );

  const handleMoodSelect = (mood: MoodId | null) => {
    onMoodChange(mood);
  };

  const handleMoodToggle = (mood: MoodId) => {
    onMoodChange(nextMoodForToggle(currentMood, mood));
  };

  const handleRandom = () => {
    if (randomizingRef.current) return;
    const chosen = pickRandomDestination(view.pool);
    if (!chosen) return;
    const currentLayout = layoutRef.current;
    const anchor = currentLayout?.anchors[chosen.id];
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      /* Reduced motion: no dial spin, no timer, open the chosen realm at once. */
      onOpenDestination(chosen.id);
      return;
    }
    if (!currentLayout || !anchor) return;
    const nx = anchor.x / currentLayout.width;
    const ny = anchor.y / currentLayout.height;
    const rawAngle = (Math.atan2(anchor.x - currentLayout.width / 2, -(anchor.y - currentLayout.height / 2)) * 180) / Math.PI;
    const bearing = ((rawAngle % 360) + 360) % 360;
    setDial({ from: 0, to: 1080 + bearing });
    randomizingRef.current = true;
    setSeekingId(chosen.id);
    setRandomizing(true);
    engineRef.current?.startSearch({ x: nx, y: ny });
    if (spinTimerRef.current !== null) window.clearTimeout(spinTimerRef.current);
    spinTimerRef.current = window.setTimeout(() => {
      spinTimerRef.current = null;
      randomizingRef.current = false;
      engineRef.current?.stopSearch();
      setSeekingId(null);
      setRandomizing(false);
      onOpenRef.current(chosen.id);
    }, RANDOM_SPIN_MS);
  };

  const dialStyle: DialStyle = {
    '--dial-from': `${dial.from}deg`,
    '--dial-to': `${dial.to}deg`,
    '--spin-duration': `${RANDOM_SPIN_MS}ms`,
  };
  const mode = layout?.mode ?? 'wide';
  const zeroIndex = TAGLINE_PARTS.length > 1 ? 1 : -1;
  const taglineNode =
    zeroIndex > 0 ? (
      <>
        {TAGLINE_PARTS.slice(0, zeroIndex).join('0℃')}
        <span className={styles.taglineZero}>0℃</span>
        {TAGLINE_PARTS.slice(zeroIndex).join('0℃')}
      </>
    ) : (
      SITE.tagline
    );

  return (
    <section
      ref={sectionRef}
      id="atlas"
      aria-labelledby="hero-title"
      className={joinClassNames(styles.atlas, randomizing && styles.seeking)}
      data-layout={mode}
      data-mood={currentMood ?? 'all'}
      data-atlas-state={useFallback ? 'fallback' : 'webgl'}
      data-testid="atlas"
    >
      <div className={styles.backdrop} aria-hidden="true" />
      {!useFallback ? (
        <canvas ref={canvasRef} className={styles.canvas} data-testid="atlas-canvas" aria-hidden="true" />
      ) : layout ? (
        <AtlasFallback layout={layout} />
      ) : null}

      <div ref={mastheadRef} className={styles.masthead}>
        <div className={styles.kicker}>
          <span className={styles.kickerLatin}>{SITE.latin}</span>
          <span className={styles.kickerRule} aria-hidden="true" />
          <span className={styles.kickerIssue}>冬季观测图志 · 01</span>
        </div>
        <h1 id="hero-title" className={styles.title} aria-label={SITE.name}>
          <span className={styles.titleChar} aria-hidden="true">等</span>
          <span className={joinClassNames(styles.titleChar, styles.titleWarm)} aria-hidden="true">温</span>
          <span className={joinClassNames(styles.titleChar, styles.titleLine)} aria-hidden="true">线</span>
        </h1>
        <div className={styles.taglineRow}>
          <span className={styles.taglineRule} aria-hidden="true" />
          <p className={styles.tagline}>{taglineNode}</p>
          <Seal char="冬" size="sm" tone="cinnabar" className={styles.mastheadSeal} />
        </div>
      </div>

      {layout ? (
        <>
          <svg
            className={styles.leaders}
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            aria-hidden="true"
            focusable="false"
          >
            {destinations.map((destination) => {
              const anchor = layout.anchors[destination.id];
              const label = layout.labels[destination.id];
              if (!anchor || !label) return null;
              const end = leaderEnd(anchor, label, layout.beacon);
              const matched = view.matchedIds.has(destination.id);
              const lit = destination.id === spotlightId || destination.id === seekingId;
              return (
                <g
                  key={destination.id}
                  data-accent={destination.accent}
                  className={joinClassNames(styles.leader, lit && styles.leaderLit, !matched && styles.leaderDim)}
                  data-leader-id={destination.id}
                >
                  <line className={styles.leaderLine} x1={anchor.x} y1={anchor.y} x2={end.x} y2={end.y} />
                  <circle className={styles.leaderHalo} cx={anchor.x} cy={anchor.y} r={lit ? 11 : 7} />
                  <circle className={styles.leaderAnchor} cx={anchor.x} cy={anchor.y} r={4.4} />
                  <circle className={styles.leaderCore} cx={anchor.x} cy={anchor.y} r={1.7} />
                </g>
              );
            })}
          </svg>

          <div className={styles.beacons} role="group" aria-label="冬境坐标">
            {destinations.map((destination) => {
              const label = layout.labels[destination.id];
              if (!label) return null;
              const matched = view.matchedIds.has(destination.id);
              const lit = destination.id === spotlightId || destination.id === seekingId;
              const range = formatTempRange(destination.winter);
              return (
                <button
                  key={destination.id}
                  type="button"
                  data-accent={destination.accent}
                  data-destination-id={destination.id}
                  data-testid={`atlas-beacon-${destination.id}`}
                  data-mood-match={matched ? 'true' : 'false'}
                  className={joinClassNames(styles.beacon, lit && styles.beaconLit)}
                  style={{ left: `${label.x}px`, top: `${label.y}px`, width: `${layout.beacon.width}px`, height: `${layout.beacon.height}px` }}
                  title={`${destination.name} · ${range}`}
                  aria-disabled={!matched}
                  disabled={!matched}
                  onClick={() => {
                    if (!matched) return;
                    onOpenDestination(destination.id);
                  }}
                  onPointerEnter={() => setHoverId(destination.id)}
                  onPointerLeave={() => setHoverId((current) => (current === destination.id ? null : current))}
                  onFocus={() => setFocusId(destination.id)}
                  onBlur={() => setFocusId((current) => (current === destination.id ? null : current))}
                >
                  <Seal char={destination.seal} size="xs" tone="accent" className={styles.beaconSeal} style={{ '--seal-size': '1.5rem' } as CSSProperties} />
                  <span className={styles.beaconText}>
                    <span className={styles.beaconName}>{destination.shortName}</span>
                    <span className={styles.beaconTemp}>{range}</span>
                  </span>
                  <span className="sr-only">，打开冬境切片</span>
                </button>
              );
            })}
          </div>
          {layout.inset ? <AtlasInset box={layout.inset} /> : null}
        </>
      ) : null}

      <div ref={consoleRef} className={styles.console} data-testid="atlas-console">
        <div className={styles.compassPanel}>
          <div className={styles.compassHead}>
            <span className={styles.compassName}>冬游罗盘</span>
            <span className={styles.compassLatin} aria-hidden="true">WINTER COMPASS</span>
            <span className={styles.thermalLegend} aria-hidden="true">
              <span className={styles.legendLabel}>寒</span>
              <span className={styles.legendCold} />
              <span className={styles.legendZero}>0℃</span>
              <span className={styles.legendWarm} />
              <span className={styles.legendLabel}>暖</span>
            </span>
            <span className={styles.fieldCaption} aria-hidden="true">{fieldCaption}</span>
            <p className={styles.readout} role="status" aria-live="polite" aria-atomic="true" data-testid="atlas-readout">
              {announcement}
            </p>
          </div>
          <div className={styles.moodRow} role="group" aria-label="按心绪筛选冬境">
            <button
              type="button"
              className={joinClassNames(styles.moodButton, currentMood === null && styles.moodActive)}
              aria-pressed={currentMood === null}
              data-mood-option="all"
              data-testid="mood-all"
              onClick={() => handleMoodSelect(null)}
            >
              <Icon name="compass" size={18} strokeWidth={1.6} className={styles.moodIcon} />
              <span className={styles.moodLabel}>全部</span>
              <span className={styles.moodCount} aria-hidden="true">{destinations.length}</span>
            </button>
            {MOODS.map((mood) => {
              const pressed = currentMood === mood.id;
              return (
                <button
                  key={mood.id}
                  type="button"
                  className={joinClassNames(styles.moodButton, pressed && styles.moodActive)}
                  aria-pressed={pressed}
                  data-mood-option={mood.id}
                  data-testid={`mood-${mood.id}`}
                  title={`${mood.label}：${mood.blurb}`}
                  onClick={() => handleMoodToggle(mood.id)}
                >
                  <Icon name={mood.icon} size={18} strokeWidth={1.6} className={styles.moodIcon} />
                  <span className={styles.moodLabel}>{mood.label}</span>
                  <span className={styles.moodCount} aria-hidden="true">{view.counts[mood.id]}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          className={joinClassNames(styles.dial, randomizing && styles.dialSeeking)}
          style={dialStyle}
          data-testid="random-winter"
          disabled={randomizing || view.pool.length === 0}
          aria-busy={randomizing}
          aria-label="让冬天替我选"
          onClick={handleRandom}
        >
          <span className={styles.dialFace} aria-hidden="true" />
          <svg className={styles.dialRing} viewBox="0 0 132 132" aria-hidden="true" focusable="false">
            <circle className={styles.dialRail} cx="66" cy="66" r="65" />
            <g className={styles.dialTicks}>
              {DIAL_TICKS.map((index) => {
                const major = index % 5 === 0;
                const angle = (index * 6 * Math.PI) / 180;
                const inner = major ? 57.4 : 60.4;
                const outer = 65;
                const sin = Math.sin(angle);
                const cos = Math.cos(angle);
                return (
                  <line
                    key={index}
                    className={major ? styles.dialTickMajor : styles.dialTickMinor}
                    x1={66 + inner * sin}
                    y1={66 - inner * cos}
                    x2={66 + outer * sin}
                    y2={66 - outer * cos}
                  />
                );
              })}
            </g>
            <g className={styles.dialPointer}>
              <path d="M66 0.8 L71.6 15.4 L66 12.9 L60.4 15.4 Z" />
            </g>
          </svg>
          <span className={styles.dialSweep} aria-hidden="true" />
          <span className={styles.dialInner}>
            <span className={styles.dialWord}>让冬天</span>
            <span className={styles.dialWordStrong}>替我选</span>
            <span className={styles.dialMicro} aria-hidden="true" />
          </span>
        </button>
      </div>
    </section>
  );
}
