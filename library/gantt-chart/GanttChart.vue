<script lang="ts">
import { MONTHS } from './plan'

/** Every word the chart can show. */
const WORDS = {
  today: 'Today', task: 'Task', group: 'Group', start: 'Start', end: 'End', day: 'day', days: 'days',
  done: 'done', deadline: 'deadline', late: 'late', after: 'Waits for', months: MONTHS,
}
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartFill from '../_shared/ChartFill.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartTooltip from '../_shared/ChartTooltip.vue'
import { enter, formatNumber, labelWidth, linear } from '../_shared/chart'
import type { ChartGridLines } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import type { ChartBackground, ChartBand } from '../_shared/chartExtras'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { useSmooth } from '../_shared/useSmooth'
import { dateOf, dayOf, isoOf } from './dates'
import { DAY_WIDTH, frameOf, pickScale, readTasks, ticksOf, waitsFor, WIDEST } from './plan'
import type { GanttTask } from './plan'
import { roundPath, routeOf } from './routes'
import type { Block, Drawn } from './routes'

const props = withDefaults(defineProps<{
  /** One object per task. Dates are texts such as '2027-03-01', and the last day counts too. */
  data: GanttTask[]
  /** What the chart shows, for screen readers. */
  label: string
  /** The dates along the top. auto looks at how long the plan is. */
  scale?: 'auto' | 'day' | 'week' | 'month'
  /** A line at this date. */
  today?: string
  /** Lines from the end of a task to the start of the tasks that wait for it. */
  dependencies?: boolean
  /** The finished part of a bar is stronger than the rest. */
  progress?: boolean
  deadlines?: boolean
  /** Soft columns for Saturday and Sunday. Not with months. */
  weekends?: boolean
  /** The height of a task in pixels. All rows together make the height of the chart. */
  rowHeight?: number
  radius?: number
  /** auto puts the names beside the chart, and on narrow screens inside the bars. */
  names?: 'beside' | 'inside' | 'auto'
  /** solid, slanted stripes, or small squares that get fewer towards the bottom. With progress, only the unfinished part. */
  fill?: 'solid' | 'pattern' | 'dither'
  /** Marks a period: from and to are dates. */
  bands?: ChartBand[]
  background?: ChartBackground
  grid?: boolean
  gridLines?: ChartGridLines
  loading?: boolean
  legend?: boolean
  duration?: number
  start?: number
  /** Turns a date such as '2027-03-01' into text. */
  format?: (date: string) => string
  /** The words in the chart, for another language. */
  words?: Partial<typeof WORDS>
}>(), {
  scale: 'auto', today: undefined, dependencies: false, progress: true, deadlines: true, weekends: true, rowHeight: 40, radius: 6, names: 'beside',
  fill: 'solid', bands: () => [], background: 'none', grid: true, gridLines: 'solid', loading: false, legend: true,
  duration: 1.6, start: 85, format: undefined, words: () => ({}),
})

const PAD = 16 // room left and right of the plan, for the lines between tasks
const GAP = 12 // how far such a line goes straight on
const LETTER = 13

const id = useId()
const area = useTemplateRef<HTMLElement>('area')
const scroller = useTemplateRef<HTMLElement>('scroller')
/** The real width of the whole chart. 640 on the server, where nobody knows it. */
const room = ref(640)
const scrolled = ref(0)
const entrance = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
const { reduced } = useReducedMotion()

const said = computed(() => ({ ...WORDS, ...props.words }))
const rows = computed(() => readTasks(props.data))
const barHeight = computed(() => Math.max(4, Math.min(props.rowHeight - 10, Math.round(props.rowHeight * 0.55))))

// --- Colours: one per group --------------------------------------------------
const groups = computed(() => {
  const found = new Map<string, string | undefined>()
  for (const { group, color } of rows.value) if (group && !found.get(group)) found.set(group, color)
  return [...found].map(([name, color], i) => ({ name, color: chartColor(i, color) }))
})
const colorOf = (i: number): string => {
  const { group, color } = rows.value[i]!
  if (color || groups.value.length === 0) return chartColor(0, color)
  return groups.value.find(({ name }) => name === group)?.color ?? '#8a8a8a'
}
const colors = computed(() => [...new Set(rows.value.map((_, i) => colorOf(i)))])

