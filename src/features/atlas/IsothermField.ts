/**
 * ISOTHERM atlas — imperative OGL (WebGL2) renderer for the living isotherm.
 *
 * React owns data and accessibility; this class owns the single full-screen
 * draw call, rAF loop and all GPU resources. Nothing here calls setState.
 *  - Time, pointer, hover focus and random-search focus are smoothed in uniforms.
 *  - rAF is paused when off-screen, tab-hidden, or covered by a modal dialog.
 *  - prefers-reduced-motion renders one static frame; mood changes repaint once.
 *  - destroy() cancels frames, removes listeners and deletes GPU objects.
 */
import { Mesh, Program, Renderer, Texture, Triangle, type OGLRenderingContext } from 'ogl';
import vertexShader from '../../shaders/isotherm.vert.glsl?raw';
import fragmentShader from '../../shaders/isotherm.frag.glsl?raw';
import type { MoodId } from '../../types/domain';
import { blendMoodFields, resolveMoodField, TOKEN_RGB, type MoodField } from './atlasAtmosphere';

export interface IsothermFieldOptions {
  canvas: HTMLCanvasElement;
  /** Element that receives pointer movement (the atlas section). */
  interactionTarget: HTMLElement;
  width: number;
  height: number;
  dpr: number;
  mask: HTMLCanvasElement | null;
  mood?: MoodId | null;
  onContextLost?: () => void;
}

export interface IsothermPoint {
  x: number;
  y: number;
}

