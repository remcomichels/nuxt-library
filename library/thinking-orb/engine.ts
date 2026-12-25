import type { OrbDot, OrbLine, OrbMode, OrbModeOptions, OrbScene, OrbState, OrbSurface } from './types'

// ─────────────────────────────────────────────────────────────────────────────
// thinkingOrb engine
//
// A small "thinking/loading" indicator: a sphere built out of flat-shaded
// dots, rotated and reshaped in thirteen different ways (one per OrbMode). Pure
// Canvas 2D — no WebGL, no dependencies — so it stays tiny and cheap to run
// many of at once. One mode ("flowing") is a filled, blurred glow instead of
// dots — see OrbSurface — everything else is dot/line particles.
//
// Everything here is a pure function of (canvasSize, elapsedTime, options):
// call `drawOrbFrame` once per animation frame with a fresh `time` value and
// it paints that instant. No internal state, nothing to clean up — the Vue
// wiring (rAF loop, visibility pausing, reduced motion, dpr) lives in
// useThinkingOrb.ts instead. This file has zero Vue imports so it is
// trivially usable outside Vue too (a plain <canvas>, a worker, tests…).
//
// The shape math (rotation, depth-sorted dots, per-mode particle placement)
// is an original implementation of the same general *technique* used by a
// handful of "AI is thinking" loaders seen around the web — Fibonacci-sphere
// sampling, a simple yaw/pitch camera, dots shaded and sorted by depth.
// ─────────────────────────────────────────────────────────────────────────────

type RawScene = { dots: OrbDot[]; lines: OrbLine[]; surface?: OrbSurface }
type Point2D = [number, number]
type Point3D = [number, number, number]
type ModeGenerator = (canvasSize: number, time: number, opts: OrbModeOptions, density: number) => RawScene

// ─────────────────────────────────────────────────────────────────────────────
// Math helpers (pure, no external state)
// ─────────────────────────────────────────────────────────────────────────────

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Fractional part of `n` (always non-negative, unlike `n % 1`). */
function fract(n: number): number {
  return n - Math.floor(n)
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t)
}

/** Deterministic pseudo-random value in [0, 1) from two numeric seeds. */
function hash2(a: number, b: number): number {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453
  return s - Math.floor(s)
}

/** Smooth 2D value noise built on `hash2`, used for the "web" mode's node jitter. */
function valueNoise2D(x: number, y: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  let xf = x - xi
  let yf = y - yi
  xf = xf * xf * (3 - 2 * xf)
  yf = yf * yf * (3 - 2 * yf)
  const a = hash2(xi, yi)
  const b = hash2(xi + 1, yi)
  const c = hash2(xi, yi + 1)
  const d = hash2(xi + 1, yi + 1)
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf
}

/** The `index`-th of `count` roughly-evenly-spaced points on a unit sphere. */
function fibonacciSpherePoint(index: number, count: number): Point3D {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  const y = 1 - (2 * (index + 0.5)) / count
  const ringRadius = Math.sqrt(Math.max(0, 1 - y * y))
  const theta = index * goldenAngle
  return [ringRadius * Math.cos(theta), y, ringRadius * Math.sin(theta)]
}

/** Shortest signed angular distance from `b` to `a`, wrapped to [-PI, PI]. */
function angleDifference(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b))
}

/**
 * A minimal "camera": rotates a 3D point by `yaw` then `pitch`, then projects
 * to 2D around (centerX, centerY) at `scale`. Depth (the third return value)
 * is NOT multiplied by `scale` — pass already-scaled coordinates in and it
 * comes out already-scaled; pass unit vectors in and depth comes out in
 * [-1, 1]. Every mode below picks whichever is more convenient.
 */
function createProjector(yaw: number, pitch: number, centerX: number, centerY: number, scale: number) {
  const sinYaw = Math.sin(yaw)
  const cosYaw = Math.cos(yaw)
  const sinPitch = Math.sin(pitch)
  const cosPitch = Math.cos(pitch)
  return (x: number, y: number, z: number): Point3D => {
    const rx = x * cosYaw + z * sinYaw
    const rz1 = -x * sinYaw + z * cosYaw
    const ry = y * cosPitch - rz1 * sinPitch
    const rz = y * sinPitch + rz1 * cosPitch
    return [centerX + rx * scale, centerY - ry * scale, rz]
  }
}

/** How much to scale dot radii/line widths for a given canvas size, so small orbs don't look chunky. */
function radiusScaleFactor(canvasSize: number, exponent = 0.6): number {
  return (canvasSize / 300) ** exponent
}

/** Scales a base dot/segment count by `density`. `twoDimensional` scales by sqrt(density) since two such counts multiply together (e.g. rings × segments). */
function scaleCount(base: number, density: number, twoDimensional = false): number {
  const factor = twoDimensional ? Math.sqrt(density) : density
  return Math.max(2, Math.round(base * factor))
}

// ─────────────────────────────────────────────────────────────────────────────
// Mode: orbits (state "working") — rings of ghost dots with a few bright
// particles chasing each other around random orbital planes.
// ─────────────────────────────────────────────────────────────────────────────

function generateOrbits(canvasSize: number, time: number, opts: OrbModeOptions, density: number): RawScene {
  const center = canvasSize / 2
  const sphereRadius = canvasSize * 0.41
  // Scale is 1, not sphereRadius: ring points below are already scaled by
  // their own orbitRadius before being passed through this projector.
  const project = createProjector(time * 0.12, 0.3, center, center, 1)
  const radiusScale = radiusScaleFactor(canvasSize)

  const orbitCount = scaleCount(opts.orbitN ?? 12, density)
  const ghostPerOrbit = scaleCount(opts.ghostN ?? 40, density, true)
  const particlesPerOrbit = Math.max(1, Math.round(opts.particles ?? 3))
  const ghostR = opts.ghostR ?? 0.9
  const ghostA = opts.ghostA ?? 0.5
  const partR = opts.partR ?? 1.2
  const partRDepth = opts.partRDepth ?? 1.6

  const dots: OrbDot[] = []

  for (let orbit = 0; orbit < orbitCount; orbit++) {
    const sizeSeed = hash2(orbit, 1.7)
    const normalSeed1 = hash2(orbit, 5.2)
    const normalSeed2 = hash2(orbit, 8.9)
    const orbitRadius = sphereRadius * (0.45 + 0.52 * sizeSeed)

    // A random orbital-plane normal, plus two vectors spanning that plane.
    const azimuth = sizeSeed * 2 * Math.PI
    const polar = Math.acos(2 * normalSeed1 - 1)
    const nx = Math.sin(polar) * Math.cos(azimuth)
    const ny = Math.cos(polar)
    const nz = Math.sin(polar) * Math.sin(azimuth)

    let tx = -ny
    let ty = nx
    const tLen = Math.max(1e-6, Math.sqrt(tx * tx + ty * ty))
    tx /= tLen
    ty /= tLen
    const bx = -nz * ty
    const by = nz * tx
    const bz = nx * ty - ny * tx

    const direction = (0.25 + 0.55 * normalSeed2) * (normalSeed2 > 0.5 ? 1 : -1)

    const placeOnRing = (angle: number): Point3D => project(
      (tx * Math.cos(angle) + bx * Math.sin(angle)) * orbitRadius,
      (ty * Math.cos(angle) + by * Math.sin(angle)) * orbitRadius,
      bz * Math.sin(angle) * orbitRadius,
    )

    for (let g = 0; g < ghostPerOrbit; g++) {
      const [x, y, depth] = placeOnRing((g / ghostPerOrbit) * 2 * Math.PI)
      const front = (depth / orbitRadius + 1) / 2
      dots.push({ x, y, z: depth, radius: ghostR * radiusScale, fade: 0.72, alpha: ghostA * (0.4 + 0.6 * front) })
    }
    for (let p = 0; p < particlesPerOrbit; p++) {
      const angle = time * direction + (p / particlesPerOrbit) * 2 * Math.PI + normalSeed1 * 6
      const [x, y, depth] = placeOnRing(angle)
      const front = (depth / orbitRadius + 1) / 2
      dots.push({ x, y, z: depth, radius: (partR + partRDepth * front) * radiusScale, fade: 0.3 - 0.22 * front, alpha: 1 })
    }
  }

  return { dots, lines: [] }
}

// ─────────────────────────────────────────────────────────────────────────────
// Mode: globe (state "searching") — a lat/lon dot grid with a bright "scan"
// band sweeping around it.
// ─────────────────────────────────────────────────────────────────────────────