// --- The time axis -----------------------------------------------------------
/** The first and the last date in the plan, or null without any. */
const span = computed(() => {
  const dates = rows.value.flatMap(row => [Math.floor(row.start), Math.ceil(row.end), props.deadlines ? row.deadline - 1 : Number.NaN, props.deadlines ? row.deadline : Number.NaN]).filter(Number.isFinite)
  if (dates.length === 0) return null
  const [from, to] = [dates.reduce((a, b) => Math.min(a, b)), dates.reduce((a, b) => Math.max(a, b))]
  return { from, to: Math.max(to, from + 1) }
})
const unit = computed(() => pickScale(props.scale, span.value ? span.value.to - span.value.from : 0))
const frame = computed(() => span.value && frameOf(span.value.from, span.value.to, unit.value))

const beside = computed(() => !props.loading && (props.names === 'beside' || (props.names === 'auto' && room.value >= 560)))
const namesWidth = computed(() => beside.value ? Math.round(Math.min(labelWidth(rows.value.map(row => row.name), LETTER) + 12, room.value * 0.34, 240)) : 0)
/** The part of the plan that is in sight, and the whole plan. */
const view = computed(() => Math.max(1, room.value - namesWidth.value))
const wide = computed(() => {
  if (!frame.value || props.loading) return view.value
  const days = frame.value.to - frame.value.from
  return Math.max(view.value, Math.round(Math.min(WIDEST, days * DAY_WIDTH[unit.value])) + 2 * PAD)
})

const LABELS = computed(() => props.bands.some(band => band.label) ? 20 : 0)
const HEAD = 46
const top = computed(() => HEAD + LABELS.value)
const todayDay = computed(() => {
  const day = dayOf(props.today)
  return frame.value && day >= frame.value.from && day < frame.value.to ? day + 0.5 : null
})
// While it loads there may be no tasks yet.
const height = computed(() => top.value + Math.max(props.loading ? 6 : 1, rows.value.length) * props.rowHeight + (todayDay.value === null ? 6 : 28))
const rowTop = (i: number) => top.value + i * props.rowHeight

// New dates glide. Four numbers per task, after the first and last day of the axis.
const smooth = useSmooth(() => [
  frame.value?.from ?? Number.NaN, frame.value?.to ?? Number.NaN,
  ...rows.value.flatMap(row => [row.start, row.end, row.deadline, row.progress]),
])
const toX = computed(() => linear([smooth.value[0]!, smooth.value[1]!], [PAD, wide.value - PAD]))
const plot = computed(() => ({ left: PAD, right: wide.value - PAD, top: HEAD, bottom: rowTop(Math.max(1, rows.value.length)) }))
const inPlan = (x: number) => x > PAD - 1 && x < wide.value - PAD + 1

