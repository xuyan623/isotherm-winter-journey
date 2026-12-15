import { useEffect, useRef, useSyncExternalStore } from 'react';
import { ACCENTS } from '../../data/taxonomy';
import { joinClassNames } from '../../lib/format';
import type { AccentId, AtmosphereId, MomentKey } from '../../types/domain';
import { buildAtmosphereProfile, MAX_CANVAS_DPR, withAlpha, type AtmosphereProfile } from './atmosphere';
import styles from './AmbientCanvas.module.css';

export interface AmbientCanvasProps {
  atmosphere: AtmosphereId;
  accent: AccentId;
  moment: MomentKey;
  className?: string;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const TAU = Math.PI * 2;

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function getReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(REDUCED_MOTION_QUERY).matches
    : false;
}

function getReducedMotionOnServer(): boolean {
  return false;
}

type DrawContext = CanvasRenderingContext2D;
type SoftSprites = Map<string, HTMLCanvasElement>;

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function wrap(value: number, min: number, max: number): number {
  const span = max - min;
  if (span <= 0) return min;
  return ((((value - min) % span) + span) % span) + min;
}

/** Soft radial sprite cached per colour; avoids rebuilding gradients on every frame. */
function getSoftSprite(sprites: SoftSprites, color: string): HTMLCanvasElement | null {
  const cached = sprites.get(color);
  if (cached) return cached;
  const sprite = document.createElement('canvas');
  sprite.width = 128;
  sprite.height = 128;
  const spriteContext = sprite.getContext('2d');
  if (!spriteContext) return null;
  const gradient = spriteContext.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, withAlpha(color, 1));
  gradient.addColorStop(0.32, withAlpha(color, 0.62));
  gradient.addColorStop(0.68, withAlpha(color, 0.18));
  gradient.addColorStop(1, withAlpha(color, 0));
  spriteContext.fillStyle = gradient;
  spriteContext.fillRect(0, 0, 128, 128);
  sprites.set(color, sprite);
  return sprite;
}

function drawSoft(
  ctx: DrawContext,
  sprite: HTMLCanvasElement,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha: number,
): void {
  if (alpha <= 0.003 || rx <= 0 || ry <= 0) return;
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.drawImage(sprite, x - rx, y - ry, rx * 2, ry * 2);
}

/* ---------------------------------------------------------------- snow */

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  vy: number;
  vx: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alpha: number;
  streak: boolean;
  color: string;
}

function seedSnow(profile: AtmosphereProfile, width: number, height: number): Snowflake[] {
  return Array.from({ length: profile.count }, () => {
    const depth = Math.random();
    const radius = (0.75 + depth * 2.05) * profile.scale;
    const vy = (16 + depth * 46) * profile.speed;
    const slant = 0.42 + Math.random() * 0.22;
    return {
      x: rand(-0.04 * width, 1.04 * width),
      y: rand(-height * 0.06, height),
      radius,
      vy,
      vx: vy * slant,
      swayAmp: rand(4, 16) * (0.5 + depth) * profile.sway,
      swayFreq: rand(0.5, 1.35),
      phase: rand(0, TAU),
      alpha: (0.3 + depth * 0.58) * profile.opacity,
      streak: depth > 0.7,
      color: pick(profile.colors),
    };
  });
}

function drawSnow(ctx: DrawContext, flakes: Snowflake[], width: number, height: number, dt: number, time: number): void {
  ctx.lineCap = 'round';
  for (const flake of flakes) {
    flake.y += flake.vy * dt;
    flake.x += flake.vx * dt;
    if (flake.y > height + 14) {
      flake.y = rand(-22, -10);
      flake.x = rand(-0.05 * width, 0.9 * width);
    }
    if (flake.x > width + 20) flake.x = width + 20 - (width + 40);
    if (flake.x < -20) flake.x = width + 20;
    const x = flake.x + Math.sin(time * flake.swayFreq + flake.phase) * flake.swayAmp;
    const alpha = clamp(flake.alpha, 0, 1);
    if (flake.streak) {
      ctx.strokeStyle = withAlpha(flake.color, alpha * 0.92);
      ctx.lineWidth = flake.radius * 0.95;
      ctx.beginPath();
      ctx.moveTo(x, flake.y);
      ctx.lineTo(x - flake.vx * 0.04, flake.y - flake.vy * 0.04);
      ctx.stroke();
    } else {
      ctx.fillStyle = withAlpha(flake.color, alpha);
      ctx.beginPath();
      ctx.arc(x, flake.y, flake.radius, 0, TAU);
      ctx.fill();
    }
  }
}