function generateGlobe(canvasSize: number, time: number, opts: OrbModeOptions, density: number): RawScene {
  const center = canvasSize / 2
  const sphereRadius = canvasSize * 0.41
  const pitch = 0.4 + 0.06 * Math.sin(time * 0.35)
  const project = createProjector(time * 0.5, pitch, center, center, sphereRadius)
  const radiusScale = radiusScaleFactor(canvasSize)

  const scanSpeed = 0.5 + 1.2 * (opts.scanMul ?? 1)
  const scanCenter = time * scanSpeed
  const dimBase = opts.dimBase ?? 1
  const latRings = scaleCount(opts.latRings ?? 17, density, true)
  const lonDensity = scaleCount(opts.lonDensity ?? 44, density, true)
  const rBase = opts.rBase ?? 0.6
  const rDepth = opts.rDepth ?? 1.7
  const rBoost = opts.rBoost ?? 1
  const inkFar = opts.inkFar ?? 0.62
  const inkSpan = opts.inkSpan ?? 0.54

  const dots: OrbDot[] = []
  for (let ring = 0; ring <= latRings; ring++) {
    const lat = -Math.PI / 2 + (ring / latRings) * Math.PI
    const cosLat = Math.cos(lat)
    const sinLat = Math.sin(lat)
    const segments = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity))
    for (let seg = 0; seg < segments; seg++) {
      const lon = (seg / segments) * 2 * Math.PI
      const [x, y, depth] = project(cosLat * Math.cos(lon), sinLat, cosLat * Math.sin(lon))
      const front = (depth + 1) / 2
      const scanDelta = angleDifference(lon + time * 0.5, scanCenter)
      const scanGlow = Math.exp(-(scanDelta * scanDelta) / 0.18) * Math.max(0, depth)
      dots.push({
        x,
        y,
        z: depth,
        radius: (rBase + rDepth * front + rBoost * scanGlow) * radiusScale,
        fade: inkFar - inkSpan * front,
        alpha: dimBase + (1 - dimBase) * Math.min(1, scanGlow),
      })
    }
  }
  return { dots, lines: [] }
}

// ─────────────────────────────────────────────────────────────────────────────
// Mode: rubik (state "solving") — the same lat/lon grid as globe, but instead
// of a scan band it plays through a sequence of cube-style slice turns:
// scrambling one slice at a time, then unwinding them in reverse.
// ─────────────────────────────────────────────────────────────────────────────

interface RubikMove { axis: 0 | 1 | 2; lo: number; hi: number; angle: number }

function buildRubikMoves(count: number): RubikMove[] {
  const moves: RubikMove[] = []
  for (let i = 0; i < count; i++) {
    const axis = Math.min(2, Math.floor(hash2(i, 2.3) * 3)) as 0 | 1 | 2
    const lo = -1 + 0.5 * Math.min(3, Math.floor(hash2(i, 5.9) * 4))
    const direction = hash2(i, 7.7) < 0.5 ? 1 : -1
    moves.push({ axis, lo, hi: lo + 0.5, angle: (direction * Math.PI) / 2 })
  }
  return moves
}

/** Where the slice-turn sequence is right now: scramble forward through every move, then unwind them in reverse, then a short pause before repeating. */
function advanceRubikSchedule(time: number, moveCount: number, turnDuration: number, pauseDuration: number) {
  const cycleLength = 2 * moveCount * turnDuration + pauseDuration
  const t = time % cycleLength
  const amount = new Array(moveCount).fill(0)
  let active = -1
  if (t < 2 * moveCount * turnDuration) {
    const step = Math.floor(t / turnDuration)
    const progress = (t - step * turnDuration) / turnDuration
    // Snaps in quickly (reaches full turn by 70% of the step) then holds.
    const eased = 1 - (1 - Math.min(1, progress / 0.7)) ** 3
    if (step < moveCount) {
      for (let i = 0; i < step; i++) amount[i] = 1
      amount[step] = eased
      active = step
    } else {
      const unwindIndex = 2 * moveCount - 1 - step
      for (let i = 0; i < unwindIndex; i++) amount[i] = 1
      amount[unwindIndex] = 1 - eased
      active = unwindIndex
    }
  }
  return { amount, active }
}

function applyRubikMoves(point: Point3D, moves: RubikMove[], schedule: { amount: number[]; active: number }): [number, number, number, boolean] {
  let [x, y, z] = point
  let onActiveMove = false
  for (const [i, move] of moves.entries()) {
    const amount = schedule.amount[i] ?? 0
    if (amount <= 0) continue
    const axisValue = move.axis === 0 ? x : move.axis === 1 ? y : z
    if (axisValue < move.lo || axisValue >= move.hi) continue
    if (i === schedule.active) onActiveMove = true
    const angle = move.angle * amount
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    if (move.axis === 0) {
      const ny = y * cos - z * sin
      z = y * sin + z * cos
      y = ny
    } else if (move.axis === 1) {
      const nx = x * cos + z * sin
      z = -x * sin + z * cos
      x = nx
    } else {
      const ny = x * sin + y * cos
      x = x * cos - y * sin
      y = ny
    }
  }
  return [x, y, z, onActiveMove]
}

function generateRubik(canvasSize: number, time: number, opts: OrbModeOptions, density: number): RawScene {
  const center = canvasSize / 2
  const sphereRadius = canvasSize * 0.41
  const pitch = 0.35 + 0.1 * Math.sin(time * 0.9)
  const project = createProjector(time * 0.55, pitch, center, center, sphereRadius)
  const radiusScale = radiusScaleFactor(canvasSize)

  const moveCount = Math.max(4, Math.round((opts.moveCount ?? 14) * density))
  const moves = buildRubikMoves(moveCount)
  const schedule = advanceRubikSchedule(time, moveCount, 0.42, 1.2)
  const latRings = scaleCount(opts.latRings ?? 15, density, true)
  const lonDensity = scaleCount(opts.lonDensity ?? 40, density, true)
  const rBase = opts.rBase ?? 0.6
  const rDepth = opts.rDepth ?? 1.7
  const rActive = opts.rActive ?? 0.3
  const inkFar = opts.inkFar ?? 0.62
  const inkSpan = opts.inkSpan ?? 0.54

  const dots: OrbDot[] = []
  for (let ring = 0; ring <= latRings; ring++) {
    const lat = -Math.PI / 2 + (ring / latRings) * Math.PI
    const cosLat = Math.cos(lat)
    const sinLat = Math.sin(lat)
    const segments = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity))
    for (let seg = 0; seg < segments; seg++) {
      const lon = (seg / segments) * 2 * Math.PI
      const point: Point3D = [cosLat * Math.cos(lon), sinLat, cosLat * Math.sin(lon)]
      const [rx, ry, rz, active] = applyRubikMoves(point, moves, schedule)
      const [x, y, depth] = project(rx, ry, rz)
      const front = (depth + 1) / 2
      dots.push({
        x,
        y,
        z: depth,
        radius: (rBase + rDepth * front + (active ? rActive : 0)) * radiusScale,
        fade: inkFar - inkSpan * front - (active ? 0.14 : 0),
        alpha: 1,
      })
    }
  }
  return { dots, lines: [] }
}

// ─────────────────────────────────────────────────────────────────────────────
// Mode: wave (state "listening") — concentric rings whose radius ripples with
// two overlapping sine waves, viewed almost face-on.
// ─────────────────────────────────────────────────────────────────────────────

function generateWave(canvasSize: number, time: number, opts: OrbModeOptions, density: number): RawScene {
  const center = canvasSize / 2
  const sphereRadius = canvasSize * 0.437
  const project = createProjector(time * 0.18, 0.38, center, center, 1)
  const radiusScale = radiusScaleFactor(canvasSize)

  const rings = scaleCount(opts.rings ?? 15, density, true)
  const lonDensity = scaleCount(opts.lonDensity ?? 40, density, true)
  const rBase = opts.rBase ?? 0.6
  const rDepth = opts.rDepth ?? 1.7

  const dots: OrbDot[] = []
  for (let ring = 0; ring <= rings; ring++) {
    const lat = -Math.PI / 2 + (ring / rings) * Math.PI
    const cosLat = Math.cos(lat)
    const sinLat = Math.sin(lat)
    const wobble = 0.62 * Math.sin(time * 2.1 - ring * 0.52) + 0.38 * Math.sin(time * 1.27 + ring * 0.83)
    const ringRadius = sphereRadius * (0.88 + 0.105 * wobble)
    const segments = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity))
    for (let seg = 0; seg < segments; seg++) {
      const lon = (seg / segments) * 2 * Math.PI
      const [x, y, depth] = project(
        cosLat * Math.cos(lon) * ringRadius,
        sinLat * ringRadius,
        cosLat * Math.sin(lon) * ringRadius,
      )
      const front = (depth / sphereRadius + 1) / 2
      const boost = Math.max(0, wobble)
      dots.push({
        x,
        y,
        z: depth,
        radius: (rBase + rDepth * front) * (1 + 0.4 * boost) * radiusScale,
        fade: 0.66 - 0.56 * front - 0.1 * boost,
        alpha: 1,
      })
    }
  }
  return { dots, lines: [] }
}