const ticks = computed(() => {
  if (!frame.value) return null
  const { small, big } = ticksOf(frame.value, unit.value, (wide.value - 2 * PAD) / (frame.value.to - frame.value.from), said.value.months)
  const placed = big.map((cell) => {
    const x = Math.max(PAD, toX.value(cell.from))
    const width = Math.min(wide.value - PAD, toX.value(cell.to)) - x
    return { from: cell.from, x, width, label: cell.labels.find(label => labelWidth([label]) + 14 <= width) ?? '' }
  })
  return { small: small.map(tick => ({ ...tick, x: toX.value(tick.at) })).filter(({ x }) => inPlan(x)), big: placed.filter(cell => cell.label) }
})
const lines = computed(() => {
  if (!ticks.value) return []
  const end = wide.value - PAD
  // While new dates glide in, a tick can still be at the edge itself.
  return [...ticks.value.small.map(({ x }) => x).filter(x => x < end - 0.5), end].map(at => ({ at, label: '' }))
})
const weekendPath = computed(() => {
  if (!props.weekends || !frame.value || unit.value === 'month') return ''
  const { from, to } = frame.value
  let path = ''
  // From the first Saturday on. A plan can also start on a Sunday.
  for (let day = from - dateOf(from).weekday + 5; day < to; day += 7) {
    const [left, right] = [Math.max(PAD, toX.value(day)), Math.min(wide.value - PAD, toX.value(Math.min(day + 2, to)))]
    if (right > left) path += `M${left.toFixed(2)},${top.value}H${right.toFixed(2)}V${plot.value.bottom}H${left.toFixed(2)}Z`
  }
  return path
})
const periods = computed(() => props.bands.map(band => ({ ...band, axis: 'x' as const })))
function placeOfDate(date: string | number, side: 'from' | 'to'): number | undefined {
  const day = dayOf(date) + (side === 'to' ? 1 : 0)
  // Outside the plan is fine: the band is cut off at its edge.
  return Number.isFinite(day) ? toX.value(day) : undefined
}
const todayAt = computed(() => todayDay.value === null || !inPlan(toX.value(todayDay.value)) ? null : toX.value(todayDay.value))
/** At the sides the word moves inwards, so it is never cut off. */
const todayShift = computed(() => {
  const [at, half] = [todayAt.value ?? 0, labelWidth([said.value.today]) / 2]
  return Math.max(half, Math.min(wide.value - half, at)) - at
})

// --- The bars, one after another in the order of time ------------------------
const order = computed(() => {
  const places = rows.value.map((row, i) => ({ i, start: Number.isFinite(row.start) ? row.start : Infinity })).sort((a, b) => a.start === b.start ? a.i - b.i : a.start < b.start ? -1 : 1)
  const result: number[] = []
  places.forEach(({ i }, place) => { result[i] = place })
  return result
})
const pairs = computed(() => props.dependencies
  ? rows.value.flatMap((row, i) => row.after.map(from => ({ from, to: i })))
      .filter(({ from, to }) => Number.isFinite(rows.value[from]!.start) && Number.isFinite(rows.value[to]!.start))
      .sort((a, b) => order.value[a.to]! - order.value[b.to]!)
  : [])
/** Which part of the entrance is for the bars. After that come the lines. */
const share = computed(() => pairs.value.length > 0 ? 0.62 : 1)

/** Where every task is, without the entrance. */
const places = computed(() => rows.value.map((row, i) => {
  const [start, end, deadline, progress] = smooth.value.slice(2 + i * 4, 6 + i * 4).map((value, n) => n < 3 ? toX.value(value) : value)
  const size = Math.min(10, props.rowHeight / 2 - 5)
  // A day is at least two pixels, also in a plan of a century.
  return { left: row.milestone ? start! - size : start!, right: row.milestone ? start! + size : Math.max(start! + 2, end!), size, deadline: deadline!, progress: progress! }
}))
const round = (value: number) => Math.round(value * 100) / 100
const marks = computed(() => rows.value.map((row, i) => {
  const { left, right, size, deadline, progress } = places.value[i]!
  const grown = entrance.value >= 1 ? 1 : enter(entrance.value / share.value, order.value[i], rows.value.length, 0.45)
  const y = rowTop(i) + (props.rowHeight - barHeight.value) / 2
  const middle = rowTop(i) + props.rowHeight / 2
  const color = colorOf(i)
  const width = Number.isFinite(left) ? round((right - left) * grown) : -1
  const parted = props.progress && Number.isFinite(progress)
  // With the name inside, the bar is soft enough to read on. Else the unfinished part is.
  const full = beside.value ? 1 : 0.5
  const r = size * grown
  const flagged = props.deadlines && Number.isFinite(deadline)
  return {
    i, grown, color, y, width, full, x: Number.isFinite(left) ? round(left) : 0, late: row.late > 0,
    radius: Math.min(props.radius, barHeight.value / 2, Math.max(0, width) / 2),
    diamond: row.milestone && Number.isFinite(left) ? `M${round(left + size)},${round(middle - r)}l${round(r)},${round(r)}l${round(-r)},${round(r)}l${round(-r)},${round(-r)}Z` : '',
    paint: props.fill === 'solid' ? color : `url(#${id}-${colors.value.indexOf(color)})`,
    rest: props.fill !== 'solid' ? (beside.value ? 1 : 0.5) : parted ? full * 0.44 : beside.value ? 1 : 0.42,
    done: parted && width >= 0 ? round(width * progress / 100) : -1,
    deadline: flagged ? deadline : null,
    flag: flagged ? `M${round(deadline)},${y + barHeight.value + 3}V${y - 3}l6,3.5l-6,3.5` : '',
  }
}))

