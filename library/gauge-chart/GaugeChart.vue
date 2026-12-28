<script setup lang="ts">
import { computed, ref } from 'vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { enter, formatCompact, formatNumber, labelWidth, onCircle } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'

const props = withDefaults(defineProps<{
  /** null when there is no value (yet). */
  value: number | null
  min?: number
  max?: number
  /** What the chart shows, for screen readers. */
  label: string
  caption?: string
  target?: number
  targetLabel?: string
  /** Parts of the range, from low to high. Each runs from the end of the previous one up to and including `to`. */
  zones?: Array<{ to: number, label: string, color?: string }>
  variant?: 'ticks' | 'solid'
  /** How much of the circle it uses, in degrees. */
  sweep?: number
  thickness?: number
  height?: number
  legend?: boolean
  /** Shows a placeholder instead of the chart. When it turns off, the entrance plays. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  min: 0, max: 100, caption: '', target: undefined, targetLabel: 'Target', zones: () => [], variant: 'ticks', sweep: 240, thickness: 20,
  height: 300, legend: true, loading: false, duration: 1.6, start: 85, format: undefined,
})

/** How far the ticks around the value stick out. */
const CREST = 10
const TICK_SPACE = 7.5

const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
const round = (value: number) => Math.round(value * 100) / 100
const known = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value)
const cut = (text: string, room: number, fontSize: number) => {
  const count = Math.max(1, Math.floor(room / fontSize / 0.56))
  return text.length > count ? `${text.slice(0, count - 1).trimEnd()}…` : text
}

// The numbers
const low = computed(() => Math.min(props.min, props.max))
const high = computed(() => Math.max(props.min, props.max))
const smooth = useSmooth(() => [known(props.value) ? props.value : Number.NaN, low.value, high.value, known(props.target) ? props.target : Number.NaN])
/** The value on its way: it counts up from the lowest one during the entrance. */
const counted = computed(() => smooth.value[1]! + (smooth.value[0]! - smooth.value[1]!) * enter(progress.value))
/** The place on the arc, from 0 to 1. NaN stays NaN. */
const partOf = (value: number) => {
  const [, from, to] = smooth.value as [number, number, number]
  return to > from ? clamp((value - from) / (to - from)) : value * 0
}
const show = (value: number) => (props.format ?? formatNumber)(value)
const number = computed(() => {
  if (!known(props.value) || !Number.isFinite(counted.value)) return '–'
  // As many decimals as the real value, so the text doesn't jump while it counts.
  const digits = formatNumber(props.value).split('.')[1]?.length ?? 0
  const value = progress.value === 1 && smooth.value[0] === props.value ? props.value : Number(counted.value.toFixed(digits))
  if (props.format) return props.format(value)
  return Math.abs(props.value) >= 1e12 ? formatCompact(value) : (value + 0).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
})
/** "23 kn" becomes 23 with a small kn, and 40% gets a small percent sign. */
const split = (text: string): [string, string] => {
  const match = /^(.*\d)(\s.+|%)$/.exec(text)
  return match ? [match[1]!, match[2]!.trim()] : [text, '']
}

const areas = computed(() => {
  let from = low.value
  return props.zones.map((zone, i) => ({ ...zone, color: chartColor(i, zone.color) }))
    .sort((a, b) => a.to - b.to)
    .map((zone) => {
      const part = { ...zone, from, to: clamp(zone.to, from, high.value) }
      from = part.to
      return part
    })
})
const zoneAt = (value: number) => {
  if (!Number.isFinite(value) || areas.value.length === 0) return -1
  return areas.value.findIndex(zone => clamp(value, low.value, high.value) <= zone.to)
}
/** The coloured parts of the arc: the zones, and what is left after the last one. */
const parts = computed(() => {
  const list = areas.value.map((zone, i) => ({ index: i, from: partOf(zone.from), to: partOf(zone.to), color: zone.color }))
  const end = list.at(-1)?.to ?? 0
  if (end < 1) list.push({ index: -1, from: end, to: 1, color: list.length > 0 ? 'var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent))' : chartColor(0) })
  return list.filter(part => part.to > part.from)
})
const highlighted = computed(() => focused.value ?? (active.value !== null && active.value < areas.value.length ? active.value : null))
const isDimmed = (index: number) => highlighted.value !== null && highlighted.value !== index

// The size
const turn = computed(() => clamp(Number(props.sweep) || 240, 180, 360) / 360)
const hasTarget = computed(() => known(props.target))
const targetPart = computed(() => partOf(smooth.value[3]!))
const turnAt = (part: number) => (part - 0.5) * turn.value
const ends = computed(() => [low.value, high.value].map(props.format ?? formatCompact))
const place = computed(() => {
  const crest = props.variant === 'ticks' ? CREST : 4
  /** How far the arc hangs below its middle: 0 for half a circle, 1 for a whole one. */
  const drop = -Math.cos(turn.value * Math.PI)
  // The name of the target only needs room above the arc when it is near the top.
  const up = Math.cos(turnAt(targetPart.value) * Math.PI * 2)
  const top = crest + 2 + (hasTarget.value ? Math.max(0, (100 + crest) * (up - 1) + 9 * up + 13) : 0)
  const bottom = drop * crest + (hasTarget.value || turn.value < 0.92 ? 24 : 2)
  let outer = Math.max(10, Math.min(width.value / 2 - crest - 4, (props.height - top - bottom) / (1 + drop)))

  // Beside the arc the name of the target only fits on wide screens. Else just its value.
  let targetText = ''
  if (hasTarget.value) {
    const side = Math.abs(onCircle(0, 0, 1, turnAt(targetPart.value)).x)
    const roomFor = (text: string) => side < 0.3 ? outer : (width.value / 2 - labelWidth([text])) / side - crest - 10
    const long = `${props.targetLabel} ${show(props.target!)}`.trim()
    targetText = roomFor(long) >= outer ? long : show(props.target!)
    outer = Math.max(10, Math.min(outer, roomFor(targetText)))
  }
  const thick = clamp(props.thickness, 1, outer * 0.5)
  const free = props.height - top - bottom - outer * (1 + drop)
  return { cx: width.value / 2, cy: top + outer + free / 2, outer, inner: outer - thick, crest, drop, targetText }
})
const at = (radius: number, part: number) => onCircle(place.value.cx, place.value.cy, radius, turnAt(part))

// The arc
/** A ring segment with 1px of space on both sides, and rounded corners at its end when asked. */
function segment(from: number, to: number, rounded: boolean): string {
  const { cx, cy, inner, outer } = place.value
  const angle = (part: number, radius: number, shift: number) => turnAt(part) + shift / (radius * Math.PI * 2)
  const length = (to - from) * turn.value * Math.PI * 2 * inner - 2
  if (!(length > 0)) return ''
  const corner = rounded ? Math.min(4, (outer - inner) / 2, length) : 0
  const point = (radius: number, part: number, shift: number) => {
    const { x, y } = onCircle(cx, cy, radius, angle(part, radius, shift))
    return `${round(x)},${round(y)}`
  }
  const large = (radius: number) => angle(to, radius, -1 - corner) - angle(from, radius, 1) > 0.5 ? 1 : 0
  return `M${point(outer, from, 1)}A${round(outer)},${round(outer)} 0 ${large(outer)} 1 ${point(outer, to, -1 - corner)}`
    + `Q${point(outer, to, -1)} ${point(outer - corner, to, -1)}L${point(inner + corner, to, -1)}`
    + `Q${point(inner, to, -1)} ${point(inner, to, -1 - corner)}A${round(inner)},${round(inner)} 0 ${large(inner)} 0 ${point(inner, from, 1)}Z`
}
const valuePart = computed(() => partOf(counted.value))
const segments = computed(() => props.variant !== 'solid' ? [] : parts.value.map((part) => {
  const end = Math.min(part.to, valuePart.value)
  return { ...part, track: segment(part.from, part.to, part.to === 1), lit: end > part.from ? segment(part.from, end, end === valuePart.value) : '' }
}))
const ticks = computed(() => {
  if (props.variant === 'solid') return []
  const { inner, outer, crest } = place.value
  const count = Math.max(12, Math.round(turn.value * Math.PI * 2 * outer / TICK_SPACE))
  const lit = valuePart.value * count
  return Array.from({ length: count }, (_, i) => {
    const middle = (i + 0.5) / count
    const part = parts.value.find(({ to }) => middle <= to) ?? parts.value.at(-1)!
    const far = Number.isFinite(lit) ? i + 0.5 - lit : Infinity
    const a = at(inner, middle)
    const b = at(outer + crest * Math.exp(-((far / 2.2) ** 2)), middle)
    return { x1: round(a.x), y1: round(a.y), x2: round(b.x), y2: round(b.y), color: part.color, index: part.index, opacity: round(0.32 + 0.68 * clamp(0.5 - far)) }
  })
})

// The texts
const middle = computed(() => {
  const { cy, inner, drop } = place.value
  const radius = inner - 8
  const state = areas.value[zoneAt(counted.value)]
  const chord = (y: number) => 2 * Math.sqrt(Math.max(0, radius ** 2 - (y - cy) ** 2))
  const budget = radius * (0.88 + 0.6 * drop)
  // Too small for everything? Then first the caption goes, then the state.
  const stateHeight = areas.value.length > 0 && budget > 50 ? 32 : 0
  let captionLines = props.caption && budget - stateHeight > 50 ? 1 : 0
  if (captionLines && budget - stateHeight > 90 && labelWidth([props.caption], 13) > radius * 1.5) captionLines = 2

  // Room for the longest text it will show, so the size stays the same while it counts.
  const texts = [known(props.value) ? show(props.value) : '–', show(low.value), show(high.value), number.value].map(split)
  const em = Math.max(...texts.map(([main, unit]) => [...main].reduce((sum, char) => sum + (/[.,:' ]/.test(char) ? 0.3 : 0.6), 0) + (unit ? 0.1 + unit.length * 0.6 * 0.4 : 0)))
  // Without a state in between, the caption keeps some distance from the number.
  const gap = stateHeight || (captionLines > 0 ? 8 : 0)
  const rows = gap + captionLines * 18
  let size = Math.max(8, Math.min(radius * 0.72, (budget - rows) / 0.74))
  let top = 0
  for (; ; size *= 0.95) {
    const total = size * 0.74 + rows
    top = cy - total / 2 - total / 2 * (1 - drop)
    if (size <= 8 || em * size <= Math.min(chord(top), chord(top + size * 0.74)) * 0.94) break
  }
  const baseline = top + size * 0.74
  const captionTop = baseline + gap
  const lines: string[] = []
  if (captionLines > 0) {
    const room = Math.min(chord(captionTop), chord(captionTop + captionLines * 18))
    const words = props.caption.split(' ')
    let first = words.shift() ?? ''
    while (captionLines === 2 && words.length > 0 && labelWidth([`${first} ${words[0]}`], 13) <= room) first += ` ${words.shift()}`
    lines.push(cut(captionLines === 2 ? first : props.caption, room, 13))
    if (captionLines === 2 && words.length > 0) lines.push(cut(words.join(' '), room, 13))
  }
  return {
    size: round(size), baseline: round(baseline), stateY: round(baseline + 29), captionY: round(captionTop + 19), lines,
    state: stateHeight > 0 && state ? { color: state.color, text: cut(state.label, chord(baseline + 29) - 20, 15) } : null,
  }
})
const numberParts = computed(() => split(number.value))

const targetMark = computed(() => {
  if (!hasTarget.value) return null
  const { inner, outer, crest, cx, targetText } = place.value
  const from = at(inner - 4, targetPart.value)
  const to = at(outer + crest, targetPart.value)
  const text = at(outer + crest + 9, targetPart.value)
  const side = (text.x - cx) / (outer + crest + 9)
  const anchor: 'start' | 'middle' | 'end' = Math.abs(side) < 0.3 ? 'middle' : side > 0 ? 'start' : 'end'
  return { from, to, x: round(text.x), y: round(text.y + 4), anchor, text: targetText }
})
const endLabels = computed(() => {
  const { cy, inner, outer, crest, drop } = place.value
  const y = cy + drop * (outer + crest) + 18
  const list = ends.value.map((text, i) => {
    const half = labelWidth([text]) / 2
    return { text, half, y: round(y), x: round(clamp(at((inner + outer) / 2, i).x, half, Math.max(half, width.value - half))) }
  })
  if (list[1]!.x - list[0]!.x < list[0]!.half + list[1]!.half + 12) return []
  const mark = targetMark.value
  if (!mark) return list
  const wide = labelWidth([mark.text])
  const left = mark.x - (mark.anchor === 'start' ? 0 : mark.anchor === 'end' ? wide : wide / 2)
  return list.filter(({ x, half }) => Math.abs(y - mark.y) > 14 || x + half + 4 < left || x - half - 4 > left + wide)
})

// Pointing at it: first the zones, then the target.
const count = computed(() => areas.value.length + (hasTarget.value ? 1 : 0))
function locate(x: number, y: number): number | null {
  const { cx, cy, inner, outer, crest } = place.value
  const distance = Math.hypot(x - cx, y - cy)
  if (distance < inner - 14 || distance > outer + crest + 14) return null
  const angle = Math.atan2(x - cx, cy - y) / (Math.PI * 2)
  const part = angle / turn.value + 0.5
  const pixels = turn.value * Math.PI * 2 * outer
  if (hasTarget.value && Math.abs(part - targetPart.value) * pixels < 12) return areas.value.length
  if (part * pixels < -12 || (part - 1) * pixels > 12) return null
  const found = parts.value.find(({ to }) => clamp(part) <= to)?.index ?? -1
  return found < 0 ? null : found
}
const tip = computed(() => {
  if (active.value === null) return null
  const zone = areas.value[active.value]
  const { inner, outer } = place.value
  if (zone) {
    const { x, y } = at((inner + outer) / 2, (partOf(zone.from) + partOf(zone.to)) / 2)
    return { x, y, title: zone.label, rows: [{ value: `${show(zone.from)} – ${show(zone.to)}`, color: zone.color }] }
  }
  if (!hasTarget.value) return null
  return { ...at((inner + outer) / 2, targetPart.value), rows: [{ label: props.targetLabel, value: show(props.target!) }] }
})
/** With enough room the tooltip goes outside the arc, so it doesn't cover the number. */
const tipSide = computed(() => {
  if (!tip.value) return ''
  const { x, title = '', rows } = tip.value
  const row = rows[0]!
  const needs = Math.max(labelWidth([title], 13), labelWidth([row.value + ('label' in row ? row.label : '')], 13) + 20) + 24 + 14
  if (Math.min(x, width.value - x) < needs) return ''
  return x > width.value / 2 ? 'is-tip-right' : 'is-tip-left'
})

// For screen readers it is one value with its range.
const stateLabel = computed(() => known(props.value) ? areas.value[zoneAt(props.value)]?.label : undefined)
const valueText = computed(() => known(props.value) ? show(props.value) : '–')
const spokenLabel = computed(() => [
  `${props.label}: ${valueText.value}`, stateLabel.value, `${show(low.value)} – ${show(high.value)}`,
  hasTarget.value ? `${props.targetLabel} ${show(props.target!)}` : '',
].filter(Boolean).join(', '))
const table = computed(() => {
  const cells: Array<[string, string]> = [['Value', valueText.value], ['Min', show(low.value)], ['Max', show(high.value)]]
  if (stateLabel.value) cells.push(['State', stateLabel.value])
  if (hasTarget.value) cells.push([props.targetLabel, show(props.target!)])
  return { columns: cells.map(cell => cell[0]), rows: [cells.map(cell => cell[1])] }
})
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused"
    class="remco-gauge-chart" :class="tipSide" :label="spokenLabel" :height :table :tip :locate :count :duration :start :loading placeholder="circle"
    :legend="legend ? areas.map(zone => ({ label: zone.label, color: zone.color })) : []"
  >
    <g v-for="(part, i) in segments" :key="`part-${i}`" class="part" :class="{ 'is-dimmed': isDimmed(part.index) }" :fill="part.color">
      <path class="track" :d="part.track" />
      <path v-if="part.lit" class="lit" :d="part.lit" />
    </g>
    <line
      v-for="(tick, i) in ticks" :key="`tick-${i}`" class="tick" :class="{ 'is-dimmed': isDimmed(tick.index) }"
      :x1="tick.x1" :y1="tick.y1" :x2="tick.x2" :y2="tick.y2" :stroke="tick.color" :stroke-opacity="tick.opacity"
    />
    <g v-if="targetMark" class="target">
      <line class="halo" :x1="targetMark.from.x" :y1="targetMark.from.y" :x2="targetMark.to.x" :y2="targetMark.to.y" />
      <line class="mark" :x1="targetMark.from.x" :y1="targetMark.from.y" :x2="targetMark.to.x" :y2="targetMark.to.y" />
      <text class="target-label" :x="targetMark.x" :y="targetMark.y" :text-anchor="targetMark.anchor">{{ targetMark.text }}</text>
    </g>
    <text v-for="end in endLabels" :key="end.x" class="end" :x="end.x" :y="end.y">{{ end.text }}</text>
    <text class="number" :x="place.cx" :y="middle.baseline" :font-size="middle.size">{{ numberParts[0] }}<tspan v-if="numberParts[1]" class="unit" dx="0.25em" :font-size="middle.size * 0.4">{{ numberParts[1] }}</tspan></text>
    <text v-if="middle.state" class="state" :x="place.cx" :y="middle.stateY"><tspan :fill="middle.state.color" font-size="10" dy="-1.5">●</tspan><tspan dx="7" dy="1.5">{{ middle.state.text }}</tspan></text>
    <text v-for="(line, i) in middle.lines" :key="`line-${i}`" class="caption" :x="place.cx" :y="middle.captionY + i * 18">{{ line }}</text>
  </ChartFrame>
</template>

<style scoped>
.remco-gauge-chart :deep(.legend) {
  justify-content: center;
}

.remco-gauge-chart.is-tip-right :deep(.tip) {
  translate: calc(100% + 40px);
}

.remco-gauge-chart.is-tip-left :deep(.tip) {
  translate: calc(-100% - 40px);
}

.part,
.tick {
  transition: opacity 0.35s ease;
}

.track {
  opacity: 0.32;
}

.tick {
  stroke-width: 2.5;
  stroke-linecap: round;
}

.is-dimmed {
  opacity: 0.25;
}

.halo {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 7;
}

.mark {
  stroke: var(--remco-chart-ink, currentcolor);
  stroke-width: 2;
}

text {
  fill: var(--remco-chart-ink, currentcolor);
  text-anchor: middle;
}

.target-label {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.target-label[text-anchor='start'] {
  text-anchor: start;
}

.target-label[text-anchor='end'] {
  text-anchor: end;
}

.end {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.number {
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.04em;
}

.unit {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  letter-spacing: 0;
}

.state {
  font-size: 15px;
  font-weight: 500;
}

.caption {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 13px;
}
</style>