// ─────────────────────────────────────────────────────────────────────────────
// Mode: web (state "connecting") — Fibonacci-sphere nodes nudged by noise,
// linked by lines when close together, with a few bright "signal" dots
// hopping along random edges.
// ─────────────────────────────────────────────────────────────────────────────

function generateWeb(canvasSize: number, time: number, opts: OrbModeOptions, density: number): RawScene {
  const center = canvasSize / 2
  const spread = opts.spread ?? 1
  const sphereRadius = canvasSize * 0.4 * spread
  const project = createProjector(time * 0.12, 0.32, center, center, sphereRadius)
  const radiusScale = radiusScaleFactor(canvasSize)

  const nodeCount = scaleCount(opts.nodeN ?? 30, density)
  const linkThreshold = opts.thr ?? 0.72
  const nodeR = opts.nodeR ?? 1.4
  const nodeRDepth = opts.nodeRDepth ?? 1.8
  const lineWidth = opts.lineW ?? 0.8
  const signalCount = scaleCount(opts.signals ?? 5, density)

  const nodes: Point3D[] = []
  for (let i = 0; i < nodeCount; i++) {
    const [bx, by, bz] = fibonacciSpherePoint(i, nodeCount)
    const jx = bx + 0.6 * (valueNoise2D(i * 0.31 + 9, time * 0.24) - 0.5)
    const jy = by + 0.6 * (valueNoise2D(i * 0.53 + 27, time * 0.21) - 0.5)
    const jz = bz + 0.6 * (valueNoise2D(i * 0.77 + 55, time * 0.27) - 0.5)
    const len = Math.sqrt(jx * jx + jy * jy + jz * jz) || 1
    nodes.push([jx / len, jy / len, jz / len])
  }

  const lines: OrbLine[] = []
  for (let i = 0; i < nodeCount; i++) {
    const nodeA = nodes[i]!
    for (let j = i + 1; j < nodeCount; j++) {
      const nodeB = nodes[j]!
      const dx = nodeA[0] - nodeB[0]
      const dy = nodeA[1] - nodeB[1]
      const dz = nodeA[2] - nodeB[2]
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (dist >= linkThreshold) continue
      const [x1, y1, z1] = project(...nodeA)
      const [x2, y2, z2] = project(...nodeB)
      const front = ((z1 + z2) / 2 + 1) / 2
      lines.push({
        x1,
        y1,
        x2,
        y2,
        fade: 0.42,
        alpha: (1 - dist / linkThreshold) * (0.3 + 0.55 * front),
        width: Math.max(0.6, lineWidth * radiusScale),
      })
    }
  }

  const dots: OrbDot[] = []
  nodes.forEach((node, i) => {
    const [x, y, depth] = project(...node)
    const front = (depth + 1) / 2
    const pulse = 1 + 0.25 * Math.sin(time * 1.4 + i * 2.7)
    dots.push({ x, y, z: depth, radius: (nodeR + nodeRDepth * front) * pulse * radiusScale, fade: 0.55 - 0.45 * front, alpha: 1 })
  })

  for (let i = 0; i < signalCount; i++) {
    const hop = Math.floor(time * 0.55 + i * 7.31)
    const from = Math.min(nodeCount - 1, Math.floor(hash2(hop, i * 3.1 + 1.7) * nodeCount))
    const to = Math.min(nodeCount - 1, Math.floor(hash2(hop, i * 5.7 + 4.2) * nodeCount))
    if (from === to) continue
    const fromNode = nodes[from]!
    const toNode = nodes[to]!
    const progress = fract(time * 0.55 + i * 7.31)
    const px = lerp(fromNode[0], toNode[0], progress)
    const py = lerp(fromNode[1], toNode[1], progress)
    const pz = lerp(fromNode[2], toNode[2], progress)
    const len = Math.sqrt(px * px + py * py + pz * pz) || 1
    const [x, y, depth] = project(px / len, py / len, pz / len)
    const front = (depth + 1) / 2
    dots.push({ x, y, z: depth, radius: (nodeR * 1.5 + nodeRDepth * front) * radiusScale, fade: 0.05, alpha: 0.5 + 0.5 * front })
  }

  return { dots, lines }
}

// ─────────────────────────────────────────────────────────────────────────────
// Mode: braid (state "weaving") — three helical strands winding around the
// sphere, over a faint Fibonacci-sphere dot halo.
// ─────────────────────────────────────────────────────────────────────────────

function generateBraid(canvasSize: number, time: number, opts: OrbModeOptions, density: number): RawScene {
  const center = canvasSize / 2
  const sphereRadius = canvasSize * 0.38
  const project = createProjector(time * 0.4, 0.3, center, center, 1)
  const radiusScale = radiusScaleFactor(canvasSize)

  const ghostCount = scaleCount(opts.ghostN ?? 150, density)
  const strandCount = scaleCount(opts.strandN ?? 52, density)
  const turns = opts.turns ?? 3
  const rBase = opts.rBase ?? 1.2
  const rDepth = opts.rDepth ?? 1.8

  const dots: OrbDot[] = []

  for (let i = 0; i < ghostCount; i++) {
    const [ux, uy, uz] = fibonacciSpherePoint(i, ghostCount)
    const [x, y, depth] = project(ux * sphereRadius, uy * sphereRadius, uz * sphereRadius)
    const front = (depth / sphereRadius + 1) / 2
    dots.push({ x, y, z: depth, radius: 0.8 * radiusScale, fade: 0.78, alpha: 0.1 + 0.22 * front })
  }

  for (let strand = 0; strand < 3; strand++) {
    const phase = (strand / 3) * 2 * Math.PI
    for (let i = 0; i < strandCount; i++) {
      // Position along the strand, looping smoothly and drifting over time.
      const w = (fract(i / strandCount + time * 0.045) * 2 - 1) * 0.96
      const ringRadius = Math.sqrt(Math.max(0, 1 - w * w))
      const taper = Math.min(1, (1 - Math.abs(w)) / 0.1) // fades out near the poles
      const azimuth = w * Math.PI * turns + phase
      const pulse = 1 + 0.075 * Math.sin(w * Math.PI * turns * 2 + phase * 2 + time * 0.8)
      const r = ringRadius * sphereRadius * pulse
      const [x, y, depth] = project(Math.cos(azimuth) * r, w * sphereRadius * pulse, Math.sin(azimuth) * r)
      const front = (depth / sphereRadius + 1) / 2
      dots.push({
        x,
        y,
        z: depth,
        radius: (rBase + rDepth * front) * radiusScale,
        fade: 0.55 - 0.45 * front,
        alpha: taper * (0.45 + 0.55 * front),
      })
    }
  }
  return { dots, lines: [] }
}

// ─────────────────────────────────────────────────────────────────────────────
// Modes: ribbon (state "composing") & ring (state "breathing") — share one
// implementation. Bands of dots wrap around a rippling loop; `faceOn` flattens
// it into a ring that faces the viewer instead of a tilted, spinning ribbon.
// ─────────────────────────────────────────────────────────────────────────────