// --- Names inside the bars, or beside them when they don't fit ---------------
const ownNames = computed(() => {
  if (beside.value) return []
  const waiting = new Set(pairs.value.map(({ from }) => from))
  return rows.value.flatMap((row, i) => {
    const { left, right, deadline } = places.value[i]!
    const text = row.name
    if (!text) return []
    const need = labelWidth([text], LETTER) + 2
    if (!Number.isFinite(left)) return [{ i, text, x: PAD, width: Math.min(need, wide.value - 2 * PAD), outside: true }]
    const flag = props.deadlines && Number.isFinite(deadline) ? deadline : null
    // A flag inside the bar is where the room for the name ends.
    const inside = (flag !== null && flag < right ? flag - 8 : right) - left - 16
    if (!row.milestone && inside >= need) return [{ i, text, x: left + 8, width: inside, outside: false }]
    // Leaves room for the line that goes to the next task.
    let after = right + (waiting.has(i) ? GAP + 8 : 7)
    if (flag !== null && flag > right - 8 && flag - 8 < after + need) after = Math.max(after, flag + 12)
    if (after + need <= wide.value) return [{ i, text, x: after, width: need, outside: true }]
    const before = left - (pairs.value.some(({ to }) => to === i) ? GAP + 8 : 7) - (flag !== null && flag <= left ? left - flag + 4 : 0)
    if (before - need >= 0) return [{ i, text, x: before - need, width: need, outside: true, before: true }]
    // No room at all: a shorter name where most of it fits.
    const best = [{ x: after, width: wide.value - after, outside: true }, { x: 0, width: before, outside: true, before: true }, ...(row.milestone ? [] : [{ x: left + 8, width: inside, outside: false }])]
      .reduce((a, b) => b.width > a.width ? b : a)
    return best.width > 24 ? [{ i, text, ...best }] : []
  })
})

// --- The lines between tasks -------------------------------------------------
const routes = computed(() => {
  if (pairs.value.length === 0) return []
  // As wide as the bends beside a bar, so a line that passes shares their place instead of the arrow's.
  const blocks: Block[][] = places.value.map(({ left, right, deadline }) => [
    ...(Number.isFinite(left) ? [{ from: left - GAP - 1, to: right + GAP, cost: 1000 }] : []),
    ...(props.deadlines && Number.isFinite(deadline) ? [{ from: deadline - 3, to: deadline + 9, cost: 60 }] : []),
  ])
  for (const { i, x, width } of ownNames.value) blocks[i]!.push({ from: x - 4, to: x + width + 4, cost: 1000 })
  // Later lines keep a little away from the earlier ones, unless they share a task.
  const drawn: Drawn[] = []
  return pairs.value.map(({ from, to }) => {
    const [a, b] = [places.value[from]!, places.value[to]!]
    const points = routeOf({ x: a.right + 1, row: from }, { x: b.left - 2, row: to }, { blocks, rowHeight: props.rowHeight, top: top.value, gap: GAP, right: wide.value, drawn, lane: Math.min(5, (props.rowHeight - barHeight.value) / 2 - 2) })
    const end = points.at(-1)!
    return { key: `${from}-${to}`, from, to, d: roundPath(points, 7), arrow: `M${round(end.x - 4.5)},${end.y - 4}l4.5,4l-4.5,4` }
  })
})
const lit = computed(() => active.value === null || !rows.value[active.value] ? null : waitsFor(rows.value, active.value))
function isDimmed(i: number): boolean {
  if (focused.value !== null) return rows.value[i]?.group !== groups.value[focused.value]?.name
  return lit.value !== null && !lit.value.has(i)
}
const links = computed(() => routes.value.map((route, n) => ({
  ...route,
  lit: entrance.value >= 1 && lit.value?.has(route.to) === true && lit.value.has(route.from),
  drawn: entrance.value >= 1 ? 1 : enter((entrance.value - share.value) / (1 - share.value), n, routes.value.length, 0.5),
})))