/* --------------------------------------------------------------- steam */

interface SteamPuff {
  x: number;
  y: number;
  radius: number;
  vy: number;
  drift: number;
  wobble: number;
  phase: number;
  age: number;
  lifespan: number;
  peak: number;
  color: string;
}

function seedSteam(profile: AtmosphereProfile, width: number, height: number): SteamPuff[] {
  const unit = clamp(Math.min(width, height) / 780, 0.6, 1.15);
  return Array.from({ length: profile.count }, () => {
    const radius = rand(34, 88) * profile.scale * unit;
    const speed = rand(11, 24) * profile.speed;
    const lifespan = (height * 0.86 + radius * 2.2) / speed;
    const age = rand(0, lifespan);
    return {
      x: rand(-0.05 * width, 1.05 * width),
      y: height + radius * 0.3 - speed * age,
      radius,
      vy: -speed,
      drift: rand(-5, 5) * profile.sway,
      wobble: rand(4, 14) * profile.sway,
      phase: rand(0, TAU),
      age,
      lifespan,
      peak: rand(0.085, 0.17) * profile.opacity,
      color: pick(profile.colors),
    };
  });
}

function drawSteam(ctx: DrawContext, puffs: SteamPuff[], sprites: SoftSprites, width: number, height: number, dt: number, time: number): void {
  for (const puff of puffs) {
    puff.age += dt;
    if (puff.age >= puff.lifespan) {
      puff.age %= puff.lifespan;
      puff.y = height + puff.radius * 0.3;
      puff.x = rand(-0.05 * width, 1.05 * width);
      puff.phase = rand(0, TAU);
    }
    puff.y += puff.vy * dt;
    puff.x += (puff.drift + Math.sin(time * 0.32 + puff.phase) * puff.wobble) * dt;
    if (puff.x < -puff.radius * 2.2) puff.x = width + puff.radius * 2;
    if (puff.x > width + puff.radius * 2.2) puff.x = -puff.radius * 2;
    const life = clamp(puff.age / puff.lifespan, 0, 1);
    const fade = Math.sin(Math.PI * life);
    const grow = 0.72 + 0.55 * life;
    const radius = puff.radius * grow;
    const sprite = getSoftSprite(sprites, puff.color);
    if (sprite) drawSoft(ctx, sprite, puff.x, puff.y, radius * 1.24, radius, fade * puff.peak);
  }
}

/* ----------------------------------------------------------------- sun */

interface SunMote {
  x: number;
  y: number;
  radius: number;
  vx: number;
  vy: number;
  phase: number;
  twinkle: number;
  wander: number;
  wanderX: number;
  wanderY: number;
  alpha: number;
  bokeh: boolean;
  color: string;
}

function seedSun(profile: AtmosphereProfile, width: number, height: number): SunMote[] {
  const unit = clamp(Math.min(width, height) / 780, 0.6, 1.1);
  return Array.from({ length: profile.count }, (_, index) => {
    const bokeh = index % 4 === 0;
    if (bokeh) {
      return {
        x: rand(0, width),
        y: rand(0, height),
        radius: rand(9, 27) * profile.scale * unit,
        vx: rand(2, 7) * profile.speed,
        vy: rand(-3, 2) * profile.speed,
        phase: rand(0, TAU),
        twinkle: rand(0.25, 0.6),
        wander: rand(0.12, 0.3),
        wanderX: rand(6, 18) * profile.sway,
        wanderY: rand(4, 12) * profile.sway,
        alpha: rand(0.06, 0.115) * profile.opacity,
        bokeh,
        color: pick(profile.colors),
      };
    }
    return {
      x: rand(0, width),
      y: rand(0, height),
      radius: rand(0.9, 2.35) * profile.scale * unit,
      vx: rand(4, 13) * profile.speed,
      vy: rand(-4.5, 4.5) * profile.speed,
      phase: rand(0, TAU),
      twinkle: rand(0.7, 2.1),
      wander: rand(0.25, 0.65),
      wanderX: rand(8, 24) * profile.sway,
      wanderY: rand(6, 18) * profile.sway,
      alpha: rand(0.34, 0.82) * profile.opacity,
      bokeh,
      color: pick(profile.colors),
    };
  });
}

