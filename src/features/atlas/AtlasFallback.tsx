/**
 * ISOTHERM atlas — static CSS/SVG thermal plate used when WebGL2 is missing or
 * the context is lost. It reuses the exact projected outline path and isotherm
 * axis so coordinates, colour story and composition remain aligned with GL.
 * Purely decorative: all controls (beacons, compass, random dial) stay in DOM.
 */
import { useId, useMemo } from 'react';
import type { AtlasLayout } from './atlasMap';
import styles from './AtlasExperience.module.css';

export interface AtlasFallbackProps {
  layout: AtlasLayout;
}

/** Sample the shader's rest-time isotherm axis into a smooth SVG polyline. */
function isothermPath(layout: AtlasLayout): string {
  const { width, height } = layout;
  const points: string[] = [];
  const samples = Math.max(48, Math.round(width / 18));
  for (let i = 0; i <= samples; i += 1) {
    const nx = -0.03 + (i / samples) * 1.06;
    const axis = 0.489 - 0.05 * (nx - 0.5) + 0.05 * Math.sin(nx * 5.1 + 0.55) + 0.017 * Math.sin(nx * 12.3 + 1.15);
    points.push(`${(nx * width).toFixed(1)} ${(axis * height).toFixed(1)}`);
  }
  return `M ${points.join(' L ')}`;
}