/** The line at today goes behind the bars and the names, so nothing is struck through. */
const todayLine = computed(() => {
  const at = todayAt.value
  if (at === null) return ''
  let path = `M0,${HEAD - 2}`
  const skip = (from: number, to: number) => { path += `V${round(from)}M0,${round(to)}` }
  marks.value.forEach((mark, i) => {
    const name = ownNames.value.find(own => own.i === i && own.outside)
    if (mark.width > 0 && !mark.diamond && at > mark.x && at < mark.x + mark.width) skip(mark.y, mark.y + barHeight.value)
    else if (name && at > name.x - 4 && at < name.x + name.width + 2) skip(rowTop(i) + props.rowHeight / 2 - 10, rowTop(i) + props.rowHeight / 2 + 10)
  })
  return `${path}V${plot.value.bottom + 6}`
})

// --- What is said about a task -----------------------------------------------
function show(day: number, year = true): string {
  if (!Number.isFinite(day)) return '–'
  if (props.format) return props.format(isoOf(day))
  const parts = dateOf(day)
  const month = Array.from(said.value.months[parts.month] ?? '').slice(0, 3).join('')
  return `${parts.day} ${month}${year ? ` ${parts.year}` : ''}`
}
const lastDay = (row: { start: number, end: number, milestone: boolean }) => row.milestone ? Math.floor(row.start) : row.end - 1
function period(i: number): string {
  const row = rows.value[i]!
  const [from, to] = [Math.floor(row.start), lastDay(row)]
  return from === to || !Number.isFinite(from) ? show(from) : `${show(from, dateOf(from).year !== dateOf(to).year)} – ${show(to)}`
}
const inDays = (count: number) => `${formatNumber(count)} ${count === 1 ? said.value.day : said.value.days}`

function locate(_x: number, y: number): number | null {
  const i = Math.floor((y - top.value) / props.rowHeight)
  return i >= 0 && i < rows.value.length ? i : null
}
const tip = computed(() => {
  const i = active.value
  const row = i === null ? undefined : rows.value[i]
  if (i === null || !row) return null
  const { left, right } = places.value[i]!
  const known = Number.isFinite(left)
  const details = [
    { value: period(i), label: known && !row.milestone ? inDays(row.end - row.start) : undefined, color: colorOf(i) },
    ...(Number.isFinite(row.progress) && props.progress && !row.milestone ? [{ value: `${formatNumber(row.progress)}%`, label: said.value.done }] : []),
    ...(Number.isFinite(row.deadline) && props.deadlines ? [{ value: show(row.deadline - 1), label: `${said.value.deadline}${row.late > 0 ? `, ${inDays(row.late)} ${said.value.late}` : ''}` }] : []),
  ]
  // In the middle of what is in sight of the bar. Narrow screens need all the room beside it.
  const [from, to] = known ? [left, right].map(x => Math.max(0, Math.min(view.value, x - scrolled.value))) as [number, number] : [0, 0]
  let x = namesWidth.value + (from + to) / 2
  if (room.value < 520) x = x > room.value / 2 ? Math.max(x, room.value * 0.94) : Math.min(x, room.value * 0.06)
  // Below the bar in the upper half and above it in the lower half, so it stays visible.
  const about = 46 + details.length * 19
  const middle = rowTop(i) + props.rowHeight / 2
  const edge = middle > height.value / 2 ? middle - barHeight.value / 2 - 8 - about : middle + barHeight.value / 2 + 8
  const y = about < height.value * 0.7 ? edge / (1 - about / height.value) : middle
  return { x, y: Math.max(0, Math.min(height.value, y)), title: row.group ? `${row.name} · ${row.group}` : row.name, rows: details }
})
const table = computed(() => ({
  columns: [said.value.task, said.value.start, said.value.end, said.value.days, said.value.done, said.value.deadline, said.value.after, said.value.group],
  rows: rows.value.map(row => [
    row.name, show(Math.floor(row.start)), show(lastDay(row)), Number.isFinite(row.start) ? row.milestone ? 0 : row.end - row.start : '–',
    Number.isFinite(row.progress) ? `${formatNumber(row.progress)}%` : '–', show(row.deadline - 1), row.after.map(at => rows.value[at]!.name).join(', ') || '–', row.group || '–',
  ]),
}))