function drawSun(ctx: DrawContext, motes: SunMote[], sprites: SoftSprites, profile: AtmosphereProfile, width: number, height: number, dt: number, time: number): void {
  for (const mote of motes) {
    mote.x = wrap(mote.x + mote.vx * dt, -36, width + 36);
    mote.y = wrap(mote.y + mote.vy * dt, -36, height + 36);
    const x = mote.x + Math.sin(time * mote.wander + mote.phase) * mote.wanderX;
    const y = mote.y + Math.cos(time * mote.wander * 0.83 + mote.phase) * mote.wanderY;
    const pulse = 0.5 + 0.5 * Math.sin(time * mote.twinkle + mote.phase);
    const sprite = getSoftSprite(sprites, mote.color);
    if (mote.bokeh) {
      if (sprite) drawSoft(ctx, sprite, x, y, mote.radius * (0.92 + pulse * 0.1), mote.radius * (0.92 + pulse * 0.1), mote.alpha * (0.62 + 0.38 * pulse));
      continue;
    }
    if (sprite) drawSoft(ctx, sprite, x, y, mote.radius * 3.8, mote.radius * 3.8, mote.alpha * (0.4 + 0.6 * pulse) * 0.65);
    ctx.globalAlpha = 1;
    ctx.fillStyle = withAlpha(mote.color, clamp(mote.alpha * (0.42 + 0.58 * pulse), 0, 1));
    ctx.beginPath();
    ctx.arc(x, y, mote.radius, 0, TAU);
    ctx.fill();
  }
  // A few wide, barely-there diagonal beams keep the dust in warm light.
  ctx.globalAlpha = 1;
  for (let beam = 0; beam < 2; beam += 1) {
    const color = profile.colors[beam % profile.colors.length];
    const shift = Math.sin(time * 0.07 + beam * 1.9) * width * 0.035;
    const topX = width * (0.18 + beam * 0.42) + shift;
    const gradient = ctx.createLinearGradient(topX, 0, topX + width * 0.26, height);
    gradient.addColorStop(0, withAlpha(color, 0.065 * profile.opacity));
    gradient.addColorStop(0.55, withAlpha(color, 0.018 * profile.opacity));
    gradient.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(topX - width * 0.045, 0);
    ctx.lineTo(topX + width * 0.075, 0);
    ctx.lineTo(topX + width * 0.36, height);
    ctx.lineTo(topX + width * 0.19, height);
    ctx.closePath();
    ctx.fill();
  }
}

/* ----------------------------------------------------------------- sea */

interface SeaGlint {
  x: number;
  y: number;
  length: number;
  thickness: number;
  vx: number;
  phase: number;
  flicker: number;
  peak: number;
  color: string;
}

function seedSea(profile: AtmosphereProfile, width: number, height: number): SeaGlint[] {
  const lengthUnit = clamp(width / 1200, 0.58, 1.25);
  return Array.from({ length: profile.count }, () => {
    const depth = Math.random();
    return {
      x: rand(-0.08 * width, 1.06 * width),
      y: height * (0.2 + 0.76 * Math.pow(Math.random(), 0.72)),
      length: rand(16, 68) * (0.65 + depth * 0.6) * profile.scale * lengthUnit,
      thickness: rand(1, 2.35) * profile.scale,
      vx: rand(3.5, 13) * profile.speed * profile.sway * (Math.random() < 0.22 ? -1 : 1),
      phase: rand(0, TAU),
      flicker: rand(0.8, 2.6),
      peak: rand(0.24, 0.84) * profile.opacity,
      color: pick(profile.colors),
    };
  });
}

