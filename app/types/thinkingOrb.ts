// ─────────────────────────────────────────────────────────────────────────────
// Thinking-orb types
//
// Shared types for the thinking-orb particle-sphere loader. See
// utils/thinkingOrb.ts (drawing engine) and composables/useThinkingOrb.ts
// (Vue wiring).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The thirteen semantic states the orb can represent. Each maps to one visual
 * `OrbMode` (see STATE_TO_MODE in utils/thinkingOrb.ts) — the state is what a
 * consumer thinks in ("solving", "listening"), the mode is how it's drawn.
 */
export type OrbState =
  | 'working'
  | 'searching'
  | 'solving'
  | 'listening'
  | 'connecting'
  | 'weaving'
  | 'composing'
  | 'breathing'
  | 'shaping'
  | 'thinking'
  | 'planning'
  | 'flowing'
  | 'twisting'

/**
 * The thirteen visual drawing styles. "ribbon"/"ring" and "cloth"/"twist"
 * are each two names for one generator (see MODE_GENERATORS) — same motion,
 * a boolean baked in per mode picking which of two renderers draws it.
 */
export type OrbMode =
  | 'orbits'
  | 'globe'
  | 'rubik'
  | 'wave'
  | 'web'
  | 'braid'
  | 'ribbon'
  | 'ring'
  | 'morph'
  | 'pulse'
  | 'plan'
  | 'cloth'
  | 'twist'

/**
 * Per-mode tuning knobs (dot counts, radii, mode-specific behaviour like
 * `scanMul` on globe or `shape` on morph). All optional — every generator
 * falls back to sensible defaults. Kept as a loose numeric dictionary rather
 * than thirteen separate interfaces to stay small; see the JSDoc above each
 * generator in utils/thinkingOrb.ts for the keys a given mode reads.
 */
export type OrbModeOptions = Record<string, number>

/** One drawn particle: a screen-space position, depth (for z-sorting), size, and shading. */
export interface OrbDot {
  x: number
  y: number
  /** Depth used only for back-to-front sort order — not drawn directly. */
  z: number
  radius: number
  /** 0 = full foreground colour (crisp/near), 1 = fully faded into the background (dim/far). */
  fade: number
  alpha: number
}

/**
 * One drawn line segment — a plain solid stroke (used by the "web" mode's
 * connecting lines), or a gradient stroke from (x1,y1) to (x2,y2) when
 * `fade2`/`alpha2` are set (used by "thinking"'s radial ticks): the (x1,y1)
 * end is shaded by `fade`/`alpha`, the (x2,y2) end by `fade2`/`alpha2`, and
 * — only meaningful once `fade2` is set — an optional midpoint stop
 * (`fadeMid`/`alphaMid`) for a symmetric end-bright-or-dark/middle-opposite
 * look rather than a plain two-stop ramp.
 */
export interface OrbLine {
  x1: number
  y1: number
  x2: number
  y2: number
  width: number
  fade: number
  alpha: number
  fade2?: number
  alpha2?: number
  fadeMid?: number
  alphaMid?: number
}

/**
 * A single filled, blurred, glowing shape — used by "flowing"'s smooth
 * (non-dot) look. Not a collection like dots/lines: one soft silhouette per
 * scene, closed polygon `points` in screen-space pixel coordinates.
 */
export interface OrbSurface {
  points: Array<[number, number]>
  /** Screen-space x of the shape's left and right tips — the glow/core fills fade to nothing exactly at these, so blur never visibly bleeds past them. */
  tipLeftX: number
  tipRightX: number
  /** Blur radius in px for the soft outer glow layer. */
  glowBlurPx: number
  /** 0 = crisp foreground colour, 1 = fully faded to background — the outer glow's own shade. */
  glowFade: number
  glowAlpha: number
  /** Blur radius in px for the sharper inner core layer (smaller than glowBlurPx). */
  coreBlurPx: number
  coreFade: number
  coreAlpha: number
  /** Soft bright thread lines within the shape — own (smaller/sharper) blur radius than the core, so they read as distinct veins rather than blending into it. */
  streak: OrbLine[]
  streakBlurPx: number
  /** The crisp single-hue rim stroke tracing the boundary. */
  rimFade: number
  rimAlpha: number
  rimWidth: number
}

/** A fully-resolved, ready-to-paint frame. */
export interface OrbScene {
  dots: OrbDot[]
  lines: OrbLine[]
  surface?: OrbSurface
}
