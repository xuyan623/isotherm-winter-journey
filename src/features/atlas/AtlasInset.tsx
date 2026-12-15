/**
 * ISOTHERM atlas — south-sea corner chart (“南海诸岛” sketch inset).
 * Reef dots are geometric centres of the DataV island polygons; dashed strokes
 * are the long axes of its ten thin dash polygons. The same merged outline is
 * clipped for context. Decorative, labelled for sighted readers only.
 */
import { useMemo } from 'react';
import { buildAtlasInset, type AtlasRect } from './atlasMap';
import styles from './AtlasExperience.module.css';

export interface AtlasInsetProps {
  /** Position box computed with the same measured layout as the projection and label declutter. */
  box: AtlasRect;
}

export function AtlasInset({ box }: AtlasInsetProps) {
  const geometry = useMemo(() => buildAtlasInset(), []);
  return (
    <figure
      className={styles.inset}
      data-testid="atlas-inset"
      aria-hidden="true"
      style={{ left: `${box.x0}px`, top: `${box.y0}px`, width: `${box.x1 - box.x0}px`, height: `${box.y1 - box.y0}px` }}
    >
      <figcaption className={styles.insetCaption}>南海诸岛</figcaption>
      <svg className={styles.insetSvg} viewBox={`0 0 ${geometry.viewBoxWidth} ${geometry.viewBoxHeight}`} focusable="false">
        <path d={geometry.contextPath} className={styles.insetLand} />
        <g className={styles.insetDashes}>
          {geometry.dashes.map((dash, index) => (
            <line key={index} x1={dash.x1} y1={dash.y1} x2={dash.x2} y2={dash.y2} />
          ))}
        </g>
        <g className={styles.insetReefs}>
          {geometry.reefs.map((reef, index) => (
            <circle key={index} cx={reef.x} cy={reef.y} r={reef.r} opacity={reef.o} />
          ))}
        </g>
      </svg>
      <span className={styles.insetNote}>示意</span>
    </figure>
  );
}
