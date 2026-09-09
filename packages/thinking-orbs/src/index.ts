// ─────────────────────────────────────────────────────────────────────────────
// @remco/thinking-orbs — public API
// ─────────────────────────────────────────────────────────────────────────────

export { ThinkingOrb } from './ThinkingOrb'

export { useThinkingOrb } from './useThinkingOrb'
export type { UseThinkingOrbOptions } from './useThinkingOrb'

// The pure drawing engine, for anyone who wants the geometry/pixels without
// the Vue wiring (e.g. rendering into an OffscreenCanvas, a worker, tests).
export { drawOrbFrame, generateOrbScene, ORB_STATES, orbStateLabel } from './engine'
export type { ThinkingOrbOptions } from './engine'

export type {
  OrbDot,
  OrbLine,
  OrbMode,
  OrbModeOptions,
  OrbScene,
  OrbState,
  OrbSurface,
} from './types'