function generateRibbonOrRing(canvasSize: number, time: number, opts: OrbModeOptions, density: number, faceOn: boolean): RawScene {
  const center = canvasSize / 2
  const sphereRadius = canvasSize * 0.39
  const spin = opts.spin ?? 1
  // Same small camera used for the ghost halo and, after building each ribbon
  // point in its own frame below, for the final screen projection too.
  const camera = createProjector(time * 0.1 * spin, 0.3, center, center, 1)
  const radiusScale = radiusScaleFactor(canvasSize)

  const dots: OrbDot[] = []

  const ghostCount = scaleCount(opts.ghostN ?? 150, density)
  if ((opts.ghostN ?? 150) > 0) {
    for (let i = 0; i < ghostCount; i++) {
      const [ux, uy, uz] = fibonacciSpherePoint(i, ghostCount)
      const [x, y, depth] = camera(ux * sphereRadius, uy * sphereRadius, uz * sphereRadius)
      const front = (depth / sphereRadius + 1) / 2
      dots.push({ x, y, z: depth, radius: 0.8 * radiusScale, fade: 0.78, alpha: 0.1 + 0.22 * front })
    }
  }

  // An orthonormal frame for the ribbon loop itself: `roll` spins it around
  // its own axis, `tilt` leans it toward/away from the viewer (fixed for
  // "ring" so it reads as a flat disc; slowly oscillating for "ribbon").
  const roll = time * 0.24 * spin
  const tilt = faceOn ? -0.3 : 0.55 + 0.3 * Math.sin(time * 0.18) * spin
  const axisX = Math.cos(roll)
  const axisY = 0
  const axisZ = Math.sin(roll)
  const tiltX = -axisZ * Math.sin(tilt)
  const tiltY = Math.cos(tilt)
  const tiltZ = axisX * Math.sin(tilt)
  const crossX = axisY * tiltZ - axisZ * tiltY
  const crossY = axisZ * tiltX - axisX * tiltZ
  const crossZ = axisX * tiltY - axisY * tiltX

  const wobbleMul = opts.wobMul ?? 1
  const wobbleAmount = 0.23 * wobbleMul
  const loopRadius = faceOn ? sphereRadius / (1 + 0.85 * wobbleAmount) : sphereRadius
  const lanes = Math.max(1, Math.round(scaleCount(opts.lanes ?? 5, density) * (opts.bandMul ?? 1)))
  const segments = scaleCount(opts.segs ?? 88, density, true)
  const rBase = opts.rBase ?? 1.1
  const rDepth = opts.rDepth ?? 1.7

  for (let lane = 0; lane < lanes; lane++) {
    const laneMid = (lanes - 1) / 2
    const laneOffset = (lane - laneMid) * 0.075
    const laneEdge = Math.abs(lane - laneMid) / Math.max(1, laneMid)
    for (let seg = 0; seg < segments; seg++) {
      const angle = (seg / segments) * 2 * Math.PI
      const wobble = (0.16 * Math.sin(angle * 3 - time * 1.7 + lane * 0.22) + 0.07 * Math.sin(angle * 5 + time * 1.1)) * wobbleMul
      const radiusMul = faceOn ? 1 + wobble : 1
      const offset = faceOn ? laneOffset : laneOffset + wobble

      let qx = axisX * Math.cos(angle) + tiltX * Math.sin(angle) + crossX * offset
      let qy = axisY * Math.cos(angle) + tiltY * Math.sin(angle) + crossY * offset
      let qz = axisZ * Math.cos(angle) + tiltZ * Math.sin(angle) + crossZ * offset
      const mag = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1
      const targetRadius = loopRadius * radiusMul
      qx = (qx / mag) * targetRadius
      qy = (qy / mag) * targetRadius
      qz = (qz / mag) * targetRadius

      const [x, y, depth] = camera(qx, qy, qz)
      const front = (depth / sphereRadius + 1) / 2
      dots.push({
        x,
        y,
        z: depth,
        radius: (rBase + rDepth * front) * (1 - 0.25 * laneEdge) * radiusScale,
        fade: 0.52 - 0.44 * front + 0.18 * laneEdge,
        alpha: 0.4 + 0.6 * front,
      })
    }
  }
  return { dots, lines: [] }
}

// ─────────────────────────────────────────────────────────────────────────────
// Mode: morph (state "shaping") — a flat outline (circle/triangle/square)
// traced by evenly-spaced dots, continuously morphing from one shape to the
// next. The only 2D (non-sphere) mode.
// ─────────────────────────────────────────────────────────────────────────────

function circleShape(t: number): Point2D {
  const angle = -Math.PI / 2 + t * 2 * Math.PI
  return [Math.cos(angle) * 0.24, Math.sin(angle) * 0.24]
}

/** Turns a polygon's vertex list into an arc-length-parameterised point-on-perimeter function, so `t` in [0,1) moves at a constant visual speed regardless of side lengths. */
function perimeterSampler(vertices: Point2D[]): (t: number) => Point2D {
  const count = vertices.length
  const segmentLengths: number[] = []
  let total = 0
  for (let i = 0; i < count; i++) {
    const a = vertices[i]!
    const b = vertices[(i + 1) % count]!
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    segmentLengths.push(len)
    total += len
  }
  return (t: number): Point2D => {
    let distance = fract(t) * total
    let i = 0
    while (i < count - 1 && distance > segmentLengths[i]!) {
      distance -= segmentLengths[i]!
      i++
    }
    const a = vertices[i]!
    const b = vertices[(i + 1) % count]!
    const segLength = segmentLengths[i]!
    const frac = segLength ? Math.min(1, distance / segLength) : 0
    return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac]
  }
}

/**
 * Traces a rounded-corner version of a polygon's outline as a dense point
 * list (straight edges, each corner replaced by a quadratic-bezier fillet),
 * ready to hand to `perimeterSampler`. `cornerRadius` is in the same
 * normalized units as the vertices; it's clamped per-corner so fillets on
 * short edges never overlap.
 */
function roundedPolygonOutline(vertices: Point2D[], cornerRadius: number, cornerSamples = 10): Point2D[] {
  const count = vertices.length
  const edgeDir: Point2D[] = []
  const edgeLen: number[] = []
  for (let i = 0; i < count; i++) {
    const a = vertices[i]!
    const b = vertices[(i + 1) % count]!
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy) || 1
    edgeDir.push([dx / len, dy / len])
    edgeLen.push(len)
  }

  const tangentIn: Point2D[] = []
  const tangentOut: Point2D[] = []
  for (let i = 0; i < count; i++) {
    const v = vertices[i]!
    const incoming = edgeDir[(i - 1 + count) % count]!
    const outgoing = edgeDir[i]!
    const maxTangent = Math.min(edgeLen[(i - 1 + count) % count]!, edgeLen[i]!) * 0.49
    const tangentLen = Math.min(maxTangent, cornerRadius)
    tangentIn.push([v[0] - incoming[0] * tangentLen, v[1] - incoming[1] * tangentLen])
    tangentOut.push([v[0] + outgoing[0] * tangentLen, v[1] + outgoing[1] * tangentLen])
  }

  const points: Point2D[] = []
  for (let i = 0; i < count; i++) {
    const v = vertices[i]!
    const t1 = tangentIn[i]!
    const t2 = tangentOut[i]!
    points.push(t1)
    for (let s = 1; s < cornerSamples; s++) {
      const t = s / cornerSamples
      const inv = 1 - t
      points.push([
        inv * inv * t1[0] + 2 * inv * t * v[0] + t * t * t2[0],
        inv * inv * t1[1] + 2 * inv * t * v[1] + t * t * t2[1],
      ])
    }
    points.push(t2)
  }
  return points
}

const triangleShape = perimeterSampler(roundedPolygonOutline([[0, -0.26], [0.24, 0.16], [-0.24, 0.16]], 0.035))
const squareShape = perimeterSampler(roundedPolygonOutline([[-0.22, -0.22], [0.22, -0.22], [0.22, 0.22], [-0.22, 0.22]], 0.03))
const MORPH_SHAPES: Array<(t: number) => Point2D> = [circleShape, triangleShape, squareShape]
const MORPH_HOLD = 1.4 // seconds spent settled on a shape before morphing
const MORPH_TRANSITION = 0.9 // seconds spent morphing into the next shape
const MORPH_CYCLE = MORPH_HOLD + MORPH_TRANSITION