// --- Size and scrolling ------------------------------------------------------
let resizeObserver: ResizeObserver | undefined
let resizeFrame = 0

function measure(): void {
  const measured = area.value?.clientWidth
  if (measured) room.value = measured
}
/** The plan fades out where there is more, and more softly close to its end. */
function onScroll(): void {
  const box = scroller.value
  if (!box) return
  scrolled.value = box.scrollLeft
  box.style.setProperty('--left', `${Math.min(16, Math.max(0, box.scrollLeft))}px`)
  box.style.setProperty('--right', `${Math.min(16, Math.max(0, box.scrollWidth - box.clientWidth - box.scrollLeft))}px`)
}
async function goToToday(): Promise<void> {
  await nextTick()
  if (scroller.value && todayDay.value !== null) scroller.value.scrollLeft = toX.value(todayDay.value) - view.value * 0.4
  onScroll()
}
/** With the arrow keys, the active task comes into sight. Never moves the page. */
async function onKey(): Promise<void> {
  await nextTick()
  const place = active.value === null ? undefined : places.value[active.value]
  if (!scroller.value || !place || !Number.isFinite(place.left)) return
  const EDGE = 28
  const from = scroller.value.scrollLeft
  if (place.left - EDGE >= from && place.right + EDGE <= from + view.value) return
  // The end of the bar too when it fits, but the start always.
  const left = Math.min(place.left - EDGE, Math.max(from, place.right + EDGE - view.value))
  scroller.value.scrollTo({ left, behavior: reduced.value ? 'instant' : 'smooth' })
}

onMounted(() => {
  measure()
  void goToToday()
  resizeObserver = new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame)
    resizeFrame = requestAnimationFrame(measure)
  })
  if (area.value) resizeObserver.observe(area.value)
})
onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  cancelAnimationFrame(resizeFrame)
})
watch([unit, () => props.today, () => props.loading], goToToday)
watch([wide, view], onScroll, { flush: 'post' })
watch(() => rows.value.length, (count) => { if (active.value !== null && active.value >= count) active.value = null })
</script>

