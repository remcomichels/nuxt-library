<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { easeOut, formatCompact, formatNumber, labelWidth } from '../_shared/chart'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { cameraOf, HALF_HEIGHT, HALF_WIDTH, landAt, LANDS, onMap, pathPen, placeAt, pointAt, projectWorld, ratioOf, shortest, traceBorders, traceGraticule, traceLand, traceSea } from './geo'
import type { Camera, Place } from './geo'
import { limitsOf, stepOf } from './steps'

const props = withDefaults(defineProps<{
  /** One object per country: its ISO 3166 alpha-3 code, such as { country: 'NLD', value: 12 }. */
  data: Array<{ country: string, value: number | null, label?: string }>
  /** What the chart shows, for screen readers. */
  label: string
  view?: 'globe' | 'map'
  /** Degrees the globe turns per second. Negative turns the other way. */
  spin?: number
  /** Degrees the axis leans to the right. */
  tilt?: number
  /** The code of a country, or [longitude, latitude]. The highest value by default. */
  center?: string | [longitude: number, latitude: number]
  zoom?: boolean
  graticule?: boolean
  atmosphere?: boolean
  /** Dots with a name. With a value, the dot gets larger. */
  places?: Array<{ name: string, at: [longitude: number, latitude: number], value?: number | null }>
  steps?: number
  split?: 'even' | 'count'
  noData?: string
  height?: number
  legend?: boolean
  /** Shows a placeholder instead of the chart. When it turns off, the entrance plays. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  view: 'globe', spin: 4, tilt: 12, center: '', zoom: false, graticule: true, atmosphere: true, places: () => [], steps: 5, split: 'even',
  noData: 'No data', height: 560, legend: true, loading: false, duration: 2.4, start: 85, format: undefined,
})

type Rgba = [number, number, number, number]
const LEGEND = 60
const MAX_ZOOM = 6
/** Pixels the mouse moves before it is a drag. */
const DRAG = 4
const RADIANS = Math.PI / 180
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const smooth = (t: number) => t * t * (3 - 2 * t)

const root = useTemplateRef<HTMLElement>('root')
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const { add } = useRaf()
const { reduced } = useReducedMotion()

const width = ref(640)
const focused = ref<number | null>(null)
// By name: the order changes with the data, the part under the mouse doesn't.
const activeKey = ref<string | null>(null)
/** The drawing on the server makes way for the canvas. */
const ready = ref(false)
const dragging = ref(false)
/** 0 is the globe, 1 the map, at a steady speed. */
const unfolded = ref(props.view === 'map' ? 1 : 0)
const zoomed = ref(1)

// The picture is as high as it needs, so a flat map on a phone has no empty space around it.
const ratio = computed(() => ratioOf(smooth(unfolded.value)))
const below = computed(() => props.legend ? LEGEND : 0)
const picture = computed(() => Math.max(40, Math.min(props.height - below.value, width.value / ratio.value)))

const rows = computed(() => new Map(props.data.map(row => [String(row.country).trim().toUpperCase(), row])))
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const valueOf = (code: string) => {
  const value = rows.value.get(code)?.value
  return isNumber(value) ? value : null
}
const limits = computed(() => limitsOf([...rows.value.keys()].map(valueOf).filter(value => value !== null), props.steps, props.split))
const count = computed(() => Math.max(0, limits.value.length - 1))

// Every country, with its number in LANDS. Then the dots.
interface Part { key: string, name: string, at: Place, value: number | null, step: number | null, land?: number, dot?: number }
const lands = computed<Part[]>(() => LANDS.map(({ code, name, middle }, land) => {
  const value = valueOf(code)
  return { key: code, name: rows.value.get(code)?.label ?? name, at: middle, value, step: value === null ? null : stepOf(limits.value, value), land }
}))
const dots = computed(() => {
  const list = props.places.filter(({ at }) => isNumber(at?.[0]) && isNumber(at?.[1]))
  const most = Math.max(...list.map(({ value }) => isNumber(value) ? Math.abs(value) : 0))
  return list.map(({ name, at, value }, dot) => ({
    key: `place ${dot} ${name}`, name, at, value: isNumber(value) ? value : null, step: null, dot,
    radius: isNumber(value) && most > 0 ? 3 + 5 * Math.sqrt(Math.abs(value) / most) : 4,
  }))
})
// From high to low, which is also the order of the arrow keys. Then the dots, and the countries without a value.
const known = computed(() => lands.value.filter(part => part.value !== null).sort((a, b) => b.value! - a.value!))
const parts = computed<Part[]>(() => [...known.value, ...dots.value, ...lands.value.filter(part => part.value === null)])
const active = computed<number | null>({
  get: () => {
    const i = parts.value.findIndex(({ key }) => key === activeKey.value)
    return i < 0 ? null : i
  },
  set: (i) => { activeKey.value = i === null ? null : parts.value[i]?.key ?? null },
})
const current = computed(() => active.value === null ? null : parts.value[active.value]!)

const middle = computed<Place>(() => {
  const { center } = props
  if (Array.isArray(center)) return isNumber(center[0]) && isNumber(center[1]) ? [center[0], center[1]] : [11, 20]
  const code = String(center ?? '').trim().toUpperCase()
  return LANDS.find(land => land.code === code)?.middle ?? known.value[0]?.at ?? [11, 20]
})
/** From too far north or south, a globe is hard to recognise. A place of your own choice is exact. */
const calm = ([lng, lat]: Place, most = 35): Place => [lng, clamp(lat, -most, most)]
const POLE = 80

// Where you look from. These change every frame, so Vue doesn't follow them.
type Glide = 'lng' | 'lat' | 'panX' | 'panY'
const [startLng, startLat] = calm(middle.value, props.center ? POLE : undefined)
const look: Record<Glide, number> = { lng: startLng, lat: startLat, panX: 0, panY: 0 }
const speed: Record<Glide, number> = { lng: 0, lat: 0, panX: 0, panY: 0 }
/** Where it is going. A key without a number only rolls out. */
let aim: Partial<Record<Glide, number>> = {}
let zoomNow = 1
let zoomAim = 1
/** The point that stays in its place while zooming the map. */
let anchor = { x: 0, y: 0 }
let spinning = 0
let entered = 1
/** From where the first countries get their colour. */
let origin: Place = [startLng, startLat]

function look3d(turnedAway = 0): Camera {
  return cameraOf({
    width: width.value, height: picture.value, lng: look.lng - turnedAway, lat: look.lat, tilt: props.tilt,
    unfold: smooth(unfolded.value), zoom: zoomNow, panX: look.panX, panY: look.panY, fill: props.atmosphere ? 0.92 : 0.98,
  })
}

const ACCENT = 'var(--remco-chart-1, #338ced)'
const SURFACE = 'var(--remco-chart-surface, Canvas)'
const LOW = `var(--remco-globe-chart-low, color-mix(in oklab, ${ACCENT} 62%, ${SURFACE}))`
const HIGH = `var(--remco-globe-chart-high, color-mix(in oklab, ${ACCENT} 45%, var(--remco-chart-ink, currentcolor)))`
const colors = computed(() => Object.fromEntries([
  ['--step-none', 'var(--remco-globe-chart-empty, color-mix(in srgb, currentcolor 16%, transparent))'],
  ...Array.from({ length: count.value }, (_, i) => [`--step-${i}`, `color-mix(in oklab, ${HIGH} ${Math.round(100 * i / Math.max(1, count.value - 1))}%, ${LOW})`]),
]))
const colorOf = (step: number | null) => `var(--step-${step ?? 'none'})`
const DOT = 'var(--remco-globe-chart-place, var(--remco-chart-2, #e76624))'
// A canvas doesn't know CSS variables. Hidden elements have these colours, and the browser works them out.
const probes = computed<Record<string, string>>(() => ({
  ...Object.fromEntries([null, ...Array.from({ length: count.value }, (_, i) => i)].map(step => [`${step}`, colorOf(step)])),
  sea: 'var(--remco-globe-chart-sea, color-mix(in srgb, currentcolor 5%, transparent))',
  line: 'var(--remco-globe-chart-line, color-mix(in srgb, currentcolor 11%, transparent))',
  edge: `var(--remco-globe-chart-edge, ${ACCENT})`,
  ink: 'currentcolor',
  surface: SURFACE,
  dot: DOT,
}))

const found: Record<string, Rgba> = {}
let font = 'sans-serif'
let brush: CanvasRenderingContext2D | null = null
/** Per country: the colour now and the colour it goes to. */
const now = new Float32Array(LANDS.length * 4)
const next = new Float32Array(LANDS.length * 4)
let gliding = false
/** The countries that share a colour, so they are filled together. */
let groups: Map<string, number[]> | null = null

function readColors(): void {
  const element = root.value
  if (!element) return
  brush ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  if (!brush) return
  for (const probe of element.querySelectorAll<HTMLElement>('.probes i')) {
    brush.clearRect(0, 0, 1, 1)
    brush.fillStyle = getComputedStyle(probe).backgroundColor
    brush.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = brush.getImageData(0, 0, 1, 1).data
    found[probe.dataset.color!] = [r!, g!, b!, a! / 255]
  }
  font = getComputedStyle(element).fontFamily
  aimColors()
}
const css = ([r, g, b, a]: Rgba, part = 1) => `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)} / ${Math.round(a * part * 1000) / 1000})`

function aimColors(): void {
  lands.value.forEach(({ step }, i) => {
    const color = found[`${step}`] ?? found.null ?? [128, 128, 128, 0.2]
    const isDimmed = focused.value !== null && focused.value !== (step ?? -1)
    for (let j = 0; j < 4; j++) next[i * 4 + j] = color[j]! * (j === 3 && isDimmed ? 0.22 : 1)
  })
  gliding = true
  if (reduced.value || !ready.value) settleColors()
  wake()
}
function settleColors(): void {
  now.set(next)
  gliding = false
  groups = null
}

/** The countries per colour. While they come in, each one starts out empty. */
function groupsOf(): Map<string, number[]> {
  if (groups) return groups
  const result = new Map<string, number[]>()
  const none = found.null ?? [128, 128, 128, 0.2]
  LANDS.forEach((land, i) => {
    const color = [...now.subarray(i * 4, i * 4 + 4)] as Rgba
    if (entered < 1) {
      const away = Math.acos(clamp(closeness(origin, land.middle), -1, 1)) / Math.PI
      const part = easeOut((entered - 0.12 - 0.55 * away) / 0.33)
      for (let j = 0; j < 4; j++) color[j] = none[j]! + (color[j]! - none[j]!) * part
    }
    const key = css(color)
    if (result.has(key)) result.get(key)!.push(i)
    else result.set(key, [i])
  })
  if (entered === 1 && !gliding) groups = result
  return result
}
/** 1 for the same place, -1 for the other side of the world. */
const closeness = ([a, b]: Place, [c, d]: Place) =>
  Math.sin(b * RADIANS) * Math.sin(d * RADIANS) + Math.cos(b * RADIANS) * Math.cos(d * RADIANS) * Math.cos((a - c) * RADIANS)

let camera = look3d()
let stopLoop: (() => void) | undefined
let visible = true
let cleanUp: (() => void) | undefined

/** Where the globe looked when it was last drawn. */
let drawnLng = Number.NaN
function draw(): void {
  const element = canvas.value
  const context = element?.getContext('2d')
  if (!element || !context || props.loading) return
  const density = clamp(window.devicePixelRatio || 1, 1, 2)
  const [w, h] = [Math.round(width.value * density), Math.round(picture.value * density)]
  // Setting a size empties the canvas and costs time, so only when it is different.
  if (element.width !== w) element.width = w
  if (element.height !== h) element.height = h
  context.setTransform(density, 0, 0, density, 0, 0)
  context.clearRect(0, 0, width.value, picture.value)
  if (entered === 0) return

  const away = props.view === 'globe' ? (1 - easeOut(entered)) * 130 : 0
  camera = look3d(away)
  drawnLng = look.lng
  projectWorld(camera)
  context.globalAlpha = Math.min(1, entered * 6)
  for (const [color, list] of groupsOf()) {
    context.fillStyle = color
    context.beginPath()
    for (const i of list) traceLand(context, LANDS[i]!, camera)
    context.fill('evenodd')
  }
  context.lineJoin = 'round'
  // Cut out of the colours, so there is real empty space between neighbours on any background.
  context.globalCompositeOperation = 'destination-out'
  context.strokeStyle = '#000'
  context.lineWidth = Math.min(1.2, 0.5 + camera.scale / 500)
  context.beginPath()
  traceBorders(context, camera)
  context.stroke()

  context.globalCompositeOperation = 'source-over'
  if (current.value?.land !== undefined) {
    context.strokeStyle = css(found.ink ?? [128, 128, 128, 1])
    context.lineWidth = 1.5
    context.beginPath()
    traceLand(context, LANDS[current.value.land]!, camera)
    context.stroke()
  }

  // From here on, everything goes behind the countries.
  context.globalCompositeOperation = 'destination-over'
  if (props.graticule) {
    context.strokeStyle = css(found.line ?? [128, 128, 128, 0.1])
    context.lineWidth = 1
    context.beginPath()
    traceGraticule(context, camera)
    context.stroke()
  }
  const round = 1 - Math.min(1, smooth(unfolded.value) * 4)
  const shine = props.atmosphere && round > 0
  const { x, y, scale } = camera
  const edge = found.edge ?? [128, 128, 128, 1]
  if (shine) {
    const inside = context.createRadialGradient(x, y, scale * 0.72, x, y, scale)
    inside.addColorStop(0, css(edge, 0))
    inside.addColorStop(0.6, css(edge, 0.05 * round))
    inside.addColorStop(1, css(edge, 0.2 * round))
    context.fillStyle = inside
    context.beginPath()
    context.arc(x, y, scale, 0, Math.PI * 2)
    context.fill()
  }
  context.fillStyle = css(found.sea ?? [128, 128, 128, 0.05])
  context.beginPath()
  traceSea(context, camera)
  context.fill('evenodd')
  if (shine) {
    const outside = context.createRadialGradient(x, y, scale, x, y, scale * 1.085)
    outside.addColorStop(0, css(edge, 0.24 * round))
    outside.addColorStop(0.35, css(edge, 0.09 * round))
    outside.addColorStop(1, css(edge, 0))
    context.fillStyle = outside
    context.beginPath()
    context.arc(x, y, scale * 1.085, 0, Math.PI * 2)
    context.arc(x, y, scale - 0.5, 0, Math.PI * 2, true)
    context.fill()
  }
  context.globalCompositeOperation = 'source-over'
  drawDots(context)
  context.globalAlpha = 1
  placeTip()
}

/** How visible the name of every dot is. Names that don't fit fade out. */
let names: number[] = []
let naming = false
function drawDots(context: CanvasRenderingContext2D): void {
  // No names below the buttons or another dot.
  const taken: Array<[number, number, number, number]> = props.zoom ? [[width.value - 40, picture.value - 80, width.value, picture.value]] : []
  const spots = dots.value.map(({ at, radius }) => ({ ...pointAt(camera, at), radius: radius + 3 }))
  const fade = context.globalAlpha
  const surface = found.surface ?? [0, 0, 0, 1]
  naming = false
  context.font = `500 12px ${font}`
  context.textBaseline = 'middle'
  dots.value.forEach((part, i) => {
    const at = spots[i]!
    // Gone before it reaches the edge.
    const shown = clamp(at.front * 7 - 0.4, 0, 1)
    const radius = part.radius * easeOut((entered - 0.6) / 0.3)
    const isActive = activeKey.value === part.key
    const wide = context.measureText(part.name).width
    const side = at.x + part.radius + 6 + wide > width.value - 4 ? -1 : 1
    const left = side === 1 ? at.x + part.radius + 6 : at.x - part.radius - 6 - wide
    const box = [Math.min(left, at.x) - 6, at.y - 10, Math.max(left + wide, at.x) + 6, at.y + 10] as const
    const onDot = spots.some((other, j) => j !== i && other.front > 0 && other.x + other.radius > box[0] && other.x - other.radius < box[2] && other.y + other.radius > box[1] && other.y - other.radius < box[3])
    const fits = !onDot && left >= 2 && box[1] > 0 && box[3] < picture.value && !taken.some(other => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])
    const goal = shown > 0.6 && fits && entered > 0.8 ? 1 : 0
    if (goal) taken.push([...box])
    const before = names[i] ?? goal
    names[i] = reduced.value || Math.abs(goal - before) < 0.02 ? goal : before + (goal - before) * 0.14
    if (names[i] !== goal) naming = true
    if (shown === 0 || radius <= 0) return
    context.globalAlpha = fade * shown
    context.fillStyle = css(found.dot ?? [230, 100, 40, 1])
    context.strokeStyle = css(isActive ? found.ink ?? surface : surface)
    context.lineWidth = 2
    context.beginPath()
    context.arc(at.x, at.y, radius, 0, Math.PI * 2)
    context.fill()
    context.stroke()
    if (names[i] === 0) return
    context.globalAlpha = fade * names[i]!
    // An outline like on a paper map, so borders don't run through the text.
    context.lineWidth = 3.5
    context.strokeStyle = css(surface, 0.85)
    context.strokeText(part.name, left, at.y)
    context.fillStyle = css(found.ink ?? [128, 128, 128, 1])
    context.fillText(part.name, left, at.y)
  })
}

// Where the tooltip points to. Only changes while something is active.
const tipAt = shallowRef({ x: 0, y: 0 })
let pointer = { x: 0, y: 0 }
function placeTip(): void {
  if (!current.value) return
  const { x, y, front } = pointAt(camera, current.value.at)
  const inView = front > 0.12 && x > 8 && x < width.value - 8 && y > 8 && y < picture.value - 8
  const at = inView ? { x, y } : pointer
  if (Math.abs(at.x - tipAt.value.x) + Math.abs(at.y - tipAt.value.y) > 0.1) tipAt.value = { ...at }
}

/** The nearest middle of the flat map at which there is no empty space beside it. */
function within(x: number, y: number, scale: number, high = picture.value): { panX: number, panY: number } {
  const [spaceX, spaceY] = [Math.max(0, HALF_WIDTH - width.value / 2 / scale), Math.max(0, HALF_HEIGHT - high / 2 / scale)]
  return { panX: clamp(x, -spaceX, spaceX), panY: clamp(y, -spaceY, spaceY) }
}
const limitPan = (scale: number) => Object.assign(look, within(look.panX, look.panY, scale))
/** Where to look on the flat map, once it is open and zoomed. */
function panTo(at: Place): { panX: number, panY: number } {
  const height = Math.min(props.height - below.value, width.value / ratioOf(1))
  const { scale } = cameraOf({ width: width.value, height, lng: 0, lat: 0, tilt: 0, unfold: 1, zoom: zoomAim, panX: 0, panY: 0, fill: props.atmosphere ? 0.92 : 0.98 })
  return within(...onMap(at), scale, height)
}

function setZoom(value: number): void {
  const before = look3d()
  zoomNow = value
  if (before.flat === 1) {
    const after = look3d()
    look.panX += (anchor.x - before.x) * (1 / before.scale - 1 / after.scale)
    look.panY -= (anchor.y - before.y) * (1 / before.scale - 1 / after.scale)
    limitPan(after.scale)
  }
}

/** Seconds until 95% of a turn is done. */
const TURN = 1.1
const pointing = ref(false)
function tick(_time: number, deltaTime: number): void {
  const time = deltaTime / 1000
  /** After `seconds`, 95% of the distance is covered at any frame rate. */
  const step = (seconds: number) => 1 - Math.exp(-3 * time / seconds)
  let moving = entered < 1 || dragging.value

  const goal = props.view === 'map' ? 1 : 0
  if (unfolded.value !== goal) {
    unfolded.value = goal === 1 ? Math.min(1, unfolded.value + time / 1.7) : Math.max(0, unfolded.value - time / 1.7)
    moving = true
  }

  if (zoomNow !== zoomAim) {
    setZoom(Math.abs(zoomAim - zoomNow) < 0.002 ? zoomAim : zoomNow + (zoomAim - zoomNow) * step(0.35))
    moving = true
  }

  if (!dragging.value) {
    const pull = 4.74 / TURN
    for (const key of ['lng', 'lat', 'panX', 'panY'] as const) {
      const to = aim[key]
      if (to === undefined) {
        // Rolls out after a throw.
        look[key] += speed[key] * time
        speed[key] *= 1 - step(1.1)
      } else {
        // A spring without bounce: it starts and stops calmly.
        const distance = look[key] - to
        const push = speed[key] + pull * distance
        const fade = Math.exp(-pull * time)
        speed[key] = (speed[key] - pull * push * time) * fade
        look[key] = to + (distance + push * time) * fade
      }
      const small = key === 'lng' || key === 'lat' ? 0.05 : 0.0005
      if (Math.abs(speed[key]) > small * 10 || (to !== undefined && Math.abs(look[key] - to) > small)) {
        moving = true
      } else {
        speed[key] = 0
        if (to !== undefined) look[key] = to
        aim[key] = undefined
      }
    }
    look.lat = clamp(look.lat, -POLE, POLE)
    if (unfolded.value === 1) limitPan(camera.scale)
  }

  const calmNow = dragging.value || pointing.value || active.value !== null || entered < 1 || aim.lng !== undefined || props.view === 'map'
  const cruise = calmNow ? 0 : -props.spin
  spinning += (cruise - spinning) * step(0.9)
  if (Math.abs(spinning) < 0.02 && cruise === 0) spinning = 0
  if (!dragging.value) look.lng += spinning * time
  const onlySpins = !moving && !gliding && !naming
  if (spinning !== 0 || cruise !== 0) moving = true

  if (gliding) {
    let left = 0
    for (let i = 0; i < now.length; i++) {
      now[i]! += (next[i]! - now[i]!) * step(i % 4 === 3 ? 0.3 : 0.6)
      left = Math.max(left, Math.abs(next[i]! - now[i]!) * (i % 4 === 3 ? 255 : 1))
    }
    if (left < 1) settleColors()
    moving = true
  }

  // Drawing the world is a lot of work. At a calm speed, wait until it has moved half a pixel.
  if (onlySpins && moving && Math.abs(look.lng - drawnLng) * RADIANS * camera.scale < 0.5) return
  draw()
  if (!moving && !naming) stop()
}

function stop(): void {
  stopLoop?.()
  stopLoop = undefined
}
/** Call after any change: plays it, or jumps to the end with reduced motion. */
function wake(): void {
  if (!ready.value) return
  if (reduced.value) {
    stop()
    unfolded.value = props.view === 'map' ? 1 : 0
    if (zoomNow !== zoomAim) setZoom(zoomAim)
    for (const key of ['lng', 'lat', 'panX', 'panY'] as const) {
      look[key] = aim[key] ?? look[key]
      speed[key] = 0
    }
    aim = {}
    spinning = 0
    if (unfolded.value === 1) limitPan(look3d().scale)
    settleColors()
    draw()
  } else if (visible && !stopLoop) {
    stopLoop = add(tick)
  }
}

/** Turns the globe to a place along the shortest way, or moves the map when it is zoomed in. */
function turnTo(at: Place, most?: number): void {
  const [lng, lat] = calm(at, most)
  aim = { lng: look.lng + shortest(lng - look.lng), lat }
  if (props.view === 'map') Object.assign(aim, panTo(at))
  wake()
}

function zoomTo(value: number, x = width.value / 2, y = picture.value / 2): void {
  if (!props.zoom) return
  anchor = { x, y }
  zoomAim = clamp(value, 1, MAX_ZOOM)
  if (Math.abs(zoomAim - 1) < 0.03) zoomAim = 1
  zoomed.value = zoomAim
  aim = {}
  wake()
}

// Dragging. One finger turns, two fingers also zoom. Up and down on a touch screen still scrolls the page.
const fingers = new Map<number, { x: number, y: number }>()
let pressed: { x: number, y: number } | null = null
let movedAt = 0
const spot = (event: { clientX: number, clientY: number }) => {
  const box = canvas.value!.getBoundingClientRect()
  return { x: event.clientX - box.left, y: event.clientY - box.top }
}
const centerOf = () => {
  const all = [...fingers.values()]
  return { x: all.reduce((sum, { x }) => sum + x, 0) / all.length, y: all.reduce((sum, { y }) => sum + y, 0) / all.length }
}
const spread = () => {
  const [a, b] = [...fingers.values()]
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
}
const isOnPicture = (event: PointerEvent) => event.target instanceof Element && event.target.closest('.plot') !== null

function onDown(event: PointerEvent): void {
  if (!ready.value || props.loading || event.button !== 0 || !isOnPicture(event)) return
  const at = spot(event)
  if (at.y > picture.value) return
  fingers.set(event.pointerId, at)
  pressed = centerOf()
  // A globe that still rolls stops under your hand.
  aim = {}
  for (const key of ['lng', 'lat', 'panX', 'panY'] as const) speed[key] = 0
}

function onMove(event: PointerEvent): void {
  if (!fingers.has(event.pointerId) || !pressed) return
  const [from, before] = [centerOf(), spread()]
  const at = spot(event)
  if (!dragging.value) {
    if (fingers.size === 1 && Math.hypot(at.x - pressed.x, at.y - pressed.y) < DRAG) return
    dragging.value = true
    activeKey.value = null
    movedAt = event.timeStamp
    root.value?.querySelector('.plot')?.setPointerCapture(event.pointerId)
  }
  fingers.set(event.pointerId, at)
  const to = centerOf()
  if (before > 0 && props.zoom) {
    anchor = to
    setZoom(clamp(zoomNow * spread() / before, 1, MAX_ZOOM))
    zoomed.value = zoomAim = zoomNow
  }
  const { scale, flat } = look3d()
  const [dx, dy] = [(to.x - from.x) / scale, (to.y - from.y) / scale]
  // Against the lean of the axis, so the globe goes where the hand goes.
  const lean = props.tilt * RADIANS
  const moves: Record<Glide, number> = flat > 0
    ? { lng: 0, lat: 0, panX: -dx, panY: dy }
    : { lng: -(dx * Math.cos(lean) + dy * Math.sin(lean)) / RADIANS, lat: (dy * Math.cos(lean) - dx * Math.sin(lean)) / RADIANS, panX: 0, panY: 0 }
  // How fast the hand goes, for when it lets go.
  const time = Math.max(1, event.timeStamp - movedAt) / 1000
  const share = 1 - Math.exp(-time / 0.05)
  movedAt = event.timeStamp
  for (const key of ['lng', 'lat', 'panX', 'panY'] as const) {
    look[key] += moves[key]
    speed[key] += (moves[key] / time - speed[key]) * share
  }
  look.lat = clamp(look.lat, -POLE, POLE)
  if (flat === 1) limitPan(scale)
  wake()
}

function onUp(event: PointerEvent): void {
  if (!fingers.delete(event.pointerId) || fingers.size > 0) return
  pressed = null
  if (!dragging.value) return
  dragging.value = false
  // The hand stood still before it let go.
  const rest = event.timeStamp - movedAt > 90
  for (const key of ['lng', 'lat', 'panX', 'panY'] as const) speed[key] = rest || reduced.value ? 0 : speed[key]
  wake()
}

/** Only with ctrl or cmd, which is also what a pinch on a touchpad sends. Otherwise the page scrolls. */
function onWheel(event: WheelEvent): void {
  if (!props.zoom || props.loading || !(event.ctrlKey || event.metaKey)) return
  event.preventDefault()
  const { x, y } = spot(event)
  const lines = event.deltaMode === 1 ? 16 : 1
  zoomTo(zoomAim * Math.exp(-clamp(event.deltaY * lines, -60, 60) * 0.01), x, y)
}
/** Two fingers zoom the globe instead of the page. */
function onTouch(event: TouchEvent): void {
  if (props.zoom && event.touches.length === 2 && event.cancelable) event.preventDefault()
}

let byPointer = false
function locate(x: number, y: number): number | null {
  byPointer = true
  pointer = { x, y }
  if (dragging.value || !ready.value || y > picture.value) return null
  const dot = dots.value
    .map((part) => {
      const at = pointAt(camera, part.at)
      return { part, away: at.front > 0.05 ? Math.hypot(at.x - x, at.y - y) - part.radius : Infinity }
    })
    .filter(({ away }) => away < 9).sort((a, b) => a.away - b.away)[0]
  const at = placeAt(camera, x, y)
  // Ten pixels beside a coast still counts.
  const land = dot || !at ? null : landAt(at, Math.min(6, 10 / camera.scale / RADIANS))
  const key = dot?.part.key ?? (land === null ? null : LANDS[land]!.code)
  const i = parts.value.findIndex(part => part.key === key)
  return i < 0 ? null : i
}
function onKey(): void { byPointer = false }
function onEnter(event: PointerEvent): void { pointing.value = event.pointerType === 'mouse' }
function onLeave(): void {
  pointing.value = false
  wake()
}

// The arrow keys turn the globe to the country. With the mouse, you already see it.
watch(activeKey, () => {
  if (current.value && !byPointer) {
    placeTip()
    turnTo(current.value.at)
  } else {
    draw()
    wake()
  }
}, { flush: 'post' })
watch(middle, (to, from) => {
  // New data can have another highest value. That is no reason to turn.
  if (props.center && (to[0] !== from[0] || to[1] !== from[1])) turnTo(to, POLE)
})
watch(() => props.view, () => {
  activeKey.value = null
  // Zoomed in, you keep looking at the same place.
  if (props.view === 'map' && unfolded.value === 0) {
    Object.assign(look, panTo([look.lng, look.lat]))
  } else if (zoomAim > 1 && unfolded.value === 1) {
    const at = placeAt(camera, width.value / 2, picture.value / 2)
    if (at) [look.lng, look.lat] = calm(at, POLE)
  }
  aim = {}
  wake()
})
watch(() => props.zoom, (canZoom) => {
  if (canZoom) return
  zoomAim = zoomed.value = 1
  wake()
})
watch(probes, readColors, { flush: 'post' })
watch([lands, focused], aimColors)
watch(() => [props.spin, props.tilt, props.graticule, props.atmosphere, props.legend, dots.value, reduced.value], () => {
  names = []
  draw()
  wake()
}, { flush: 'post' })
watch([width, picture], () => { if (!stopLoop) draw() }, { flush: 'post' })
watch(() => props.loading, () => draw(), { flush: 'post' })

function onProgress(progress: number): void {
  if (progress === 0) origin = [look.lng, look.lat]
  entered = progress
  groups = null
  if (progress === 0 || progress === 1) draw()
  wake()
}

onMounted(() => {
  readColors()
  ready.value = true
  settleColors()
  draw()
  const visibility = new IntersectionObserver((entries) => {
    visible = entries.at(-1)!.isIntersecting
    if (visible) wake()
    else stop()
  })
  visibility.observe(root.value!)
  const element = root.value!
  element.addEventListener('wheel', onWheel, { passive: false })
  element.addEventListener('touchstart', onTouch, { passive: false })
  element.addEventListener('touchmove', onTouch, { passive: false })
  wake()
  cleanUp = () => {
    visibility.disconnect()
    element.removeEventListener('wheel', onWheel)
    element.removeEventListener('touchstart', onTouch)
    element.removeEventListener('touchmove', onTouch)
  }
})
onBeforeUnmount(() => {
  stop()
  cleanUp?.()
})

/** The same picture as an SVG, for the server and for visitors without JavaScript. */
const still = computed(() => {
  if (ready.value) return null
  const from = look3d()
  projectWorld(from)
  const path = (trace: (pen: ReturnType<typeof pathPen>) => void) => {
    const pen = pathPen()
    trace(pen)
    return pen.d()
  }
  const steps = [null, ...Array.from({ length: count.value }, (_, i) => i)]
  return {
    lands: steps.map(step => ({ step, d: path(pen => lands.value.forEach((part, i) => { if (part.step === step) traceLand(pen, LANDS[i]!, from) })) })),
    lines: props.graticule ? path(pen => traceGraticule(pen, from)) : '',
    sea: path(pen => traceSea(pen, from)),
    dots: dots.value.map((part) => {
      const { x, y, front } = pointAt(from, part.at)
      return { x: x.toFixed(1), y: y.toFixed(1), r: part.radius.toFixed(1), shown: front > 0.1 }
    }).filter(dot => dot.shown),
  }
})

const scale = computed(() => {
  const hasEmpty = lands.value.some(part => part.value === null)
  const emptySpace = hasEmpty ? labelWidth([props.noData]) + 24 : 0
  const length = count.value === 0 ? 0 : Math.max(120, Math.min(300, width.value - emptySpace))
  const each = length / Math.max(1, count.value)
  const labels = limits.value.map(formatCompact)
  // Every number when there is room, otherwise only the first and the last.
  const fits = labelWidth(labels) + 10 <= each
  return {
    // In the middle, below the globe.
    x: Math.max(0, (width.value - length - emptySpace) / 2),
    each, empty: hasEmpty ? (length > 0 ? length + 24 : 0) : null,
    labels: labels.map((text, i) => ({ text, x: i * each, anchor: i === 0 ? 'start' : i === count.value ? 'end' : 'middle' } as const))
      .filter((_, i) => fits || i === 0 || i === count.value),
  }
})
const arrow = computed(() => {
  if (!current.value || current.value.step === null) return null
  const { value, step } = current.value
  const [from, to] = [limits.value[step]!, limits.value[step + 1]!]
  return (step + clamp((value! - from) / (to - from), 0, 1)) * scale.value.each
})

const show = (value: number | null) => value === null ? props.noData : (props.format ?? formatNumber)(value)
const tip = computed(() => {
  if (!current.value || dragging.value) return null
  const { name, value, step, dot } = current.value
  const color = dot !== undefined ? DOT : step === null ? undefined : colorOf(step)
  return { ...tipAt.value, title: name, rows: dot !== undefined && value === null ? [] : [{ value: show(value), color }] }
})
const table = computed(() => {
  const drawn = new Set(LANDS.map(land => land.code))
  // Countries too small for the globe are still in the table.
  const others = [...rows.value].filter(([code]) => !drawn.has(code)).map(([code, row]) => [row.label ?? code, show(valueOf(code))])
  return {
    columns: [dots.value.length > 0 ? 'Place' : 'Country', 'Value'],
    rows: [...known.value.map(({ name, value }) => [name, show(value)]), ...others, ...dots.value.map(({ name, value }) => [name, value === null ? '' : show(value)])],
  }
})
</script>

<template>
  <div
    ref="root" class="remco-globe-chart" :class="{ 'can-drag': view === 'globe' || zoomed > 1, 'is-dragging': dragging, 'can-zoom': zoom }"
    :style="{ ...colors, '--picture-ratio': ratio, '--picture-max': `${height - below}px`, '--picture-below': `${below}px` }"
    @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @lostpointercapture="onUp"
    @pointerenter="onEnter" @pointerleave="onLeave" @keydown.capture="onKey"
  >
    <canvas ref="canvas" aria-hidden="true" :hidden="!ready || loading" :style="{ width: `${width}px`, height: `${picture}px` }" />
    <ChartFrame
      v-model:width="width" v-model:active="active" class="frame"
      :label :height="picture + below" :table :tip :locate :count="known.length + dots.length" :duration :start :loading
      :placeholder="view === 'map' ? 'dots' : 'circle'" @update:progress="onProgress"
    >
      <g v-if="still" class="still">
        <path :d="still.sea" class="sea" />
        <path :d="still.lines" class="lines" />
        <path v-for="land in still.lands" :key="`${land.step}`" class="land" :d="land.d" :style="{ fill: colorOf(land.step) }" />
        <circle v-for="(dot, i) in still.dots" :key="i" :cx="dot.x" :cy="dot.y" :r="dot.r" class="dot" />
      </g>
      <g v-if="legend" class="scale" :transform="`translate(${scale.x} ${picture + 34})`">
        <g v-for="i in count" :key="i" class="step" @pointerenter="focused = i - 1" @pointerleave="focused = null">
          <rect :x="(i - 1) * scale.each" y="-9" :width="scale.each" height="32" fill="transparent" />
          <rect
            class="swatch" :class="{ 'is-dimmed': focused !== null && focused !== i - 1 }"
            :x="(i - 1) * scale.each + (i > 1 ? 1 : 0)" :width="scale.each - (i > 1 ? 1 : 0) - (i < count ? 1 : 0)" height="6" rx="1.5" :style="{ fill: colorOf(i - 1) }"
          />
        </g>
        <text v-for="item in scale.labels" :key="item.x" :x="item.x" y="22" :text-anchor="item.anchor">{{ item.text }}</text>
        <path v-if="arrow !== null" class="arrow" d="M-4.5,-9h9l-4.5,6z" :style="{ transform: `translateX(${arrow}px)` }" />
        <g v-if="scale.empty !== null" :transform="`translate(${scale.empty} 0)`" @pointerenter="focused = -1" @pointerleave="focused = null">
          <rect y="-9" :width="labelWidth([noData])" height="32" fill="transparent" />
          <rect class="swatch" :class="{ 'is-dimmed': focused !== null && focused !== -1 }" width="14" height="6" rx="1.5" :style="{ fill: colorOf(null) }" />
          <text y="22">{{ noData }}</text>
        </g>
      </g>
    </ChartFrame>
    <div v-if="zoom && !loading" class="zoom" :style="{ bottom: `${below}px` }">
      <button type="button" aria-label="Zoom in" :disabled="zoomed >= MAX_ZOOM" @click="zoomTo(zoomAim * 1.6)">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
      </button>
      <button type="button" aria-label="Zoom out" :disabled="zoomed <= 1" @click="zoomTo(zoomAim / 1.6)">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10" /></svg>
      </button>
    </div>
    <!-- The very short transition tells when a colour changed, such as with a dark mode. -->
    <div class="probes" aria-hidden="true" @transitionend="readColors">
      <i v-for="(color, name) in probes" :key="name" :data-color="name" :style="{ backgroundColor: color }" />
    </div>
  </div>
</template>

<style scoped>
.remco-globe-chart {
  position: relative;
  min-width: 0;
  color: var(--remco-chart-ink, currentcolor);
}

canvas {
  position: absolute;
  /* Only seen when the globe is larger than the picture. */
  border-radius: 12px;
  top: 0;
  left: 0;
}

/* The same height as in the script, so the page doesn't jump when that takes over. */
.frame :deep(.plot) {
  box-sizing: content-box;
  width: 100%;
  height: auto !important;
  min-height: 0;
  max-height: var(--picture-max);
  padding-bottom: var(--picture-below);
  aspect-ratio: var(--picture-ratio);
  /* Sideways turns the globe, up and down still scrolls the page. */
  touch-action: pan-y pinch-zoom;
  user-select: none;
}

.can-zoom .frame :deep(.plot) {
  touch-action: pan-y;
}

.can-drag .frame :deep(.plot) {
  cursor: grab;
}

.is-dragging .frame :deep(.plot) {
  cursor: grabbing;
}

.frame :deep(.plot > svg) {
  height: calc(100% + var(--picture-below));
}

.sea {
  fill: var(--remco-globe-chart-sea, color-mix(in srgb, currentcolor 5%, transparent));
}

.lines {
  fill: none;
  stroke: var(--remco-globe-chart-line, color-mix(in srgb, currentcolor 11%, transparent));
}

.land {
  fill-rule: evenodd;
}

.dot {
  fill: var(--remco-globe-chart-place, var(--remco-chart-2, #e76624));
}

.scale {
  cursor: default;
}

.swatch {
  transition: fill 0.7s ease, opacity 0.2s ease;
}

.is-dimmed {
  opacity: 0.18;
}

.arrow {
  fill: currentcolor;
  transition: transform 0.25s ease-out;
}

text {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.zoom {
  position: absolute;
  right: 0;
  display: grid;
  gap: 4px;
}

.zoom button {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: color-mix(in srgb, currentcolor 12%, var(--remco-chart-surface, Canvas));
  color: inherit;
  cursor: pointer;
  transition: background-color 0.2s ease;
}

.zoom button:hover {
  background: color-mix(in srgb, currentcolor 20%, var(--remco-chart-surface, Canvas));
}

.zoom button:disabled {
  cursor: default;
}

.zoom button:disabled svg {
  opacity: 0.35;
}

.zoom button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}

.zoom svg {
  width: 16px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.5;
  stroke-linecap: round;
}

.probes {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
  visibility: hidden;
}

.probes i {
  display: block;
  transition: background-color 0.01s;
}

@media (prefers-reduced-motion: reduce) {
  .swatch,
  .arrow {
    transition: none;
  }
}
</style>