function generateMorph(canvasSize: number, time: number, opts: OrbModeOptions, density: number): RawScene {
  const shapeCount = MORPH_SHAPES.length
  const cyclePos = time % (MORPH_CYCLE * shapeCount)
  const pinned = opts.shape != null && opts.shape >= 0 && opts.shape < shapeCount ? Math.floor(opts.shape) : -1
  const currentIndex = pinned >= 0 ? pinned : Math.floor(cyclePos / MORPH_CYCLE)
  const withinCycle = pinned >= 0 ? time % MORPH_CYCLE : cyclePos - currentIndex * MORPH_CYCLE
  const morphAmount = pinned >= 0 ? 0 : withinCycle > MORPH_HOLD ? smoothstep((withinCycle - MORPH_HOLD) / MORPH_TRANSITION) : 0
  const spread = opts.spread ?? 1
  const from = MORPH_SHAPES[currentIndex]!
  const to = pinned >= 0 ? from : MORPH_SHAPES[(currentIndex + 1) % shapeCount]!

  const sampleCount = 160
  const blended: Point2D[] = []
  for (let i = 0; i < sampleCount; i++) {
    const a = from(i / sampleCount)
    const b = to(i / sampleCount)
    blended.push([lerp(a[0], b[0], morphAmount) * spread, lerp(a[1], b[1], morphAmount) * spread])
  }

  const segLengths: number[] = []
  let total = 0
  for (let i = 0; i < sampleCount; i++) {
    const a = blended[i]!
    const b = blended[(i + 1) % sampleCount]!
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    segLengths.push(len)
    total += len
  }

  // A few concentric rows tracing the outline, radially aligned (each row
  // directly on top of the next, not staggered/interleaved) and packed
  // close together — both along the path and row-to-row.
  const dotCount = Math.max(6, Math.round(54 * (opts.iconD ?? 1) * density))
  // Same sub-linear size law as every other mode (radiusScaleFactor), not a
  // raw fraction of canvasSize — otherwise dots balloon at larger sizes
  // instead of staying proportional like the sphere modes.
  const dotRadius = (opts.rDot ?? 1.3) * radiusScaleFactor(canvasSize) * spread
  const pulse = 1 + 0.02 * Math.sin(withinCycle * 3.1)
  const center = canvasSize / 2
  const rows = Math.max(1, Math.round(opts.rows ?? 3))
  const rowGap = opts.rowGap ?? 0.065

  // Flat white — this shape is flat (z=0 for every dot) so there's no real
  // depth to shade by, and a fake travelling sheen wasn't wanted either.
  const dotFade = opts.dotFade ?? 0.08

  /** Point on the (already morph-blended) outline at arc-length fraction `t` (wraps at 1). */
  function pointAtFraction(t: number): Point2D {
    const target = fract(t) * total
    let covered = 0
    for (let s = 0; s < sampleCount; s++) {
      const segLength = segLengths[s]!
      if (covered + segLength >= target || s === sampleCount - 1) {
        const a = blended[s]!
        const b = blended[(s + 1) % sampleCount]!
        const frac = segLength ? Math.min(1, (target - covered) / segLength) : 0
        return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac]
      }
      covered += segLength
    }
    return blended[0]!
  }

  const dots: OrbDot[] = []
  for (let row = 0; row < rows; row++) {
    const rowOffset = 1 + (row - (rows - 1) / 2) * rowGap
    for (let i = 0; i < dotCount; i++) {
      const t = i / dotCount
      const [ox, oy] = pointAtFraction(t)
      const px = ox * pulse * rowOffset
      const py = oy * pulse * rowOffset
      dots.push({
        x: center + px * canvasSize,
        y: center + py * canvasSize,
        z: 0,
        radius: dotRadius,
        fade: dotFade,
        alpha: 1,
      })
    }
  }
  return { dots, lines: [] }
}

// ─────────────────────────────────────────────────────────────────────────────
// Mode: pulse (state "thinking") — a single ring of dots, its boundary
// wobbling gently and breathing in and out. The other 2D (non-sphere) mode,
// designed to stay legible even drawn very small (a compact "thinking" cue
// next to a text label, rather than a full loader).
// ─────────────────────────────────────────────────────────────────────────────

function generatePulse(canvasSize: number, time: number, opts: OrbModeOptions, density: number): RawScene {
  const center = canvasSize / 2
  const ringRadius = canvasSize * (opts.radius ?? 0.34)
  const radiusScale = radiusScaleFactor(canvasSize)
  const tickCount = scaleCount(opts.dashN ?? 64, density)
  const lineWidth = (opts.lineW ?? 1.4) * radiusScale
  // Each tick's resting (flat, lying-down) length, as a fraction of the ring
  // radius — packed close together (high tickCount) rather than a row of dots.
  const bandThickness = opts.bandThickness ?? 0.22
  // Grey at both ends, bright in the middle — full opacity throughout
  // (unlike a fade-to-transparent gradient, which tapers the stroke into a
  // point). Just enough of a shading cue to read each tick as having two
  // (symmetric) ends rather than reading as a flat, directionless bar. It
  // does not animate; all the motion comes from the tick's length changing.
  const endFade = opts.endFade ?? 0.42
  const midFade = opts.midFade ?? 0.1

  // The ring breathes organically rather than a single spot circulating —
  // three sine harmonics at different frequencies/speeds/directions
  // (the same trick composing/ribbon uses for its wobble) so several bumps
  // rise and fall around the loop at once, constantly reshuffling, instead
  // of one crest orbiting like a lap timer. Wherever a bump currently peaks,
  // that tick's outer tip pulls inward and foreshortens — as if hinged at
  // its base and tilting up out of the page, viewed from directly above —
  // settling back down flat (full length) as the bump passes. Unlike a
  // clamped wave (which sits dead-still at rest and pops the instant it
  // crosses a threshold), this is smooth and continuous everywhere, all the
  // time — every tick is always gently in motion, just by varying amounts.
  const waveSpeed = opts.waveSpeed ?? 1.5

  const rInner = ringRadius * (1 - bandThickness / 2)
  const rOuter = ringRadius * (1 + bandThickness / 2)
  // Half the band, as a fraction of each end's own radius — used below to
  // move both ends by an equal *percentage* of themselves, not an equal
  // number of pixels (the inner radius is smaller, so an equal pixel
  // movement is a visibly bigger fraction of it than of the outer radius,
  // which reads as lopsided even though the two numbers matched).
  const shrink = bandThickness / 2

  const lines: OrbLine[] = []
  for (let i = 0; i < tickCount; i++) {
    const angle = (i / tickCount) * 2 * Math.PI

    const wave = 0.55 * Math.sin(angle * 3 - time * 1.3 * waveSpeed)
      + 0.3 * Math.sin(angle * 5 + time * 0.85 * waveSpeed + 1.7)
      + 0.15 * Math.sin(angle * 7 - time * 0.55 * waveSpeed + 0.4)
    // Smooth 0..1 remap with no clamping. A mild curve, not a steep one —
    // a high exponent here spends most of the cycle barely moving and then
    // rushes through the peak, which reads as a pop rather than fluent motion.
    const standAmount = ((wave + 1) / 2) ** 1.3

    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    // Both ends converge toward the same point as it stands up — not just
    // the outer tip sliding in while the base stays pinned.
    const innerRadius = rInner * (1 + standAmount * shrink)
    const outerRadius = rOuter * (1 - standAmount * shrink)
    lines.push({
      x1: center + cos * innerRadius,
      y1: center + sin * innerRadius,
      x2: center + cos * outerRadius,
      y2: center + sin * outerRadius,
      width: Math.max(0.6, lineWidth * (1 + standAmount * 0.8)),
      fade: endFade,
      alpha: 1,
      fadeMid: midFade,
      alphaMid: 1,
      fade2: endFade,
      alpha2: 1,
    })
  }
  return { dots: [], lines }
}

// ─────────────────────────────────────────────────────────────────────────────
// Mode: plan (state "planning") — the same sparse Fibonacci-sphere dot cloud
// and connecting lines as "web"/connecting, but tumbling the way
// "ribbon"/composing moves — a roll+tilt orientation that leans and turns —
// instead of connecting's per-node noise jitter and single-axis spin. Nodes
// are rigid relative to each other; the whole cloud tumbles as one piece.
// ─────────────────────────────────────────────────────────────────────────────