<template>
  <div class="remco-gantt-chart">
    <ul v-if="legend && groups.length > 1" class="legend">
      <li v-for="(group, i) in groups" :key="group.name" @pointerenter="focused = i" @pointerleave="focused = null">
        <span class="swatch" :style="{ background: group.color }" />{{ group.name }}
      </li>
    </ul>
    <div ref="area" class="area">
      <div v-if="beside" class="names" aria-hidden="true" :style="{ width: `${namesWidth}px` }" @pointerleave="active = null">
        <div
          v-for="(row, i) in rows" :key="i" class="name" :class="{ 'is-dimmed': isDimmed(i) }"
          :style="{ top: `${rowTop(i)}px`, height: `${rowHeight}px` }" @pointerenter="active = i" @click="active = i"
        >
          <span class="text" :class="{ 'is-short': rowHeight < 34 }">{{ row.name }}</span>
        </div>
      </div>
      <div ref="scroller" class="scroller" @scroll.passive="onScroll" @keydown="onKey">
        <div class="wide" :style="{ width: `${wide}px` }">
          <ChartFrame
            v-model:progress="entrance" v-model:active="active" :width="wide"
            :label :height :table :tip hide-tip :locate :count="rows.length" :duration :start :loading placeholder="bars"
          >
            <defs v-if="fill !== 'solid'">
              <ChartFill v-for="(color, i) in colors" :id="`${id}-${i}`" :key="color" :kind="fill" :color :top="top" :bottom="top + rowHeight" :from="0.95" :to="0.15" />
            </defs>
            <path v-if="weekendPath" class="weekends" :d="weekendPath" />
            <ChartBehind v-if="frame" v-bind="plot" :background :bands="periods" :to-y="() => NaN" :x-of="placeOfDate" />
            <ChartAxes v-bind="plot" :top="HEAD - 20" :lines="gridLines" :x="lines" :grid="grid ? 'x' : 'none'" />
            <g v-if="todayAt !== null" class="today" :transform="`translate(${todayAt},0)`">
              <path :d="todayLine" />
              <text :x="todayShift" :y="plot.bottom + 19" text-anchor="middle">{{ said.today }}</text>
            </g>
            <!-- One layer for all, so lines on top of each other don't get stronger. The active ones light up above it. -->
            <g class="links" :class="{ 'is-dimmed': lit || focused !== null }">
              <template v-for="link in links" :key="link.key">
                <path class="link" :d="link.d" pathLength="1" :stroke-dasharray="link.drawn < 1 ? '1 1' : undefined" :stroke-dashoffset="link.drawn < 1 ? 1 - link.drawn : undefined" :visibility="link.drawn > 0 ? undefined : 'hidden'" />
                <path class="arrow" :d="link.arrow" :opacity="Math.max(0, link.drawn * 5 - 4)" />
              </template>
            </g>
            <path v-for="link in links" :key="link.key" class="lit" :class="{ 'is-lit': link.lit }" :d="link.d + link.arrow" />
            <g v-for="mark in marks" :key="mark.i" class="row" :class="{ 'is-dimmed': isDimmed(mark.i) }">
              <path v-if="mark.diamond" class="diamond" :d="mark.diamond" :fill="mark.color" :stroke="mark.color" />
              <template v-else-if="mark.width >= 0">
                <rect class="bar" :x="mark.x" :y="mark.y" :width="mark.width" :height="barHeight" :rx="mark.radius" :fill="mark.paint" :fill-opacity="mark.rest" />
                <!-- Cut off by its own <svg>, so its corners are those of the bar. -->
                <svg v-if="mark.done >= 0" class="done" :x="mark.x" :y="mark.y" :width="mark.done" :height="barHeight">
                  <rect :width="mark.width" :height="barHeight" :rx="mark.radius" :fill="mark.color" :fill-opacity="mark.full" />
                </svg>
              </template>
              <g v-if="mark.deadline !== null" class="deadline" :class="{ 'is-late': mark.late }" :opacity="mark.grown">
                <path class="edge" :d="mark.flag" /><path class="pole" :d="mark.flag" />
              </g>
            </g>
          </ChartFrame>
          <div v-if="!loading" class="over" aria-hidden="true">
            <template v-if="ticks">
              <!-- The name of the month stays in sight while the plan scrolls. -->
              <div v-for="cell in ticks.big" :key="`b${cell.from}`" class="big" :style="{ left: `${cell.x}px`, width: `${cell.width}px` }"><span class="text">{{ cell.label }}</span></div>
              <span v-for="tick in ticks.small" :key="`s${tick.at}`" class="small text" :style="{ left: `${tick.x + 6}px` }">{{ tick.label }}</span>
            </template>
            <div
              v-for="own in ownNames" :key="`n${own.i}`" class="own" :class="{ 'is-dimmed': isDimmed(own.i), 'is-before': 'before' in own }"
              :style="{ left: `${own.x}px`, width: `${own.width}px`, top: `${rowTop(own.i)}px`, height: `${rowHeight}px` }"
            >
              <span class="text" :style="{ opacity: marks[own.i]!.grown }">{{ own.text }}</span>
            </div>
          </div>
        </div>
      </div>
      <ChartTooltip :tip="loading ? null : tip" :width="room" :height />
    </div>
  </div>
