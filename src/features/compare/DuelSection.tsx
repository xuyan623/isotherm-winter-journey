/** 冰火对决 — bipolar polar-night stage with a diagonal temperature seam and a dual spectrum. */

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties } from 'react';
import { Icon } from '../../components/Icon';
import { ResponsivePhoto } from '../../components/ResponsivePhoto';
import { Seal } from '../../components/Seal';
import { ACCENTS } from '../../data/taxonomy';
import { joinClassNames, signedTemp } from '../../lib/format';
import type { Destination, MediaEntry } from '../../types/domain';
import {
  SPLIT_LIMITS,
  getCompareRows,
  getDuelPhoto,
  normalizeDuelPair,
  selectDuelSide,
  swapDuelPair,
  type DuelCompareRow,
  type DuelSide,
} from './duelModel';
import styles from './DuelSection.module.css';

export interface DuelSectionProps {
  destinations: Destination[];
  media: Record<string, MediaEntry>;
  pair: [string, string];
  onPairChange: (pair: [string, string]) => void;
  onOpenDestination: (id: string) => void;
}

type CssVars = CSSProperties & Record<`--${string}`, string | number>;

interface ZoneHeadingProps {
  index: string;
  title: string;
  latin: string;
}

/** Centred divider that separates reference readings from editorial scores. */
function ZoneHeading({ index, title, latin }: ZoneHeadingProps) {
  return (
    <div className={styles.zoneHeading}>
      <span className={styles.zoneRule} aria-hidden="true" />
      <h3 className={styles.zoneTitle}>
        <span className={styles.zoneIndex}>{index}</span>
        <span>{title}</span>
        <span className={styles.zoneLatin}>{latin}</span>
      </h3>
      <span className={styles.zoneRule} aria-hidden="true" />
    </div>
  );
}

interface SpectrumRowProps {
  row: DuelCompareRow;
  left: Destination;
  right: Destination;
}