function generatePlan(canvasSize: number, time: number, opts: OrbModeOptions, density: number): RawScene {
  const center = canvasSize / 2
  const spread = opts.spread ?? 1
  const sphereRadius = canvasSize * 0.4 * spread
  const radiusScale = radiusScaleFactor(canvasSize)
  const nodeCount = scaleCount(opts.nodeN ?? 30, density)
  const linkThreshold = opts.thr ?? 0.72
  const nodeR = opts.nodeR ?? 1.4
  const nodeRDepth = opts.nodeRDepth ?? 1.8
  const lineWidth = opts.lineW ?? 0.8
  const spin = opts.spin ?? 1
  const wobMul = opts.wobMul ?? 0.4

  // The same tumbling (roll + tilt) orientation ribbon/composing builds for
  // its loop — used here as a full 3D rotation applied to every node instead
  // of a single-axis spin, so the whole cloud leans and turns like it's
  // caught in a breeze rather than spinning on a fixed rotisserie.
  const roll = time * 0.24 * spin
  const tilt = 0.55 + 0.3 * Math.sin(time * 0.18) * spin
  const axisX = Math.cos(roll)
  const axisY = 0
  const axisZ = Math.sin(roll)
  const tiltX = -axisZ * Math.sin(tilt)
  const tiltY = Math.cos(tilt)
  const tiltZ = axisX * Math.sin(tilt)
  const crossX = axisY * tiltZ - axisZ * tiltY
  const crossY = axisZ * tiltX - axisX * tiltZ
  const crossZ = axisX * tiltY - axisY * tiltX
  const rotate = (p: Point3D): Point3D => [
    p[0] * axisX + p[1] * tiltX + p[2] * crossX,
    p[0] * axisY + p[1] * tiltY + p[2] * crossY,
    p[0] * axisZ + p[1] * tiltZ + p[2] * crossZ,
  ]

  // Fixed relative to each other — no per-node jitter — the tumble above
  // moves the whole cloud, and this breathing wobble (the same travelling
  // ripple ribbon/composing applies along its loop, adapted to a sphere:
  // driven by each node's own longitude, not its index) bulges each node
  // in and out along its own radial direction, so patches of the surface
  // rise and settle like composing's edges rather than staying rigid.
  const nodes: Point3D[] = []
  for (let i = 0; i < nodeCount; i++) nodes.push(fibonacciSpherePoint(i, nodeCount))

  function breathe(p: Point3D): { point: Point3D; mag: number } {
    const theta = Math.atan2(p[2], p[0])
    const mag = 1 + (0.16 * Math.sin(theta * 3 - time * 1.7) + 0.07 * Math.sin(theta * 5 + time * 1.1)) * wobMul
    return { point: [p[0] * mag, p[1] * mag, p[2] * mag], mag }
  }

  const lines: OrbLine[] = []
  for (let i = 0; i < nodeCount; i++) {
    const a = nodes[i]!
    for (let j = i + 1; j < nodeCount; j++) {
      const b = nodes[j]!
      const dx = a[0] - b[0]
      const dy = a[1] - b[1]
      const dz = a[2] - b[2]
      // Topology (which pairs get a line) is decided on the rest positions,
      // so connections stay stable while the endpoints themselves breathe.
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (dist >= linkThreshold) continue
      const ba = breathe(a)
      const bb = breathe(b)
      const [rx1, ry1, rz1] = rotate(ba.point)
      const [rx2, ry2, rz2] = rotate(bb.point)
      const front = ((rz1 / ba.mag + rz2 / bb.mag) / 2 + 1) / 2
      lines.push({
        x1: center + rx1 * sphereRadius,
        y1: center - ry1 * sphereRadius,
        x2: center + rx2 * sphereRadius,
        y2: center - ry2 * sphereRadius,
        fade: 0.42,
        alpha: (1 - dist / linkThreshold) * (0.3 + 0.55 * front),
        width: Math.max(0.6, lineWidth * radiusScale),
      })
    }
  }

  const dots: OrbDot[] = []
  nodes.forEach((p, i) => {
    const { point, mag } = breathe(p)
    const [rx, ry, rz] = rotate(point)
    const front = (rz / mag + 1) / 2
    const pulse = 1 + 0.25 * Math.sin(time * 1.4 + i * 2.7)
    dots.push({
      x: center + rx * sphereRadius,
      y: center - ry * sphereRadius,
      z: rz,
      radius: (nodeR + nodeRDepth * front) * pulse * radiusScale,
      fade: 0.55 - 0.45 * front,
      alpha: 1,
    })
  })

  return { dots, lines }
}

// ─────────────────────────────────────────────────────────────────────────────
// Mode: cloth (state "flowing") — a pinched, ribbon-like silhouette that both
// undulates along its length AND slowly rotates around its own horizontal
// (long) axis as it does, like a piece of silk flapping and turning — the
// rotation is what actually gives it depth (the two faces catching light
// differently, foreshortening as it turns edge-on) rather than a flat wavy
// outline. The only mode with two entirely different renderers for the same
// underlying motion: `opts.smooth` (default on) paints one soft, blurred,
// glowing shape (an OrbSurface — no dots at all); turning it off instead
// fills the same silhouette with a woven texture of small dots (multiple
// lanes across the cross-section), in the same spirit as composing/
// breathing's dot texture.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The silhouette's local shape at horizontal position `xFrac` (-1..1, pinched
 * to a point at ±1): how far open it is, its centreline offset, its
 * (un-rotated) half-thickness, and its rotation angle around the long axis —
 * all here so both renderers below stay in sync. Uses `xFrac * xFrac` rather
 * than `abs(xFrac)` for the envelope — `abs` has a kink in its derivative at
 * the centre, which visibly creases the shape right where it's widest.
 */
function clothProfile(xFrac: number, time: number, opts: OrbModeOptions): { env: number; center: number; half: number; phi: number } {
  const tipSharpness = opts.tipSharpness ?? 0.6
  const waveAmp = opts.wave ?? 0.35
  const thickness = opts.thickness ?? 0.26
  // A continuously increasing angle (time, plus a spatial gradient across
  // the length) rather than a sine — sin() oscillates back and forth
  // instead of spinning all the way around, which read as "half a turn,
  // then reverse" rather than a real roll.
  const rotSpeed = opts.rotSpeed ?? 1.2
  const twist = opts.twist ?? 1.6
  const env = Math.max(0, 1 - xFrac * xFrac) ** tipSharpness
  const center = env * waveAmp * (
    0.6 * Math.sin(xFrac * 3.1 + time * 0.9)
    + 0.4 * Math.sin(xFrac * 1.7 - time * 0.55 + 1.1)
  )
  const half = Math.max(0.015, env * thickness)
  const phi = time * rotSpeed + xFrac * twist
  return { env, center, half, phi }
}

function generateCloth(canvasSize: number, time: number, opts: OrbModeOptions, density: number): RawScene {
  const centerX = canvasSize / 2
  const centerY = canvasSize / 2
  const halfWidth = canvasSize * (opts.width ?? 0.42)
  const radiusScale = radiusScaleFactor(canvasSize)
  const smooth = (opts.smooth ?? 1) > 0

  if (smooth) {
    const sampleCount = Math.max(12, Math.round(48 * density))
    const points: Array<[number, number]> = []
    for (let i = 0; i <= sampleCount; i++) {
      const xFrac = -1 + (2 * i) / sampleCount
      const { center, half, phi } = clothProfile(xFrac, time, opts)
      // Foreshortened by rotation, not a separate thickness wave — this is
      // the "turning" itself, visible as the ribbon narrowing toward edge-on.
      const visualHalf = half * Math.abs(Math.cos(phi))
      const x = centerX + xFrac * halfWidth
      points.push([x, centerY + (center - visualHalf) * halfWidth])
    }
    for (let i = sampleCount; i >= 0; i--) {
      const xFrac = -1 + (2 * i) / sampleCount
      const { center, half, phi } = clothProfile(xFrac, time, opts)
      const visualHalf = half * Math.abs(Math.cos(phi))
      points.push([centerX + xFrac * halfWidth, centerY + (center + visualHalf) * halfWidth])
    }

    // A few soft "thread" lines running through the cross-section, at
    // different offsets — not a crisp centreline stroke on top, these get
    // painted inside the same blur pass as the core fill, so they read as
    // brighter veins within the glow rather than a drawn outline/seam.
    const laneOffsets = opts.streakLanes === 0 ? [] : [-0.45, 0, 0.45]
    const streakWidth = (opts.streakW ?? 1.6) * radiusScale
    const streak: OrbLine[] = []
    for (const s of laneOffsets) {
      let prev: [number, number, number] | null = null
      for (let i = 0; i <= sampleCount; i++) {
        const xFrac = -1 + (2 * i) / sampleCount
        const { env, center, half, phi } = clothProfile(xFrac, time, opts)
        const yRot = s * half * Math.cos(phi)
        const x = centerX + xFrac * halfWidth
        const y = centerY + (center + yRot) * halfWidth
        // Brighter right as this thread rotates through edge-on — like a
        // glint catching a turning reflective strand — and fading out near the tips.
        const weight = Math.min(1, env * 3.5) * (0.7 + 0.3 * Math.abs(Math.sin(phi)))
        if (prev && Math.min(prev[2], weight) > 0.04) {
          streak.push({ x1: prev[0], y1: prev[1], x2: x, y2: y, width: streakWidth, fade: 0, alpha: (prev[2] + weight) / 2 })
        }
        prev = [x, y, weight]
      }
    }

    // No crisp rim stroke — that reads as a drawn outline (a seam on cloth)
    // rather than a light source. The glow/core fills (and the soft threads
    // above) alone define the shape, the way an actual glow has no hard edge.
    const surface: OrbSurface = {
      points,
      tipLeftX: centerX - halfWidth,
      tipRightX: centerX + halfWidth,
      glowBlurPx: canvasSize * (opts.glowBlur ?? 0.05),
      glowFade: opts.glowFade ?? 0.42,
      glowAlpha: opts.glowAlpha ?? 0.45,
      coreBlurPx: canvasSize * (opts.coreBlur ?? 0.02),
      coreFade: opts.coreFade ?? 0.24,
      coreAlpha: opts.coreAlpha ?? 0.75,
      streak,
      streakBlurPx: canvasSize * (opts.streakBlur ?? 0.017),
      rimFade: 0,
      rimAlpha: 0,
      rimWidth: 0,
    }
    return { dots: [], lines: [], surface }
  }

  // Dot-texture variant: several lanes across the cross-section, rotated the
  // same way as the smooth surface above — real depth (front/back shading)
  // from the rotation, not a fake fixed tube-shading curve. Also breathes —
  // a travelling wave (two more sine harmonics, same trick as everywhere
  // else in this file) pulses the cross-section's thickness in and out along
  // the length, so it's not just a rigid surface undulating and spinning.
  const lanes = Math.max(1, Math.round(opts.lanes ?? 7))
  const dotsPerRow = Math.max(6, Math.round(56 * density))
  const rBase = opts.rBase ?? 0.6
  const rDepth = opts.rDepth ?? 1.6
  const inkFar = opts.inkFar ?? 0.6
  const inkSpan = opts.inkSpan ?? 0.5
  const dots: OrbDot[] = []
  for (let lane = 0; lane < lanes; lane++) {
    const s = lanes === 1 ? 0 : -1 + (2 * lane) / (lanes - 1)
    for (let i = 0; i <= dotsPerRow; i++) {
      const xFrac = -1 + (2 * i) / dotsPerRow
      const { env, center, half, phi } = clothProfile(xFrac, time, opts)
      const yLocal = s * half
      const yRot = yLocal * Math.cos(phi)
      const zRot = yLocal * Math.sin(phi)
      const front = half > 1e-6 ? (zRot / half + 1) / 2 : 0.5
      dots.push({
        x: centerX + xFrac * halfWidth,
        y: centerY + (center + yRot) * halfWidth,
        z: zRot,
        radius: (rBase + rDepth * front) * radiusScale,
        fade: inkFar - inkSpan * front,
        alpha: Math.min(1, env * 4),
      })
    }
  }
  return { dots, lines: [] }
}