/** Probe on a throwaway canvas so OGL never silently falls back to WebGL1. */
export function probeWebGL2(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2', { alpha: false, depth: false, stencil: false, antialias: false });
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function vec3(rgb: readonly [number, number, number]): [number, number, number] {
  return [rgb[0], rgb[1], rgb[2]];
}

function blankMask(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  return canvas;
}

export class IsothermField {
  private readonly canvas: HTMLCanvasElement;
  private readonly target: HTMLElement;
  private readonly renderer: Renderer;
  private readonly gl: OGLRenderingContext;
  private readonly program: Program;
  private readonly geometry: Triangle;
  private readonly mesh: Mesh;
  private readonly texture: Texture;
  private readonly uniforms: Record<string, { value: unknown }>;
  private readonly notifyContextLost: (() => void) | undefined;

  private width: number;
  private height: number;
  private dpr: number;
  private destroyed = false;
  private running = false;
  private rafId: number | null = null;
  private lastFrame = 0;
  private inView = true;
  private reduced = false;
  private occluded = false;

  private time = 0;
  private moodField: MoodField;
  private targetMood: MoodField;
  private readonly pointer = { x: 0.5, y: 0.5 };
  private readonly pointerTarget = { x: 0.5, y: 0.5 };
  private pointerStrength = 0;
  private pointerStrengthTarget = 0;
  private readonly focus = { x: 0.5, y: 0.5, strength: 0 };
  private beaconFocus: IsothermPoint | null = null;
  private searchActive = false;
  private searchPoint: IsothermPoint | null = null;
  private search = 0;

  private intersectionObserver: IntersectionObserver | null = null;
  private motionQuery: MediaQueryList | null = null;

  constructor(options: IsothermFieldOptions) {
    if (typeof window === 'undefined') throw new Error('IsothermField is browser-only');
    this.canvas = options.canvas;
    this.target = options.interactionTarget;
    this.notifyContextLost = options.onContextLost;
    this.width = Math.max(1, Math.round(options.width));
    this.height = Math.max(1, Math.round(options.height));
    this.dpr = options.dpr;

    /* OGL may fall back to WebGL1; the shader is GLSL ES 3.00 and needs WebGL2. */
    this.renderer = new Renderer({
      canvas: this.canvas,
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      alpha: false,
      depth: false,
      stencil: false,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
      autoClear: true,
      webgl: 2,
    });
    if (!this.renderer.isWebgl2 || !this.renderer.gl) {
      throw new Error('WebGL2 renderer unavailable');
    }
    this.gl = this.renderer.gl;

    const initialMask = options.mask ?? blankMask();
    this.texture = new Texture(this.gl, {
      image: initialMask,
      generateMipmaps: false,
      flipY: false,
      format: this.gl.RGBA,
      internalFormat: this.gl.RGBA,
      type: this.gl.UNSIGNED_BYTE,
      minFilter: this.gl.LINEAR,
      magFilter: this.gl.LINEAR,
      wrapS: this.gl.CLAMP_TO_EDGE,
      wrapT: this.gl.CLAMP_TO_EDGE,
      premultiplyAlpha: false,
      unpackAlignment: 4,
    });

    this.targetMood = resolveMoodField(options.mood ?? null);
    this.moodField = { ...this.targetMood };

    this.uniforms = {
      uResolution: { value: [this.canvas.width, this.canvas.height] },
      uTime: { value: 0 },
      uMask: { value: this.texture },
      uPointer: { value: [0.5, 0.5] },
      uPointerStrength: { value: 0 },
      uFocus: { value: [0.5, 0.5, 0] },
      uSearch: { value: 0 },
      uBias: { value: this.moodField.bias },
      uContrast: { value: this.moodField.contrast },
      uEnergy: { value: this.moodField.energy },
      uCoolTint: { value: vec3(this.moodField.coolTint) },
      uWarmTint: { value: vec3(this.moodField.warmTint) },
      uInk: { value: vec3(TOKEN_RGB.ink) },
      uInkRaised: { value: vec3(TOKEN_RGB.inkRaised) },
      uInkSoft: { value: vec3(TOKEN_RGB.inkSoft) },
      uInkDeep: { value: vec3(TOKEN_RGB.inkDeep) },
      uFrost: { value: vec3(TOKEN_RGB.frost) },
      uPaper: { value: vec3(TOKEN_RGB.paper) },
      uEmber: { value: vec3(TOKEN_RGB.ember) },
      uGold: { value: vec3(TOKEN_RGB.gold) },
      uCinnabar: { value: vec3(TOKEN_RGB.cinnabar) },
    };

    this.program = new Program(this.gl, {
      vertex: vertexShader,
      fragment: fragmentShader,
      uniforms: this.uniforms,
      transparent: false,
      cullFace: false,
      depthTest: false,
      depthWrite: false,
    });
    if (!this.gl.getProgramParameter(this.program.program, this.gl.LINK_STATUS)) {
      throw new Error('Isotherm shader program failed to link');
    }
    this.geometry = new Triangle(this.gl);
    this.mesh = new Mesh(this.gl, { geometry: this.geometry, program: this.program, frustumCulled: false });

    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reduced = this.motionQuery.matches;
    this.canvas.dataset.dpr = String(this.dpr);
    this.canvas.dataset.reduced = String(this.reduced);

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.target.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    this.target.addEventListener('pointerdown', this.handlePointerMove, { passive: true });
    this.target.addEventListener('pointerleave', this.handlePointerLeave, { passive: true });
    this.target.addEventListener('pointercancel', this.handlePointerLeave, { passive: true });
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.motionQuery.addEventListener?.('change', this.handleMotionPreferenceChange);

    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          this.inView = entry.isIntersecting;
          this.updateRunning();
        },
        { threshold: 0.01 },
      );
      this.intersectionObserver.observe(this.canvas);
    }

    /* Paint immediately so the canvas already holds a frame when React reveals it. */
    this.syncUniforms();
    this.renderFrame();
    this.updateRunning();
  }

  /* ── Public API ─────────────────────────────────────────────────────────── */

  /** Updates viewport size/DPR. Repaints immediately while the rAF loop is paused. */
  resize(width: number, height: number, dpr: number): void {
    if (this.destroyed) return;
    const nextW = Math.max(1, Math.round(width));
    const nextH = Math.max(1, Math.round(height));
    const nextDpr = Math.max(0.5, Math.min(dpr, 2));
    if (nextW === this.width && nextH === this.height && nextDpr === this.dpr) return;
    this.width = nextW;
    this.height = nextH;
    this.dpr = nextDpr;
    this.renderer.dpr = nextDpr;
    this.renderer.setSize(nextW, nextH);
    this.canvas.dataset.dpr = String(nextDpr);
    this.uniforms.uResolution.value = [this.canvas.width, this.canvas.height];
    if (!this.running) {
      this.syncUniforms();
      this.renderFrame();
    }
  }

  /** Uploads a newly rasterised coverage mask (after projection changes on resize). */
  setMask(mask: HTMLCanvasElement): void {
    if (this.destroyed) return;
    this.texture.image = mask;
    this.texture.width = mask.width;
    this.texture.height = mask.height;
    if (!this.running) {
      this.syncUniforms();
      this.renderFrame();
    }
  }

  /** Changes the target thermal mood; animated frames blend toward it smoothly. */
  setMood(mood: MoodId | null, immediate = false): void {
    if (this.destroyed) return;
    this.targetMood = resolveMoodField(mood);
    if (immediate || this.reduced || !this.running) {
      this.moodField = { ...this.targetMood };
      if (!this.running) {
        this.syncUniforms();
        this.renderFrame();
      }
    }
  }

  /** A full-screen native modal hides the atlas; stop GPU work until it closes. */
  setOccluded(occluded: boolean): void {
    if (this.destroyed || occluded === this.occluded) return;
    this.occluded = occluded;
    this.updateRunning();
  }

  /** Hover/focus on a destination: spotlight its true projected coordinate. */
  setBeaconFocus(point: IsothermPoint | null): void {
    if (this.destroyed) return;
    if (this.reduced) return;
    this.beaconFocus = point ? { x: point.x, y: point.y } : null;
  }

  /** Random search: the compass has chosen; field gathers toward the target for the spin duration. */
  startSearch(point: IsothermPoint): void {
    if (this.destroyed || this.reduced) return;
    this.searchPoint = { x: point.x, y: point.y };
    this.searchActive = true;
    this.updateRunning();
  }

  stopSearch(): void {
    this.searchActive = false;
    this.searchPoint = null;
  }

  /** Exposed for diagnostics and deterministic lifecycle tests. */
  isAnimating(): boolean {
    return this.running;
  }

  /* ── Loop control ───────────────────────────────────────────────────────── */

  private readonly handleVisibilityChange = (): void => {
    this.updateRunning();
  };

  private readonly handleMotionPreferenceChange = (event: MediaQueryListEvent): void => {
    this.setReducedMotion(event.matches);
  };

  private setReducedMotion(reduced: boolean): void {
    if (this.destroyed || reduced === this.reduced) return;
    this.reduced = reduced;
    if (reduced) {
      this.updateRunning();
      this.time = 0;
      this.moodField = { ...this.targetMood };
      this.pointerStrength = 0;
      this.pointerStrengthTarget = 0;
      this.search = 0;
      this.searchActive = false;
      this.searchPoint = null;
      this.focus.strength = 0;
      this.syncUniforms();
      this.renderFrame();
    } else {
      this.lastFrame = performance.now();
      this.updateRunning();
    }
  }

  private updateRunning(): void {
    if (this.destroyed) return;
    const visible = document.visibilityState !== 'hidden';
    const shouldRun = !this.reduced && this.inView && visible && !this.occluded;
    if (shouldRun && !this.running) {
      this.running = true;
      this.lastFrame = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    } else if (!shouldRun && this.running) {
      this.running = false;
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.canvas.dataset.animating = this.running ? 'true' : 'false';
  }

  private readonly tick = (now: number): void => {
    if (!this.running || this.destroyed) {
      this.rafId = null;
      return;
    }
    const dt = Math.min(Math.max((now - this.lastFrame) / 1000, 0), 0.05);
    this.lastFrame = now;
    this.advance(dt);
    this.syncUniforms();
    this.renderFrame();
    this.rafId = requestAnimationFrame(this.tick);
  };

  /** Pure state integration for one visible frame. */
  private advance(dt: number): void {
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    /* Tint and bias settle in roughly 320ms: a short ease-out, never a pulse. */
    this.moodField = blendMoodFields(this.moodField, this.targetMood, ease(10));
    this.time += dt * this.moodField.tempo;

    const pointerEase = ease(11);
    this.pointer.x += (this.pointerTarget.x - this.pointer.x) * pointerEase;
    this.pointer.y += (this.pointerTarget.y - this.pointer.y) * pointerEase;
    this.pointerStrength += (this.pointerStrengthTarget - this.pointerStrength) * ease(7.5);

    const wantsSearch = this.searchActive && this.searchPoint !== null;
    const desired = wantsSearch
      ? { x: this.searchPoint!.x, y: this.searchPoint!.y, strength: 1.32 }
      : this.beaconFocus
        ? { x: this.beaconFocus.x, y: this.beaconFocus.y, strength: 1.0 }
        : null;
    if (desired) {
      /* A fresh spotlight jumps to its coordinate, then blooms in strength; moving targets glide. */
      if (this.focus.strength < 0.015) {
        this.focus.x = desired.x;
        this.focus.y = desired.y;
      }
      const focusEase = ease(12);
      this.focus.x += (desired.x - this.focus.x) * focusEase;
      this.focus.y += (desired.y - this.focus.y) * focusEase;
      this.focus.strength += (desired.strength - this.focus.strength) * ease(7.2);
    } else {
      this.focus.strength += (0 - this.focus.strength) * ease(5.2);
      if (this.focus.strength < 0.002) this.focus.strength = 0;
    }
    this.search += ((wantsSearch ? 1 : 0) - this.search) * ease(6.5);
    if (!wantsSearch && this.search < 0.002) this.search = 0;
  }

  private syncUniforms(): void {
    const u = this.uniforms;
    u.uTime.value = this.time;
    u.uPointer.value = [this.pointer.x, this.pointer.y];
    u.uPointerStrength.value = this.pointerStrength;
    u.uFocus.value = [this.focus.x, this.focus.y, this.focus.strength];
    u.uSearch.value = this.search;
    u.uBias.value = this.moodField.bias;
    u.uContrast.value = this.moodField.contrast;
    u.uEnergy.value = this.moodField.energy;
    u.uCoolTint.value = vec3(this.moodField.coolTint);
    u.uWarmTint.value = vec3(this.moodField.warmTint);
  }

  private renderFrame(): void {
    if (this.destroyed) return;
    this.renderer.render({ scene: this.mesh, update: true, sort: false, frustumCull: false });
  }

  /* ── Pointer input ──────────────────────────────────────────────────────── */

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (this.reduced || this.destroyed) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
    const y = Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1);
    this.pointerTarget.x = x;
    this.pointerTarget.y = y;
    this.pointerStrengthTarget = 1;
  };

  private readonly handlePointerLeave = (): void => {
    this.pointerStrengthTarget = 0;
  };

  private readonly handleWindowBlur = (): void => {
    this.pointerStrengthTarget = 0;
  };

  private readonly handleContextLost = (event: Event): void => {
    /* preventDefault signals that the page would like a restore, but we switch to the static fallback regardless. */
    event.preventDefault();
    this.destroy();
    this.notifyContextLost?.();
  };

  /* ── GPU + listener teardown ────────────────────────────────────────────── */

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    this.motionQuery?.removeEventListener?.('change', this.handleMotionPreferenceChange);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.target.removeEventListener('pointermove', this.handlePointerMove);
    this.target.removeEventListener('pointerdown', this.handlePointerMove);
    this.target.removeEventListener('pointerleave', this.handlePointerLeave);
    this.target.removeEventListener('pointercancel', this.handlePointerLeave);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);

    const gl = this.gl;
    try {
      const shaders = [this.program.vertexShader, this.program.fragmentShader];
      this.program.remove();
      for (const shader of shaders) {
        if (shader) gl.deleteShader(shader);
      }
      this.geometry.remove();
      gl.deleteTexture(this.texture.texture);
    } catch {
      /* A lost context may already have invalidated handles; nothing else to free. */
    }
  }
}