function drawSea(ctx: DrawContext, glints: SeaGlint[], profile: AtmosphereProfile, width: number, height: number, dt: number, time: number): void {
  ctx.lineCap = 'round';
  for (const glint of glints) {
    glint.x += glint.vx * dt;
    if (glint.x > width + 130) glint.x = -130;
    if (glint.x < -130) glint.x = width + 130;
    const shimmer = Math.pow(0.5 + 0.5 * Math.sin(time * glint.flicker + glint.phase), 1.7);
    const alpha = glint.peak * (0.12 + 0.88 * shimmer);
    const span = glint.length * (0.5 + 0.5 * shimmer);
    const y = glint.y + Math.sin(time * 0.65 + glint.phase * 0.7) * 2.4;
    ctx.strokeStyle = withAlpha(glint.color, clamp(alpha, 0, 1));
    ctx.lineWidth = glint.thickness;
    ctx.beginPath();
    ctx.moveTo(glint.x - span / 2, y);
    ctx.lineTo(glint.x + span / 2, y);
    ctx.stroke();
    if (shimmer > 0.52) {
      ctx.strokeStyle = withAlpha('#FFFFFF', clamp(alpha * 0.5, 0, 1));
      ctx.lineWidth = Math.max(0.6, glint.thickness * 0.42);
      ctx.beginPath();
      ctx.moveTo(glint.x - span * 0.22, y);
      ctx.lineTo(glint.x + span * 0.22, y);
      ctx.stroke();
    }
  }
  // Four slow horizontal swells under the glints.
  const waveCount = 4;
  for (let index = 0; index < waveCount; index += 1) {
    const baseY = height * (0.48 + index * 0.115) + Math.sin(time * 0.18 + index * 1.4 + width * 0.002) * height * 0.014;
    const amplitude = height * (0.008 + index * 0.003);
    const wavelength = Math.max(120, width / (2.6 + index * 0.5));
    const phase = time * (0.25 + index * 0.06) + index * 1.7;
    const color = profile.colors[index % profile.colors.length];
    ctx.strokeStyle = withAlpha(color, clamp((0.075 + index * 0.013) * profile.opacity, 0, 1));
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -24; x <= width + 24; x += 24) {
      const y = baseY + Math.sin((x / wavelength) * TAU + phase) * amplitude;
      if (x === -24) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

/* --------------------------------------------------------------- ember */

interface Spark {
  x: number;
  y: number;
  radius: number;
  vx: number;
  vy: number;
  age: number;
  lifespan: number;
  phase: number;
  wobble: number;
  wobbleFreq: number;
  flickerFreq: number;
  peak: number;
  streak: boolean;
  color: string;
}

function spawnSpark(profile: AtmosphereProfile, width: number, height: number, midAir: boolean): Spark {
  const depth = Math.random();
  const vy = -rand(18, 58) * profile.speed * (0.62 + depth * 0.7);
  const lifespan = rand(4.4, 9.2) / profile.speed;
  const startY = height + rand(0, height * 0.05);
  const maxAgeByHeight = (startY + 18) / -vy;
  const age = midAir ? Math.random() * Math.min(lifespan * 0.9, maxAgeByHeight) : 0;
  return {
    x: rand(-0.02 * width, width),
    y: startY + vy * age,
    radius: rand(0.75, 2.1) * profile.scale * (0.7 + depth * 0.65),
    vx: rand(-9, 9) * profile.sway,
    vy,
    age,
    lifespan,
    phase: rand(0, TAU),
    wobble: rand(3, 12) * profile.sway,
    wobbleFreq: rand(0.8, 2.2),
    flickerFreq: rand(5, 13),
    peak: rand(0.5, 0.95) * profile.opacity,
    streak: depth > 0.58,
    color: pick(profile.colors),
  };
}

function drawEmber(ctx: DrawContext, sparks: Spark[], sprites: SoftSprites, profile: AtmosphereProfile, width: number, height: number, dt: number, time: number): void {
  ctx.lineCap = 'round';
  for (let index = 0; index < sparks.length; index += 1) {
    let spark = sparks[index];
    spark.age += dt;
    spark.y += spark.vy * dt;
    spark.x += (spark.vx + Math.sin(time * spark.wobbleFreq + spark.phase) * spark.wobble) * dt;
    if (spark.age >= spark.lifespan || spark.y < -18) {
      spark = spawnSpark(profile, width, height, false);
      sparks[index] = spark;
    }
    const life = clamp(spark.age / spark.lifespan, 0, 1);
    const fade = Math.pow(Math.max(0, Math.sin(Math.PI * life)), 0.85);
    const flicker = 0.62 + 0.38 * Math.sin(time * spark.flickerFreq + spark.phase);
    const alpha = fade * flicker * spark.peak;
    if (alpha <= 0.004) continue;
    const sprite = getSoftSprite(sprites, spark.color);
    if (sprite) drawSoft(ctx, sprite, spark.x, spark.y, spark.radius * 5.4, spark.radius * 5.4, alpha * 0.6);
    ctx.globalAlpha = 1;
    ctx.fillStyle = withAlpha(spark.color, clamp(alpha, 0, 1));
    if (spark.streak) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = spark.radius * 1.22;
      ctx.beginPath();
      ctx.moveTo(spark.x, spark.y);
      ctx.lineTo(spark.x - spark.vx * 0.06, spark.y - spark.vy * 0.058);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(spark.x, spark.y, spark.radius, 0, TAU);
      ctx.fill();
    }
  }
}

/* ---------------------------------------------------------------- mist */

interface MistBand {
  x: number;
  y: number;
  rx: number;
  ry: number;
  vx: number;
  phase: number;
  bob: number;
  bobFreq: number;
  driftFreq: number;
  peak: number;
  color: string;
}

function seedMist(profile: AtmosphereProfile, width: number, height: number): MistBand[] {
  const widthUnit = clamp(width / 1280, 0.5, 1.3);
  return Array.from({ length: profile.count }, () => {
    const rx = rand(110, 300) * profile.scale * widthUnit;
    const ry = rx * rand(0.16, 0.3);
    return {
      x: rand(-rx, width + rx),
      y: rand(-0.05 * height, 1.05 * height),
      rx,
      ry,
      vx: rand(3, 10) * profile.speed * profile.sway * (Math.random() < 0.18 ? -1 : 1),
      phase: rand(0, TAU),
      bob: rand(2, 8),
      bobFreq: rand(0.08, 0.2),
      driftFreq: rand(0.12, 0.26),
      peak: rand(0.055, 0.115) * profile.opacity,
      color: pick(profile.colors),
    };
  });
}

function drawMist(ctx: DrawContext, bands: MistBand[], sprites: SoftSprites, width: number, dt: number, time: number): void {
  for (const band of bands) {
    band.x += band.vx * dt;
    if (band.x - band.rx * 1.15 > width) band.x = -band.rx * 1.15;
    if (band.x + band.rx * 1.15 < 0) band.x = width + band.rx * 1.15;
    const y = band.y + Math.sin(time * band.bobFreq + band.phase) * band.bob;
    const alpha = band.peak * (0.78 + 0.22 * Math.sin(time * band.driftFreq + band.phase));
    const sprite = getSoftSprite(sprites, band.color);
    if (sprite) drawSoft(ctx, sprite, band.x, y, band.rx, band.ry, alpha);
  }
}

type FrameRenderer = (dt: number, time: number) => void;

function createRenderer(
  kind: AtmosphereId,
  profile: AtmosphereProfile,
  width: number,
  height: number,
  ctx: DrawContext,
  sprites: SoftSprites,
): FrameRenderer {
  switch (kind) {
    case 'snow': {
      const flakes = seedSnow(profile, width, height);
      return (dt, time) => drawSnow(ctx, flakes, width, height, dt, time);
    }
    case 'steam': {
      const puffs = seedSteam(profile, width, height);
      return (dt, time) => drawSteam(ctx, puffs, sprites, width, height, dt, time);
    }
    case 'sun': {
      const motes = seedSun(profile, width, height);
      return (dt, time) => drawSun(ctx, motes, sprites, profile, width, height, dt, time);
    }
    case 'sea': {
      const glints = seedSea(profile, width, height);
      return (dt, time) => drawSea(ctx, glints, profile, width, height, dt, time);
    }
    case 'ember': {
      const sparks = Array.from({ length: profile.count }, () => spawnSpark(profile, width, height, true));
      return (dt, time) => drawEmber(ctx, sparks, sprites, profile, width, height, dt, time);
    }
    case 'mist':
    default: {
      const bands = seedMist(profile, width, height);
      return (dt, time) => drawMist(ctx, bands, sprites, width, dt, time);
    }
  }
}

/**
 * Native Canvas 2D atmosphere layer. Particle motion only runs while the canvas
 * is intersecting the viewport and the page is visible; reduced-motion users get
 * no animation frames at all.
 */
export function AmbientCanvas({ atmosphere, accent, moment, className }: AmbientCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, getReducedMotionOnServer);
  const accentColor = ACCENTS[accent]?.color ?? '#B8F1EC';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    if (reducedMotion) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
      return undefined;
    }

    const profile = buildAtmosphereProfile(atmosphere, moment, accentColor);
    const sprites: SoftSprites = new Map();
    let width = 0;
    let height = 0;
    let dpr = 0;
    let renderer: FrameRenderer | null = null;
    let frameId = 0;
    let running = false;
    let lastTime = 0;
    let elapsed = 0;
    let inView = true;
    let pageVisible = !document.hidden;

    const paint = (dt: number): void => {
      if (!renderer || width <= 1 || height <= 1) return;
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.globalAlpha = 1;
      renderer(dt, elapsed);
      ctx.restore();
      ctx.globalAlpha = 1;
    };

    const resize = (): void => {
      const rect = canvas.getBoundingClientRect();
      const nextWidth = Math.max(1, Math.round(rect.width));
      const nextHeight = Math.max(1, Math.round(rect.height));
      const nextDpr = clamp(window.devicePixelRatio || 1, 1, MAX_CANVAS_DPR);
      if (nextWidth === width && nextHeight === height && nextDpr === dpr) return;
      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer = createRenderer(atmosphere, profile, width, height, ctx, sprites);
    };

    const frame = (now: number): void => {
      if (!running) return;
      const dt = lastTime === 0 ? 0 : Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;
      paint(dt);
      frameId = window.requestAnimationFrame(frame);
    };

    const start = (): void => {
      if (running || !inView || !pageVisible) return;
      running = true;
      lastTime = 0;
      frameId = window.requestAnimationFrame(frame);
    };

    const stop = (): void => {
      if (!running) return;
      running = false;
      window.cancelAnimationFrame(frameId);
      frameId = 0;
    };

    const sync = (): void => {
      if (inView && pageVisible) start();
      else stop();
    };

    resize();
    paint(0);

    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { resize(); if (!running) paint(0); });
    resizeObserver?.observe(canvas);

    const intersectionObserver =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((entries) => {
            const entry = entries[entries.length - 1];
            if (!entry) return;
            inView = entry.isIntersecting;
            sync();
          });
    intersectionObserver?.observe(canvas);

    const handleVisibility = (): void => {
      pageVisible = !document.hidden;
      sync();
    };
    const handleWindowResize = (): void => {
      resize();
      if (!running) paint(0);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('resize', handleWindowResize);
    sync();

    return () => {
      running = false;
      window.cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('resize', handleWindowResize);
      sprites.clear();
    };
  }, [atmosphere, moment, accentColor, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      className={joinClassNames(styles.canvas, className)}
      aria-hidden="true"
      data-testid="destination-ambient"
      data-atmosphere={atmosphere}
      data-moment={moment}
    />
  );
}