// ─────────────────────────────────────────────────────────────────────────────
// Assembly: state → mode mapping, per-mode defaults, sort/cull, colour, draw
// ─────────────────────────────────────────────────────────────────────────────

const STATE_TO_MODE: Record<OrbState, OrbMode> = {
  working: 'orbits',
  searching: 'globe',
  solving: 'rubik',
  listening: 'wave',
  connecting: 'web',
  weaving: 'braid',
  composing: 'ribbon',
  breathing: 'ring',
  shaping: 'morph',
  thinking: 'pulse',
  planning: 'plan',
  flowing: 'cloth',
  twisting: 'twist',
}

const STATE_LABEL: Record<OrbState, string> = {
  working: 'Working…',
  searching: 'Searching…',
  solving: 'Solving…',
  listening: 'Listening…',
  connecting: 'Connecting…',
  weaving: 'Weaving…',
  composing: 'Composing…',
  breathing: 'Focusing…',
  shaping: 'Shaping…',
  thinking: 'Thinking…',
  planning: 'Planning…',
  flowing: 'Flowing…',
  twisting: 'Twisting…',
}

/** Base rotation speed per mode, so every mode feels part of one family regardless of how busy its geometry is. The `speed` option multiplies this. */
const MODE_BASE_SPEED: Record<OrbMode, number> = {
  orbits: 1.9,
  globe: 2,
  rubik: 1.85,
  wave: 4.2,
  web: 3.4,
  braid: 1.7,
  ribbon: 2.4,
  ring: 3.3,
  morph: 2.2,
  pulse: 3.3,
  plan: 2.4,
  cloth: 1.7,
  twist: 1.7,
}

const MODE_MIN_RADIUS: Partial<Record<OrbMode, number>> = { morph: 0.25 }

const MODE_DEFAULT_OPTIONS: Record<OrbMode, OrbModeOptions> = {
  orbits: {},
  globe: { scanMul: 4.2, dimBase: 0.45 },
  rubik: {},
  wave: {},
  web: {},
  braid: {},
  ribbon: { bandMul: 3.9 },
  ring: { ghostN: 0, bandMul: 3.6, wobMul: 0.45 },
  morph: { spread: 1.45 },
  pulse: {},
  plan: {},
  cloth: {},
  twist: {},
}

const MODE_GENERATORS: Record<OrbMode, ModeGenerator> = {
  orbits: generateOrbits,
  globe: generateGlobe,
  rubik: generateRubik,
  wave: generateWave,
  web: generateWeb,
  braid: generateBraid,
  ribbon: (size, time, opts, density) => generateRibbonOrRing(size, time, opts, density, false),
  ring: (size, time, opts, density) => generateRibbonOrRing(size, time, opts, density, true),
  morph: generateMorph,
  pulse: generatePulse,
  plan: generatePlan,
  cloth: generateCloth,
  // Same generator as "cloth" — just defaults to the dot-texture renderer
  // (smooth: 0) instead of the glow surface, unless the caller overrides it.
  twist: (size, time, opts, density) => generateCloth(size, time, { ...opts, smooth: opts.smooth ?? 0 }, density),
}

/** Drops near-invisible dots/lines, clamps a minimum radius, applies the user-facing size multiplier, and sorts back-to-front for correct overlap. */
function finalizeScene(raw: RawScene, minRadius: number, sizeMultiplier: number): OrbScene {
  const dots: OrbDot[] = []
  for (const dot of raw.dots) {
    if (dot.alpha < 0.02) continue
    dots.push({ ...dot, radius: Math.max(minRadius, dot.radius * sizeMultiplier) })
  }
  dots.sort((a, b) => a.z - b.z)
  const lines = raw.lines
    .filter(line => line.alpha >= 0.02)
    .map(line => ({ ...line, width: line.width * sizeMultiplier }))
  const surface = raw.surface && {
    ...raw.surface,
    glowBlurPx: raw.surface.glowBlurPx * sizeMultiplier,
    coreBlurPx: raw.surface.coreBlurPx * sizeMultiplier,
    streakBlurPx: raw.surface.streakBlurPx * sizeMultiplier,
    rimWidth: raw.surface.rimWidth * sizeMultiplier,
    streak: raw.surface.streak.map(line => ({ ...line, width: line.width * sizeMultiplier })),
  }
  return { dots, lines, surface }
}

interface RgbColor { r: number; g: number; b: number }

/** Parses a `#rgb`/`#rrggbb` hex string or an `rgb()`/`rgba()` string. Returns undefined for anything else (falls back to grayscale). */
function parseColor(input?: string | null): RgbColor | undefined {
  if (!input) return undefined
  const hex = input.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (hex) {
    let h = hex[1]!
    if (h.length === 3) h = h.split('').map(c => c + c).join('')
    const n = parseInt(h, 16)
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
  }
  const rgb = input.trim().match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i)
  if (rgb) return { r: Number(rgb[1]!), g: Number(rgb[2]!), b: Number(rgb[3]!) }
  return undefined
}

/** Mixes `fade` (0 = crisp foreground, 1 = faded into the background) into a CSS rgba() string, toward black on a dark background or white on a light one. */
function resolveColor(fade: number, alpha: number, dark: boolean, color?: RgbColor): string {
  const background = dark ? 0 : 255
  const foreground = dark ? 255 : 0
  const mix = (fg: number) => Math.round(fg + (background - fg) * Math.min(1, Math.max(0, fade)))
  if (!color) {
    const v = mix(foreground)
    return `rgba(${v},${v},${v},${alpha})`
  }
  return `rgba(${mix(color.r)},${mix(color.g)},${mix(color.b)},${alpha})`
}

/** Groups consecutive lines that share an endpoint into continuous left-to-right threads. */
function joinSegments(lines: OrbLine[]): OrbLine[][] {
  const threads: OrbLine[][] = []
  let previous: OrbLine | undefined
  for (const line of lines) {
    if (previous && previous.x2 === line.x1 && previous.y2 === line.y1) threads[threads.length - 1]!.push(line)
    else threads.push([line])
    previous = line
  }
  return threads
}

let shadeCache: { key: string; shades: string[] } | undefined

