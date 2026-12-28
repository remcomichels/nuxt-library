<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, useId, watch } from 'vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { easeOut, formatCompact, formatNumber, labelWidth } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'
import { connected, layoutSankey } from './sankeyLayout'
import type { SankeyLayout } from './sankeyLayout'
import { bandPath, bandTopAt, FRONT, runningPath } from './sankeyShapes'

const props = withDefaults(defineProps<{
  /** One object per flow, such as { from: 'Farm', to: 'Market', value: 120 }. */
  links: Array<{ from: string, to: string, value: number | null }>
  /** Names and colours. A step that isn't listed shows its id. */
  nodes?: Array<{ id: string, label?: string, color?: string }>
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  nodeWidth?: number
  gap?: number
  bend?: number
  align?: 'edges' | 'start'
  bandColor?: 'gradient' | 'source' | 'target'
  values?: boolean
  /** The headings of the table for screen readers. */
  columns?: string[]
  /** Shows a placeholder instead of the chart. When it turns off, the entrance plays. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  nodes: () => [], height: 320, nodeWidth: 10, gap: 18, bend: 0.5, align: 'edges', bandColor: 'gradient', values: true,
  columns: () => ['From', 'To', 'Value'], loading: false, duration: 1.8, start: 85, format: undefined,
})

interface Box { column: number, top: number, size: number }
interface Band { size: number, tops: number[] }
interface Shown { nodes: Map<string, Box>, bands: Map<string, Band>, labelSpace: number }

const NEUTRAL = 'var(--remco-sankey-chart-neutral, #8a8a8a)'
const LABEL_GAP = 8
const LINE = 16

const id = useId()
const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)

const flows = computed(() => props.links.map(({ from, to, value }) => ({ from: String(from ?? ''), to: String(to ?? ''), value })))
const layout = computed(() => layoutSankey(flows.value, { height: Math.max(1, props.height), gap: props.gap, align: props.align }))

// Only the places where a flow starts get a colour of their own accord: with a colour for
// every step it would be a rainbow. A listed node without flows keeps its colour reserved.
const looks = computed(() => {
  const arrivals = new Set(layout.value.bands.map(band => band.to))
  const listed = new Map(props.nodes.map(node => [String(node.id), node]))
  let sources = 0
  return new Map([...new Set([...listed.keys(), ...layout.value.nodes.map(node => node.id)])].map((name) => {
    const own = listed.get(name)
    return [name, { label: own?.label ?? name, color: arrivals.has(name) ? own?.color || NEUTRAL : chartColor(sources++, own?.color) }]
  }))
})
const nameOf = (node: string) => looks.value.get(node)?.label ?? node
const colorOf = (node: string) => looks.value.get(node)?.color ?? NEUTRAL

/** Every band with a key that stays the same when only the numbers change. */
const bands = computed(() => {
  const seen = new Map<string, number>()
  return layout.value.bands.map((band) => {
    const pair = JSON.stringify([band.from, band.to])
    const nth = seen.get(pair) ?? 0
    seen.set(pair, nth + 1)
    return { ...band, key: `${pair}${nth}` }
  })
})

// ---- Gliding to new data. By name, so a node stays itself when others come and go.
const target = computed<Shown>(() => ({
  nodes: new Map(layout.value.nodes.map(({ id: node, column, top, size }) => [node, { column, top, size }])),
  bands: new Map(bands.value.map(({ key, size, stops }) => [key, { size, tops: stops.map(stop => stop.top) }])),
  labelSpace: labelWidth(layout.value.nodes.filter(node => node.column === layout.value.columns - 1).map(node => nameOf(node.id)), 13) + LABEL_GAP,
}))
const version = ref(0)
const glide = useSmooth(() => [version.value])
const from = shallowRef(target.value)
let leftAt = 0
let last = target.value

function blend(before: Shown, after: Shown): Shown {
  const t = version.value === leftAt ? 1 : (glide.value[0]! - leftAt) / (version.value - leftAt)
  if (t >= 1) return after
  const mix = (a: number | undefined, b: number) => a === undefined ? b : a + (b - a) * t
  return {
    // Something new grows from nothing, around its own middle.
    nodes: new Map([...after.nodes].map(([node, to]) => {
      const old = before.nodes.get(node) ?? { column: to.column, top: to.top + to.size / 2, size: 0 }
      return [node, { column: mix(old.column, to.column), top: mix(old.top, to.top), size: mix(old.size, to.size) }]
    })),
    bands: new Map([...after.bands].map(([key, to]) => {
      const old = before.bands.get(key)
      const same = old?.tops.length === to.tops.length
      return [key, { size: mix(old?.size ?? 0, to.size), tops: to.tops.map((top, i) => mix(same ? old!.tops[i] : top + to.size / 2, top)) }]
    })),
    labelSpace: mix(before.labelSpace, after.labelSpace),
  }
}
const shown = computed(() => blend(from.value, target.value))
watch(target, (next) => {
  from.value = blend(from.value, last)
  last = next
  leftAt = glide.value[0]!
  version.value++
})

// ---- From columns to pixels.
const labelSpace = computed(() => Math.min(shown.value.labelSpace, width.value * 0.3))
const step = computed(() => Math.max(0, width.value - labelSpace.value - props.nodeWidth) / Math.max(1, layout.value.columns - 1))
const boxes = computed(() => layout.value.nodes.map((node) => {
  const { column, top, size } = shown.value.nodes.get(node.id)!
  return { ...node, x: column * step.value, y: top, height: size, color: colorOf(node.id) }
}))
const shapes = computed(() => bands.value.map((band, i) => {
  const { size, tops } = shown.value.bands.get(band.key)!
  // Two empty pixels between bands and next to nodes, less when a band is very thin.
  const inset = Math.min(1, size / 6)
  const xs = band.stops.map(stop => stop.column * step.value)
  const pieces = tops.slice(1).map((top, p) => ({
    x0: xs[p]! + props.nodeWidth + (p === 0 ? 2 : 0), y0: tops[p]! + inset,
    x1: xs[p + 1]! - (p === tops.length - 2 ? 2 : 0), y1: top + inset,
  }))
  const [source, end] = [colorOf(band.from), colorOf(band.to)]
  return {
    ...band, pieces, thickness: size - 2 * inset, source, end, gradient: `${id}-${i}`,
    fill: props.bandColor === 'source' || source === end ? source : props.bandColor === 'target' ? end : `url(#${id}-${i})`,
  }
}))

// ---- The entrance: one front runs from the first column to the last. Lower flows are a little later.
const LAG = 0.25
const front = computed(() => (1 - Math.cos(Math.PI * progress.value)) / 2 * (layout.value.columns - 1 + FRONT + LAG))
const drawn = computed(() => shapes.value.map(({ stops, pieces, thickness }) => {
  if (progress.value >= 1) return bandPath(pieces, thickness, props.bend)
  const { column, top } = stops[0]!
  return runningPath(pieces, thickness, props.bend, front.value - column - LAG * top / props.height, shapes.value.length > 80 ? 8 : 16)
}))
const arrived = (column: number) => progress.value >= 1 ? 1 : easeOut((front.value - column + 0.05) / (FRONT + LAG))

// ---- Names, only where they fit. The biggest nodes choose first.
function wrap(text: string, room: number, lines: number): string[] {
  const letters = Math.floor(room / labelWidth(['x'], 13))
  if (letters < 4) return []
  const result = ['']
  for (const word of text.split(/\s+/)) {
    const now = result.at(-1)!
    if (!now || now.length + 1 + word.length <= letters || result.length === lines) result[result.length - 1] = now ? `${now} ${word}` : word
    else result.push(word)
  }
  return result.map(line => line.length > letters ? `${line.slice(0, letters - 1).trimEnd()}…` : line)
}
const names = computed(() => {
  const { nodes, columns } = layout.value
  const taken = Array.from({ length: columns }, () => [] as Array<[number, number]>)
  const result = new Map<string, { lines: string[], value: string, height: number }>()
  for (const { id: node, column, top, size, value } of [...nodes].sort((a, b) => b.size - a.size)) {
    const room = (column === columns - 1 ? labelSpace.value : step.value - props.nodeWidth - LABEL_GAP) - LABEL_GAP + 1
    const fits = Math.max(1, Math.floor((size + props.gap) / LINE))
    const number = props.values ? (props.format ?? formatCompact)(value) : ''
    // First with everything there is room for, else only the name on one line.
    for (const most of fits > 1 ? [fits, 1] : [1]) {
      const lines = wrap(nameOf(node), room, Math.min(2, most))
      const withNumber = number !== '' && most > lines.length && labelWidth([number]) <= room
      const height = (lines.length + (withNumber ? 1 : 0)) * LINE
      const y = labelTop(top, size, height)
      if (lines.length === 0 || taken[column]!.some(([a, b]) => y < b && y + height > a)) continue
      taken[column]!.push([y, y + height])
      result.set(node, { lines, value: withNumber ? number : '', height })
      break
    }
  }
  return result
})
const labelTop = (top: number, size: number, height: number) => Math.max(0, Math.min(props.height - height, top + (size - height) / 2))

// ---- Pointing. The arrow keys visit every node, followed by the bands that leave it.
const parts = computed(() => [...layout.value.nodes]
  .sort((a, b) => a.column - b.column || a.top - b.top)
  .flatMap(({ id: node }) => [
    { node },
    ...bands.value.filter(band => band.from === node).sort((a, b) => a.stops[0]!.top - b.stops[0]!.top).map(band => ({ band: band.index })),
  ]))
const lit = computed(() => {
  const part = active.value === null ? undefined : parts.value[active.value]
  return part ? connected(layout.value.bands, part) : null
})

/** Nodes first, in an area of at least 24 pixels; then the band under the pointer, or the nearest within 12. */
function locate(x: number, y: number): number | null {
  const outside = (at: number, start: number, size: number) => Math.max(start - at, at - start - size, 0)
  const closest = <T>(list: T[], distance: (item: T) => number): T | undefined => {
    const [best] = list.map(item => ({ item, away: distance(item) })).filter(({ away }) => away <= 12).sort((a, b) => a.away - b.away)
    return best?.item
  }
  const side = Math.max(2, (24 - props.nodeWidth) / 2)
  const isLast = (column: number) => column === layout.value.columns - 1
  const node = closest(
    boxes.value.filter(box => x >= box.x - side && (x <= box.x + props.nodeWidth + side || isLast(box.column))),
    box => outside(y, box.y, box.height),
  )
  if (node) return parts.value.findIndex(part => 'node' in part && part.node === node.id)
  const band = closest(shapes.value, ({ pieces, thickness }) => {
    const top = bandTopAt(pieces, props.bend, x)
    return top === null ? Infinity : outside(y, top, thickness)
  })
  return band ? parts.value.findIndex(part => 'band' in part && part.band === band.index) : null
}

const show = (value: number | null) => typeof value === 'number' && Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
const tip = computed(() => {
  const part = active.value === null ? undefined : parts.value[active.value]
  if (!part) return null
  if ('node' in part) {
    const box = boxes.value.find(({ id: node }) => node === part.node)!
    return { x: box.x + props.nodeWidth / 2, y: box.y + box.height / 2, title: nameOf(box.id), rows: [{ value: show(box.value), color: box.color }] }
  }
  const { pieces, thickness, from: source, to, value, source: color } = shapes.value.find(({ index }) => index === part.band)!
  const { x0, y0, x1, y1 } = pieces[Math.floor((pieces.length - 1) / 2)]!
  return { x: (x0 + x1) / 2, y: (y0 + y1 + thickness) / 2, title: `${nameOf(source)} → ${nameOf(to)}`, rows: [{ value: show(value), color }] }
})
const table = computed(() => ({
  columns: props.columns,
  rows: flows.value.map(({ from: source, to, value }) => [nameOf(source), nameOf(to), show(value)]),
}))

// Only while developing. The type is written out because items don't know Vite's.
onMounted(() => watch(() => layout.value.loops.join(), (loops) => {
  if (!loops || !(import.meta as { env?: { DEV?: boolean } }).env?.DEV) return
  const left = layout.value.loops.map(i => `${flows.value[i]!.from} → ${flows.value[i]!.to}`)
  console.warn(`[SankeyChart] A Sankey can't show loops. Left out: ${left.join(', ')}.`)
}, { immediate: true }))
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active"
    class="remco-sankey-chart" :label :height :table :tip :locate :count="parts.length" :duration :start :loading placeholder="bars"
  >
    <defs v-if="bandColor === 'gradient'">
      <template v-for="shape in shapes" :key="shape.key">
        <linearGradient
          v-if="shape.source !== shape.end" :id="shape.gradient" gradientUnits="userSpaceOnUse"
          :x1="shape.pieces[0]!.x0" :x2="shape.pieces.at(-1)!.x1" y1="0" y2="0"
        >
          <stop offset="0.1" :style="{ stopColor: shape.source }" />
          <stop offset="0.9" :style="{ stopColor: shape.end }" />
        </linearGradient>
      </template>
    </defs>
    <path
      v-for="(shape, i) in shapes" :key="shape.key" class="band" :d="drawn[i]" :style="{ fill: shape.fill }"
      :class="{ 'is-lit': lit?.bands.has(shape.index), 'is-dimmed': lit && !lit.bands.has(shape.index) }"
    />
    <rect
      v-for="box in boxes" :key="box.id" class="node" :class="{ 'is-dimmed': lit && !lit.nodes.has(box.id) }"
      :x="box.x" :y="box.y + box.height * (1 - arrived(box.column)) / 2" :width="nodeWidth" :height="Math.max(1, box.height) * arrived(box.column)"
      :rx="Math.min(3, nodeWidth / 2, box.height / 2)" :style="{ fill: box.color }"
    />
    <template v-for="box in boxes" :key="box.id">
      <text
        v-if="names.has(box.id)" class="name" :class="{ 'is-lit': lit?.nodes.has(box.id), 'is-dimmed': lit && !lit.nodes.has(box.id) }"
        :y="labelTop(box.y, box.height, names.get(box.id)!.height)" :fill-opacity="arrived(box.column)"
      >
        <tspan v-for="(line, i) in names.get(box.id)!.lines" :key="i" :x="box.x + nodeWidth + LABEL_GAP" :dy="i === 0 ? 12.5 : LINE">{{ line }}</tspan>
        <tspan v-if="names.get(box.id)!.value" class="value" :x="box.x + nodeWidth + LABEL_GAP" :dy="LINE">{{ names.get(box.id)!.value }}</tspan>
      </text>
    </template>
  </ChartFrame>
</template>

<style scoped>
.band {
  opacity: var(--remco-sankey-chart-band-opacity, 0.4);
  transition: opacity 0.25s ease;
}

.band.is-lit {
  opacity: var(--remco-sankey-chart-band-active, 0.65);
}

.band.is-dimmed {
  opacity: 0.08;
}

.node,
.name {
  transition: opacity 0.25s ease;
}

.node.is-dimmed,
.name.is-dimmed {
  opacity: 0.25;
}

.name {
  fill: currentcolor;
  font-size: 13px;
  font-weight: 500;
}

.value {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

/* Lit bands are brighter, so the number on top of them needs more contrast. */
.is-lit .value {
  fill: currentcolor;
}
</style>