</template>

<style scoped>
.remco-gantt-chart {
  position: relative;
  min-width: 0;
  color: var(--remco-chart-ink, currentcolor);
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
  margin: 0 0 16px;
  padding: 0;
  list-style: none;
  font-size: 13px;
  line-height: 1.4;
}

.legend li {
  display: flex;
  gap: 8px;
  align-items: center;
  margin: 0;
  padding: 0;
}

.swatch {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 3px;
}

.area {
  position: relative;
  display: flex;
}

/* ---- Names beside the plan ---- */
.names {
  position: relative;
  flex: none;
  max-width: 34%;
}

.name {
  position: absolute;
  left: 0;
  display: flex;
  align-items: center;
  box-sizing: border-box;
  width: 100%;
  padding-right: 10px;
  transition: opacity 0.35s ease;
}

.name .text {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: 13px;
  line-height: 16px;
  overflow-wrap: anywhere;
}

.name .text.is-short {
  -webkit-line-clamp: 1;
}

/* ---- The plan, which scrolls when it is wider than the page ---- */
.scroller {
  --fade-left: var(--left, 0px);
  --fade-right: var(--right, 0px);

  flex: 1;
  min-width: 0;
  overflow: auto hidden;
  overscroll-behavior-x: contain;
  /* The wide plan never makes the page or a grid around it wider. */
  contain: inline-size;
  scrollbar-width: none;
  mask-image: linear-gradient(to right, transparent, #000 var(--fade-left), #000 calc(100% - var(--fade-right)), transparent);
}

.wide {
  position: relative;
}

/* ChartFrame keeps sideways swipes for itself. Here they scroll. */
.scroller :deep(.plot) {
  touch-action: pan-x pan-y;
}

.scroller :deep(.plot:focus-visible) {
  outline-offset: -2px;
}

.over {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.big,
.small {
  position: absolute;
  color: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  line-height: 16px;
  white-space: nowrap;
}

.big {
  top: 0;
}

.big .text {
  position: sticky;
  left: 14px;
  margin-left: 6px;
  color: var(--remco-chart-ink, currentcolor);
}

.small {
  top: 26px;
}

.own {
  position: absolute;
  display: flex;
  align-items: center;
  transition: opacity 0.35s ease;
}

.own.is-before {
  justify-content: flex-end;
}

.own .text {
  position: sticky;
  left: 16px;
  overflow: hidden;
  max-width: 100%;
  color: var(--remco-chart-ink, currentcolor);
  font-size: 13px;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ---- The marks ---- */
.weekends {
  fill: var(--remco-gantt-chart-weekend, color-mix(in srgb, currentcolor 5%, transparent));
}

.row,
.links {
  transition: opacity 0.35s ease;
}

.is-dimmed {
  opacity: 0.25;
}

.diamond {
  stroke-width: 3;
  stroke-linejoin: round;
}

.links {
  opacity: 0.55;
}

.links.is-dimmed {
  opacity: 0.18;
}

.link,
.arrow,
.lit {
  fill: none;
  stroke: var(--remco-gantt-chart-link, currentcolor);
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.lit {
  opacity: 0;
  transition: opacity 0.35s ease;
}

.lit.is-lit {
  opacity: 1;
}

.edge,
.pole {
  stroke-linejoin: round;
  stroke-linecap: round;
}

/* A thin edge, so the flag also stands out on top of a bar. */
.edge {
  fill: var(--remco-chart-surface, Canvas);
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 5;
}

.pole {
  fill: currentcolor;
  stroke: currentcolor;
  stroke-width: 1.5;
}

.is-late .pole {
  fill: var(--remco-gantt-chart-late, #ea4b4b);
  stroke: var(--remco-gantt-chart-late, #ea4b4b);
}

.today path {
  fill: none;
  stroke: var(--remco-chart-ink, currentcolor);
  stroke-width: 1.5;
}

.today text {
  fill: var(--remco-chart-ink, currentcolor);
  font-size: 12px;
  font-weight: 600;
}
</style>