export function AtlasFallback({ layout }: AtlasFallbackProps) {
  const reactId = useId();
  const uid = `atlas-${reactId.replace(/[^a-zA-Z0-9_-]/g, '') || 'plate'}`;
  const curve = useMemo(() => isothermPath(layout), [layout]);
  const { width: w, height: h, mapBounds: mb } = layout;
  const mw = mb.x1 - mb.x0;
  const mh = mb.y1 - mb.y0;
  const coldCx = mb.x0 + mw * 0.47;
  const coldCy = mb.y0 + mh * 0.24;
  const warmCx = mb.x0 + mw * 0.8;
  const warmCy = mb.y0 + mh * 0.69;
  const southCx = mb.x0 + mw * 0.67;
  const southCy = mb.y0 + mh * 0.9;

  return (
    <svg
      className={styles.fallback}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      data-testid="atlas-fallback"
      data-fallback-renderer="svg"
    >
      <defs>
        <linearGradient id={`${uid}-land`} x1="0" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="var(--ink-soft)" />
          <stop offset="0.34" stopColor="var(--ink-raised)" />
          <stop offset="0.56" stopColor="var(--ink)" />
          <stop offset="0.8" stopColor="var(--ink-raised)" />
          <stop offset="1" stopColor="var(--ink-soft)" />
        </linearGradient>
        <radialGradient id={`${uid}-cold`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="var(--frost)" stopOpacity="0.86" />
          <stop offset="0.42" stopColor="var(--frost)" stopOpacity="0.42" />
          <stop offset="1" stopColor="var(--frost)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-warm`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="var(--gold)" stopOpacity="0.94" />
          <stop offset="0.38" stopColor="var(--ember)" stopOpacity="0.72" />
          <stop offset="0.76" stopColor="var(--cinnabar)" stopOpacity="0.3" />
          <stop offset="1" stopColor="var(--cinnabar)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-south`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="var(--ember)" stopOpacity="0.62" />
          <stop offset="1" stopColor="var(--ember)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-mist`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="var(--ink-soft)" stopOpacity="0.9" />
          <stop offset="1" stopColor="var(--ink-soft)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-band`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={w} y2="0">
          <stop offset="0" stopColor="var(--frost)" />
          <stop offset="0.36" stopColor="var(--frost)" />
          <stop offset="0.52" stopColor="var(--paper)" />
          <stop offset="0.72" stopColor="var(--gold)" />
          <stop offset="1" stopColor="var(--ember)" />
        </linearGradient>
        <linearGradient id={`${uid}-rim`} gradientUnits="userSpaceOnUse" x1={mb.x0} y1={mb.y0} x2={mb.x1} y2={mb.y1}>
          <stop offset="0" stopColor="var(--frost)" stopOpacity="0.86" />
          <stop offset="0.48" stopColor="var(--paper)" stopOpacity="0.38" />
          <stop offset="1" stopColor="var(--gold)" stopOpacity="0.8" />
        </linearGradient>
        <clipPath id={`${uid}-clip`}>
          <path d={layout.mapPath} />
        </clipPath>
        <filter id={`${uid}-soft`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
        <filter id={`${uid}-tight`} x="-20%" y="-40%" width="140%" height="180%">
          <feGaussianBlur stdDeviation="4.5" />
        </filter>
        <filter id={`${uid}-grain`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="2" seed="17" stitchTiles="stitch" result="noise" />
          <feColorMatrix in="noise" type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncA type="linear" slope="0.08" />
          </feComponentTransfer>
        </filter>
      </defs>

      {/* Faint ambient temperature outside the silhouette. */}
      <ellipse cx={mb.x0 + mw * 0.56} cy={mb.y0 + mh * 0.3} rx={mw * 0.62} ry={mh * 0.62} fill={`url(#${uid}-mist)`} opacity="0.54" />
      <ellipse cx={mb.x0 + mw * 0.76} cy={mb.y0 + mh * 0.78} rx={mw * 0.46} ry={mh * 0.44} fill={`url(#${uid}-warm)`} opacity="0.1" />

      {/* Luminous land plate. */}
      <g clipPath={`url(#${uid}-clip)`}>
        <rect x="0" y="0" width={w} height={h} fill={`url(#${uid}-land)`} />
        <ellipse cx={coldCx} cy={coldCy} rx={mw * 0.36} ry={mh * 0.34} fill={`url(#${uid}-cold)`} />
        <ellipse cx={mb.x0 + mw * 0.26} cy={mb.y0 + mh * 0.5} rx={mw * 0.24} ry={mh * 0.25} fill={`url(#${uid}-cold)`} opacity="0.5" />
        <ellipse cx={warmCx} cy={warmCy} rx={mw * 0.36} ry={mh * 0.36} fill={`url(#${uid}-warm)`} />
        <ellipse cx={southCx} cy={southCy} rx={mw * 0.3} ry={mh * 0.25} fill={`url(#${uid}-south)`} />

        {/* Static engraving contours: nested thermal ridges around cold / warm cores. */}
        <g fill="none" stroke="var(--frost)" transform={`rotate(-16 ${coldCx} ${coldCy})`}>
          {Array.from({ length: 11 }, (_, index) => {
            const rx = mw * (0.055 + index * 0.032);
            const ry = mw * (0.038 + index * 0.022);
            return <ellipse key={index} cx={coldCx + index * mw * 0.009} cy={coldCy + index * mh * 0.006} rx={rx} ry={ry} strokeWidth={index % 4 === 0 ? 1.15 : 0.7} opacity={Math.max(0.1, 0.56 - index * 0.04)} />;
          })}
        </g>
        <g fill="none" stroke="var(--gold)" transform={`rotate(12 ${warmCx} ${warmCy})`}>
          {Array.from({ length: 11 }, (_, index) => {
            const rx = mw * (0.065 + index * 0.034);
            const ry = mw * (0.045 + index * 0.024);
            return <ellipse key={index} cx={warmCx - index * mw * 0.01} cy={warmCy - index * mh * 0.006} rx={rx} ry={ry} strokeWidth={index % 4 === 0 ? 1.1 : 0.65} opacity={Math.max(0.09, 0.56 - index * 0.038)} />;
          })}
        </g>
        <g fill="none" stroke="var(--ember)" transform={`rotate(-8 ${southCx} ${southCy})`} opacity="0.62">
          {Array.from({ length: 6 }, (_, index) => (
            <ellipse key={index} cx={southCx} cy={southCy} rx={mw * (0.045 + index * 0.042)} ry={mw * (0.026 + index * 0.026)} strokeWidth="0.7" opacity={0.7 - index * 0.09} />
          ))}
        </g>

        {/* Isotherm, clipped inside the land. */}
        <path d={curve} fill="none" stroke={`url(#${uid}-band)`} strokeWidth="22" opacity="0.34" filter={`url(#${uid}-soft)`} />
        <path d={curve} fill="none" stroke={`url(#${uid}-band)`} strokeWidth="6" opacity="0.66" filter={`url(#${uid}-tight)`} />
        <path d={curve} fill="none" stroke={`url(#${uid}-band)`} strokeWidth="2.2" opacity="0.98" />
        <path d={curve} fill="none" stroke="var(--paper)" strokeWidth="0.9" opacity="0.78" />
      </g>

      {/* Coastline rim + glow. */}
      <path d={layout.mapPath} fill="none" stroke="var(--gold)" strokeWidth="5" opacity="0.12" filter={`url(#${uid}-tight)`} />
      <path d={layout.mapPath} fill="none" stroke={`url(#${uid}-rim)`} strokeWidth="1.15" strokeLinejoin="round" />

      {/* The zero-degree ribbon also crosses the dark field outside the mask. */}
      <path d={curve} fill="none" stroke={`url(#${uid}-band)`} strokeWidth="18" opacity="0.16" filter={`url(#${uid}-soft)`} />
      <path d={curve} fill="none" stroke={`url(#${uid}-band)`} strokeWidth="4.2" opacity="0.5" filter={`url(#${uid}-tight)`} />
      <path d={curve} fill="none" stroke={`url(#${uid}-band)`} strokeWidth="1.7" opacity="0.94" />

      {/* A few stationary glints along the ribbon. */}
      {Array.from({ length: 22 }, (_, index) => {
        const nx = 0.07 + index * 0.041 + 0.012 * Math.sin(index * 2.7);
        const axis = 0.489 - 0.05 * (nx - 0.5) + 0.05 * Math.sin(nx * 5.1 + 0.55) + 0.017 * Math.sin(nx * 12.3 + 1.15);
        return <circle key={index} cx={nx * w} cy={axis * h + Math.sin(index * 1.9) * 4} r={index % 3 === 0 ? 1.6 : 1} fill={nx < 0.5 ? 'var(--frost)' : index % 2 ? 'var(--gold)' : 'var(--paper)'} opacity={index % 3 === 0 ? 0.9 : 0.55} />;
      })}

      <rect x="0" y="0" width={w} height={h} filter={`url(#${uid}-grain)`} opacity="0.55" />
    </svg>
  );
}
