<script setup lang="ts">
import { computed, useId } from 'vue'
import { labelWidth } from './chart'
import { placeGoal, placeNote, placeValues } from './chartExtras'
import type { ChartPoint } from './chart'
import type { ChartArea } from './chartExtras'

// What a chart can have in front of its marks: trend lines, values, notes and
// the selected range. Goes inside a chart's <svg>, after the marks.
const props = withDefaults(defineProps<{
  /** The edges of the plot, in pixels. */
  left: number
  right: number
  top: number
  bottom: number
  /** Straight dashed lines from the left to the right edge. */
  trends?: Array<{ from: number, to: number, color: string, dimmed?: boolean }>
  /** The points that show their value, per series. */
  values?: Array<{ points: ChartPoint[], texts: string[] }>
  /** Puts the values on their points instead of above or below them. */
  inside?: boolean
  notes?: Array<ChartPoint & { text: string, color?: string }>
  /** A dashed line across the whole plot, with a text. */
  goal?: { at: number, label: string, value: string } | null
  /** Where the bars are, so the text of the goal doesn't cover them. Horizontal charts keep 20 pixels free above their bars instead. */
  marks?: ChartArea[]
  /** Values go to the right and names down: turns the goal and the range. */
  horizontal?: boolean
  /** The selected range: from this place to that place. */
  range?: [number, number] | null
  /** Everything fades in once the entrance is over. */
  ready?: boolean
}>(), { trends: () => [], values: () => [], inside: false, notes: () => [], goal: null, marks: () => [], horizontal: false, range: null, ready: true })

const id = useId()
const goalText = computed(() => {
  if (!props.goal || !Number.isFinite(props.goal.at)) return null
  const { at, label, value } = props.goal
  const wide = labelWidth([`${label} ${value}`])
  if (props.horizontal) {
    // Before the line when there is no room after it.
    const before = at + wide + 12 > props.right
    return { x: at + (before ? -8 : 8), y: props.top + 8, anchor: before ? 'end' : 'start', name: label }
  }
  let place = placeGoal(at, wide, props, props.marks)
  let name = label
  if (!place.fits) {
    // The number alone needs less room.
    const short = placeGoal(at, labelWidth([value]), props, props.marks)
    if (short.fits) [place, name] = [short, '']
  }
  return { x: place.x, y: at + (place.below ? 12 : -11), anchor: 'start', name }
})
const labels = computed(() => placeValues(props.values, props, props.inside))
const places = computed(() => props.notes.filter(note => Number.isFinite(note.x) && Number.isFinite(note.y)).map(note => ({ ...note, at: placeNote(note, note.text, props) })))
</script>

<template>
  <g class="front" aria-hidden="true">
    <clipPath v-if="trends.length > 0" :id="`${id}-plot`"><rect :x="left" :y="top - 2" :width="Math.max(0, right - left)" :height="Math.max(0, bottom - top) + 4" /></clipPath>
    <g v-if="range" class="range">
      <template v-if="horizontal">
        <rect :x="left" :y="Math.min(...range)" :width="Math.max(0, right - left)" :height="Math.abs(range[1] - range[0])" />
        <line v-for="(y, i) in range" :key="i" :x1="left" :x2="right" :y1="y" :y2="y" />
      </template>
      <template v-else>
        <rect :x="Math.min(...range)" :y="top" :width="Math.abs(range[1] - range[0])" :height="Math.max(0, bottom - top)" />
        <line v-for="(x, i) in range" :key="i" :x1="x" :x2="x" :y1="top" :y2="bottom" />
      </template>
    </g>
    <g class="appears" :class="{ 'is-in': ready }">
      <g :clip-path="`url(#${id}-plot)`">
        <line v-for="(trend, i) in trends" :key="i" class="trend" :class="{ 'is-dimmed': trend.dimmed }" :x1="left" :x2="right" :y1="trend.from" :y2="trend.to" :stroke="trend.color" />
      </g>
      <g v-if="goal && goalText" class="goal">
        <path :d="horizontal ? `M${goal.at},${top}V${bottom}` : `M${left},${goal.at}H${right}`" />
        <text :x="goalText.x" :y="goalText.y" dy="0.35em" :text-anchor="goalText.anchor">{{ goalText.name }} <tspan>{{ goal.value }}</tspan></text>
      </g>
      <text v-for="(label, i) in labels" :key="i" class="value" :x="label.x" :y="label.y" dy="0.35em" text-anchor="middle">{{ label.text }}</text>
      <g v-for="(note, i) in places" :key="i" class="note">
        <path :d="`M${note.x},${note.y + (note.at.below ? 8 : -8)}V${note.at.y + (note.at.below ? -10 : 8)}`" />
        <circle :cx="note.x" :cy="note.y" r="5" :stroke="note.color ?? 'currentcolor'" />
        <text :x="note.at.x" :y="note.at.y" dy="0.2em" text-anchor="middle">{{ note.text }}</text>
      </g>
    </g>
  </g>
</template>

<style scoped>
.front {
  pointer-events: none;
}

.range rect {
  fill: currentcolor;
  fill-opacity: 0.08;
}

.range line {
  stroke: currentcolor;
  stroke-opacity: 0.6;
}

.trend {
  stroke-width: 1.5;
  stroke-dasharray: 6 5;
  stroke-linecap: round;
  opacity: 0.75;
  transition: opacity 0.35s ease;
}

.trend.is-dimmed {
  opacity: 0.2;
}

text {
  fill: currentcolor;
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 4;
  stroke-linejoin: round;
  paint-order: stroke;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.goal path {
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.5;
  stroke-opacity: 0.8;
  stroke-dasharray: 5 5;
}

.goal tspan {
  font-weight: 600;
}

.note text {
  font-weight: 500;
}

.note path {
  fill: none;
  stroke: currentcolor;
  stroke-opacity: 0.6;
}

.note circle {
  fill: var(--remco-chart-surface, Canvas);
  stroke-width: 2.5;
}

/* Only a transition on the way in: before the entrance it hides at once. */
.appears {
  opacity: 0;
}

.appears.is-in {
  opacity: 1;
  transition: opacity 0.45s ease-out;
}

@media (prefers-reduced-motion: reduce) {
  .appears.is-in,
  .trend {
    transition: none;
  }
}
</style>