/** One metric row: left reading / growing bars from the centre / right reading. */
function SpectrumRow({ row, left, right }: SpectrumRowProps) {
  const editorial = row.zone === 'editorial';
  return (
    <div
      className={joinClassNames(styles.row, editorial && styles.rowEditorial)}
      role="group"
      aria-labelledby={`duel-row-${row.id}`}
      data-row={row.id}
      data-zone={row.zone}
      data-testid={`duel-row-${row.id}`}
    >
      <div className={joinClassNames(styles.side, styles.sideLeft)} data-accent={left.accent} data-side="left">
        <div className={styles.valueWrap}>
          <span className="sr-only">左侧 {left.name}：</span>
          <span
            key={`${left.id}-${row.id}-value`}
            className={joinClassNames(styles.value, editorial && styles.valueScore)}
            data-testid={`duel-${row.id}-left`}
          >
            {row.left.text}
          </span>
          {row.left.qualifier ? (
            <span key={`${left.id}-${row.id}-qualifier`} className={styles.qualifier}>
              {row.left.qualifier}
            </span>
          ) : null}
        </div>
        <div className={styles.track} aria-hidden="true">
          <span
            className={joinClassNames(styles.bar, styles.barLeft, editorial && styles.barScore)}
            style={{ '--strength': row.left.strength } as CssVars}
          />
        </div>
      </div>

      <div className={styles.center}>
        <span id={`duel-row-${row.id}`} className={styles.rowLabel}>
          {row.label}
        </span>
      </div>

      <div className={joinClassNames(styles.side, styles.sideRight)} data-accent={right.accent} data-side="right">
        <div className={styles.track} aria-hidden="true">
          <span
            className={joinClassNames(styles.bar, styles.barRight, editorial && styles.barScore)}
            style={{ '--strength': row.right.strength } as CssVars}
          />
        </div>
        <div className={styles.valueWrap}>
          <span className="sr-only">右侧 {right.name}：</span>
          <span
            key={`${right.id}-${row.id}-value`}
            className={joinClassNames(styles.value, editorial && styles.valueScore)}
            data-testid={`duel-${row.id}-right`}
          >
            {row.right.text}
          </span>
          {row.right.qualifier ? (
            <span key={`${right.id}-${row.id}-qualifier`} className={styles.qualifier}>
              {row.right.qualifier}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/**
 * Bipolar ice-vs-fire stage. Pair ownership stays with the caller; every change
 * is emitted through onPairChange after swapping same-side choices defensively.
 */
export function DuelSection({ destinations, media, pair, onPairChange, onOpenDestination }: DuelSectionProps) {
  const [split, setSplit] = useState<number>(SPLIT_LIMITS.initial);
  const sectionRef = useRef<HTMLElement>(null);
  const [stageNearViewport, setStageNearViewport] = useState<boolean>(() => typeof IntersectionObserver === 'undefined');

  const resolvedPair = normalizeDuelPair(pair, destinations);
  const left = destinations.find((destination) => destination.id === resolvedPair[0]);
  const right = destinations.find((destination) => destination.id === resolvedPair[1]);
  const rows = useMemo(() => (left && right ? getCompareRows(left, right) : []), [left, right]);

  // Native lazy loading alone may still prefetch photos far below the fold.
  // Mount them only once the duel approaches the viewport, then keep them for swaps.
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || stageNearViewport) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setStageNearViewport(true);
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, [left?.id, right?.id, stageNearViewport]);

  if (!left || !right) return null;

  const leftPhoto = getDuelPhoto(media, left.id, 'left');
  const rightPhoto = getDuelPhoto(media, right.id, 'right');
  const referenceRows = rows.filter((row) => row.zone === 'reference');
  const editorialRows = rows.filter((row) => row.zone === 'editorial');

  const handleSelect = (side: DuelSide) => (event: ChangeEvent<HTMLSelectElement>) => {
    onPairChange(selectDuelSide(resolvedPair, side, event.currentTarget.value));
  };

  const renderControl = (side: DuelSide, destination: Destination) => {
    const isLeft = side === 'left';
    const selectLabel = isLeft ? '更换左侧冬境' : '更换右侧冬境';
    return (
      <div
        className={joinClassNames(styles.control, isLeft ? styles.controlLeft : styles.controlRight)}
        data-accent={destination.accent}
        data-duel-control={side}
      >
        <div className={styles.controlTag} aria-hidden="true">
          <span className={styles.controlDot} />
          <span>{isLeft ? '左境' : '右境'}</span>
          <span className={styles.controlLatin}>{isLeft ? 'POLAR A' : 'POLAR B'}</span>
        </div>
        <div className={styles.controlRow}>
          <div className={styles.selectShell}>
            <select
              aria-label={selectLabel}
              className={styles.select}
              value={destination.id}
              onChange={handleSelect(side)}
              data-testid={`duel-select-${side}`}
            >
              {destinations.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
            <Icon name="arrow-down" size={16} className={styles.selectChevron} />
          </div>
          <button
            type="button"
            className={styles.enterButton}
            aria-label={`进入冬境：${destination.name}`}
            onClick={() => onOpenDestination(destination.id)}
          >
            <span>进入冬境</span>
            <Icon name="arrow-right" size={16} className={styles.enterIcon} />
          </button>
        </div>
      </div>
    );
  };

  const stageStyle = { '--split': split } as CssVars;
  const seamCoreStyle = {
    '--seam-from': ACCENTS[left.accent].color,
    '--seam-to': ACCENTS[right.accent].color,
  } as CssVars;

  return (
    <section ref={sectionRef} id="duel" className={styles.section} aria-labelledby="duel-title" data-testid="duel-section">
      <header className={styles.header}>
        <div className={styles.heading}>
          <p className={styles.eyebrow}>
            <span className={styles.eyebrowRule} aria-hidden="true" />
            ISOTHERM · 冰与火的对读
          </p>
          <h2 id="duel-title" className={styles.title}>
            冰火对决
          </h2>
          <p className={styles.subtitle}>两种冬天，只隔一条温度缝</p>
        </div>
        <div className={styles.headerMark} aria-hidden="true">
          <span className={styles.markCold}>ICE</span>
          <span className={styles.markAxis}>
            <span />
          </span>
          <span className={styles.markWarm}>FIRE</span>
          <span className={styles.markCaption}>极夜双幕 · 左右对照</span>
        </div>
      </header>

      <div className={styles.deck}>
        <div className={styles.controls}>
          {renderControl('left', left)}
          <button
            type="button"
            className={styles.swapButton}
            aria-label="交换对决双方"
            onClick={() => onPairChange(swapDuelPair(resolvedPair))}
            data-testid="duel-swap"
          >
            <Icon name="swap" size={20} className={styles.swapIcon} />
          </button>
          {renderControl('right', right)}
        </div>
      </div>

      <div
        className={styles.stage}
        style={stageStyle}
        data-testid="duel-stage"
        data-split={split}
        data-left={left.id}
        data-right={right.id}
      >
        <div
          className={joinClassNames(styles.layer, styles.layerRight)}
          data-accent={right.accent}
          data-duel-side="right"
          data-destination-id={right.id}
          data-testid="duel-layer-right"
        >
          <div key={rightPhoto?.key ?? `${right.id}-missing`} className={styles.photoSwap}>
            {stageNearViewport ? (
              <ResponsivePhoto
                image={rightPhoto}
                alt={rightPhoto?.alt ?? `${right.name}冬境影像`}
                sizes="100vw"
                className={styles.photoFill}
                imgClassName={styles.photoImg}
                loading="lazy"
                fetchPriority="low"
              />
            ) : null}
          </div>
          <span key={`${right.id}-${rightPhoto?.key ?? 'none'}-scrim`} className={styles.scrim} aria-hidden="true" />
        </div>

        <div
          className={joinClassNames(styles.layer, styles.layerLeft)}
          data-accent={left.accent}
          data-duel-side="left"
          data-destination-id={left.id}
          data-testid="duel-layer-left"
        >
          <div key={leftPhoto?.key ?? `${left.id}-missing`} className={styles.photoSwap}>
            {stageNearViewport ? (
              <ResponsivePhoto
                image={leftPhoto}
                alt={leftPhoto?.alt ?? `${left.name}冬境影像`}
                sizes="100vw"
                className={styles.photoFill}
                imgClassName={styles.photoImg}
                loading="lazy"
                fetchPriority="low"
              />
            ) : null}
          </div>
          <span key={`${left.id}-${leftPhoto?.key ?? 'none'}-scrim`} className={styles.scrim} aria-hidden="true" />
        </div>

        <div className={styles.labelFieldLeft} aria-hidden="true">
          <div className={joinClassNames(styles.tempStamp, styles.tempStampLeft)} data-accent={left.accent} data-testid="duel-temp-left">
            <div key={`${left.id}-${left.accent}`} className={styles.tempContent}>
              <span className={styles.tempKicker}>
                <Icon name="thermo" size={14} />
                左境 · 清晨低温
              </span>
              <span className={styles.tempBig}>{signedTemp(left.winter.low)}</span>
              <span className={styles.placeRow}>
                <Seal char={left.seal} size="sm" tone="accent" plain className={styles.placeSeal} />
                <span className={styles.placeText}>
                  <span className={styles.placeName}>{left.name}</span>
                  <span className={styles.placeRegion}>{left.region}</span>
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className={styles.labelFieldRight} aria-hidden="true">
          <div className={joinClassNames(styles.tempStamp, styles.tempStampRight)} data-accent={right.accent} data-testid="duel-temp-right">
            <div key={`${right.id}-${right.accent}`} className={styles.tempContent}>
              <span className={styles.tempKicker}>
                <Icon name="thermo" size={14} />
                右境 · 午后高温
              </span>
              <span className={styles.tempBig}>{signedTemp(right.winter.high)}</span>
              <span className={styles.placeRow}>
                <Seal char={right.seal} size="sm" tone="accent" plain className={styles.placeSeal} />
                <span className={styles.placeText}>
                  <span className={styles.placeName}>{right.name}</span>
                  <span className={styles.placeRegion}>{right.region}</span>
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className={styles.seam} aria-hidden="true">
          <span key={`halo-left-${left.id}`} className={joinClassNames(styles.halo, styles.haloLeft)} data-accent={left.accent}>
            <span className={styles.beamWide} />
          </span>
          <span key={`halo-right-${right.id}`} className={joinClassNames(styles.halo, styles.haloRight)} data-accent={right.accent}>
            <span className={styles.beamWide} />
          </span>
          <span className={styles.seamCore} style={seamCoreStyle} />
        </div>

        <div className={styles.handle} data-testid="duel-handle" aria-hidden="true">
          <span className={styles.handleChevronLeft} />
          <Icon name="grip" size={20} />
          <span className={styles.handleChevronRight} />
        </div>
        <span className={styles.handleHint} aria-hidden="true">
          拖动温度缝
        </span>

        <input
          type="range"
          className={styles.range}
          aria-label="拖动冰火温度缝"
          min={SPLIT_LIMITS.min}
          max={SPLIT_LIMITS.max}
          step={1}
          value={split}
          onChange={(event) => {
            const next = Number(event.currentTarget.value);
            if (Number.isFinite(next)) {
              setSplit(Math.min(SPLIT_LIMITS.max, Math.max(SPLIT_LIMITS.min, next)));
            }
          }}
          data-testid="duel-range"
        />
      </div>

      <div className={styles.spectrumWrap}>
        <div className={styles.spectrum} data-testid="duel-spectrum">
          <span key={`glow-left-${left.id}`} className={joinClassNames(styles.spectrumGlow, styles.spectrumGlowLeft)} data-accent={left.accent} aria-hidden="true" />
          <span key={`glow-right-${right.id}`} className={joinClassNames(styles.spectrumGlow, styles.spectrumGlowRight)} data-accent={right.accent} aria-hidden="true" />
          <div className={styles.spectrumHead}>
            <div key={`badge-left-${left.id}`} className={joinClassNames(styles.sideBadge, styles.sideBadgeLeft)} data-accent={left.accent} data-testid="duel-badge-left">
              <span className={styles.sideBadgeDot} aria-hidden="true" />
              <span className={styles.sideBadgeName}>{left.name}</span>
              <span className={styles.sideBadgeCaption}>左境读数</span>
            </div>
            <div className={styles.spectrumTitle}>
              <span className={styles.spectrumKicker}>BIPOLAR SPECTRUM</span>
              <h3 className={styles.spectrumName}>双极光谱</h3>
            </div>
            <div key={`badge-right-${right.id}`} className={joinClassNames(styles.sideBadge, styles.sideBadgeRight)} data-accent={right.accent} data-testid="duel-badge-right">
              <span className={styles.sideBadgeDot} aria-hidden="true" />
              <span className={styles.sideBadgeName}>{right.name}</span>
              <span className={styles.sideBadgeCaption}>右境读数</span>
            </div>
          </div>

          <div className={styles.board}>
            <ZoneHeading index="01" title="参考读数" latin="REFERENCE" />
            <div className={styles.rows}>
              {referenceRows.map((row) => (
                <SpectrumRow key={row.id} row={row} left={left} right={right} />
              ))}
            </div>
            <ZoneHeading index="02" title="编辑倾向" latin="EDITORIAL · 1–5" />
            <div className={styles.rows}>
              {editorialRows.map((row) => (
                <SpectrumRow key={row.id} row={row} left={left} right={right} />
              ))}
            </div>
          </div>

          <p className={styles.note}>温区与预算为参考 · 倾向为编辑分值</p>
        </div>
      </div>
    </section>
  );
}

export default DuelSection;