/**
 * 256 opaque foreground→background colours, indexed by `fade * 255`. Dots
 * number in the thousands per frame, and building + parsing an rgba() string
 * for each one dominated paint time — they look their colour up here and
 * carry alpha separately via `globalAlpha`.
 */
function getShades(dark: boolean, color?: RgbColor): string[] {
  const key = `${dark}|${color ? `${color.r},${color.g},${color.b}` : ''}`
  if (shadeCache?.key !== key) {
    shadeCache = { key, shades: Array.from({ length: 256 }, (_, i) => resolveColor(i / 255, 1, dark, color)) }
  }
  return shadeCache.shades
}

/** Fills the closed `points` polygon, blurred, twice (a soft wide glow, then a tighter brighter core), then strokes the centre streak and the crisp rim on top. */
function paintSurface(ctx: CanvasRenderingContext2D, surface: OrbSurface, dark: boolean, color?: RgbColor): void {
  if (surface.points.length < 3) return
  const path = new Path2D()
  const [firstX, firstY] = surface.points[0]!
  path.moveTo(firstX, firstY)
  for (let i = 1; i < surface.points.length; i++) {
    const [x, y] = surface.points[i]!
    path.lineTo(x, y)
  }
  path.closePath()

  // Brightest at the horizontal centre, fading to fully transparent right at
  // the tips — so blurring the fill never visibly bleeds past the shape's
  // own left/right extent, unlike a flat fill (which blur would smear
  // outward from evenly, including past the pinched ends).
  const glowIn = ctx.createLinearGradient(surface.tipLeftX, 0, surface.tipRightX, 0)
  glowIn.addColorStop(0, resolveColor(surface.glowFade, 0, dark, color))
  glowIn.addColorStop(0.5, resolveColor(surface.glowFade, surface.glowAlpha, dark, color))
  glowIn.addColorStop(1, resolveColor(surface.glowFade, 0, dark, color))
  ctx.save()
  ctx.filter = `blur(${surface.glowBlurPx}px)`
  ctx.fillStyle = glowIn
  ctx.fill(path)
  ctx.restore()

  const coreIn = ctx.createLinearGradient(surface.tipLeftX, 0, surface.tipRightX, 0)
  coreIn.addColorStop(0, resolveColor(surface.coreFade, 0, dark, color))
  coreIn.addColorStop(0.5, resolveColor(surface.coreFade, surface.coreAlpha, dark, color))
  coreIn.addColorStop(1, resolveColor(surface.coreFade, 0, dark, color))
  ctx.save()
  ctx.filter = `blur(${surface.coreBlurPx}px)`
  ctx.fillStyle = coreIn
  ctx.fill(path)
  ctx.restore()

  // Their own (smaller) blur pass, not the core's — sharing the core's blur
  // washed them out to invisible; a tighter radius keeps them soft but
  // still readable as distinct brighter veins rather than a crisp line.
  if (surface.streak.length > 0) {
    ctx.save()
    ctx.filter = `blur(${surface.streakBlurPx}px)`
    // One stroke per thread, not per segment: every stroke() under a filter
    // is its own blur pass, and ~130 of them a frame cost more than all the
    // other orbs together. The per-segment alpha becomes a gradient along x.
    for (const thread of joinSegments(surface.streak)) {
      const first = thread[0]!
      const last = thread[thread.length - 1]!
      const span = last.x2 - first.x1
      const gradient = ctx.createLinearGradient(first.x1, 0, last.x2, 0)
      ctx.beginPath()
      ctx.moveTo(first.x1, first.y1)
      for (const line of thread) {
        const middle = span > 0 ? ((line.x1 + line.x2) / 2 - first.x1) / span : 0
        gradient.addColorStop(Math.min(1, Math.max(0, middle)), resolveColor(line.fade, line.alpha, dark, color))
        ctx.lineTo(line.x2, line.y2)
      }
      ctx.strokeStyle = gradient
      ctx.lineWidth = first.width
      ctx.stroke()
    }
    ctx.restore()
  }

  if (surface.rimAlpha > 0.01) {
    ctx.strokeStyle = resolveColor(surface.rimFade, surface.rimAlpha, dark, color)
    ctx.lineWidth = surface.rimWidth
    ctx.stroke(path)
  }
}

function paintScene(ctx: CanvasRenderingContext2D, scene: OrbScene, dark: boolean, color?: RgbColor): void {
  if (scene.surface) paintSurface(ctx, scene.surface, dark, color)
  for (const line of scene.lines) {
    if (line.fade2 != null) {
      const gradient = ctx.createLinearGradient(line.x1, line.y1, line.x2, line.y2)
      gradient.addColorStop(0, resolveColor(line.fade, line.alpha, dark, color))
      if (line.fadeMid != null) {
        gradient.addColorStop(0.5, resolveColor(line.fadeMid, line.alphaMid ?? line.alpha, dark, color))
      }
      gradient.addColorStop(1, resolveColor(line.fade2, line.alpha2 ?? line.alpha, dark, color))
      ctx.strokeStyle = gradient
    } else {
      ctx.strokeStyle = resolveColor(line.fade, line.alpha, dark, color)
    }
    ctx.lineWidth = line.width
    ctx.beginPath()
    ctx.moveTo(line.x1, line.y1)
    ctx.lineTo(line.x2, line.y2)
    ctx.stroke()
  }
  if (scene.dots.length === 0) return
  const shades = getShades(dark, color)
  let lastShade = -1
  for (const dot of scene.dots) {
    const shade = Math.round(Math.min(1, Math.max(0, dot.fade)) * 255)
    if (shade !== lastShade) {
      ctx.fillStyle = shades[shade]!
      lastShade = shade
    }
    ctx.globalAlpha = Math.min(1, dot.alpha)
    ctx.beginPath()
    ctx.arc(dot.x, dot.y, dot.radius, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

/** All thirteen states, in a sensible display order — handy for building a picker UI. */
export const ORB_STATES: readonly OrbState[] = [
  'working', 'searching', 'solving', 'listening', 'connecting', 'weaving', 'composing', 'breathing', 'shaping', 'thinking', 'planning', 'flowing', 'twisting',
]

/** The human-readable label for a state (e.g. for an `aria-label` or an adjacent text pill), matching what the reference design used ("breathing" reads as "Thinking…"). */
export function orbStateLabel(state: OrbState): string {
  return STATE_LABEL[state]
}

export interface ThinkingOrbOptions {
  state?: OrbState
  /** Logical (CSS pixel) size of the square canvas. Default 64. */
  size?: number
  /** Elapsed seconds — drive this from your own clock (e.g. rAF time / 1000). Default 0. */
  time?: number
  /** Multiplies the mode's base rotation speed. Default 1. */
  speed?: number
  /** true = dots read as bright-on-dark (matches a dark pill/background); false = dark-on-light. Default true. */
  dark?: boolean
  /** CSS colour (`#rrggbb` or `rgb()`/`rgba()`); omit for plain grayscale. */
  color?: string | null
  /** Multiplies dot/segment counts. Default 1. */
  dotDensity?: number
  /** Multiplies dot radius and line width. Default 1. */
  dotSize?: number
  /** Advanced per-mode overrides, merged over that mode's defaults — see the generator functions above for available keys per mode. */
  modeOptions?: OrbModeOptions
}

/** Runs the geometry for one frame without touching a canvas — useful for testing or for rendering the dots yourself (SVG, WebGL, …). */
export function generateOrbScene(options: ThinkingOrbOptions = {}): OrbScene {
  const {
    state = 'working',
    size = 64,
    time = 0,
    speed = 1,
    dotDensity = 1,
    dotSize = 1,
    modeOptions,
  } = options
  const mode = STATE_TO_MODE[state]
  const opts = modeOptions ? { ...MODE_DEFAULT_OPTIONS[mode], ...modeOptions } : MODE_DEFAULT_OPTIONS[mode]
  const effectiveTime = time * MODE_BASE_SPEED[mode] * Math.max(0, speed)
  const density = Math.max(0.1, dotDensity)
  const raw = MODE_GENERATORS[mode](size, effectiveTime, opts, density)
  return finalizeScene(raw, MODE_MIN_RADIUS[mode] ?? 0.3, Math.max(0.1, dotSize))
}

/** Clears the canvas and paints one frame. Call this once per animation frame with a fresh `time`. */
export function drawOrbFrame(ctx: CanvasRenderingContext2D, options: ThinkingOrbOptions = {}): void {
  const size = options.size ?? 64
  const scene = generateOrbScene(options)
  ctx.clearRect(0, 0, size, size)
  paintScene(ctx, scene, options.dark ?? true, parseColor(options.color))
}
