<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import CardStage from '../_shared/CardStage.vue'
import type { Picture, Scene, View } from '../_shared/cardRenderer'
import { arrangeWall, fitWall, nearestCard, sizesOf } from './wall'
import type { Fit, WallSettings } from './wall'

const props = withDefaults(defineProps<{
  /** The pictures: { src, alt, href }. */
  images: Picture[]
  /** Name of the gallery for screen readers. */
  label?: string
  /** Which way the wall moves. */
  direction?: 'sideways' | 'up'
  /** Every other row or column goes the other way. */
  alternate?: boolean
  /** 'sphere' curves both ways, 'barrel' only from top to bottom. */
  shape?: 'sphere' | 'barrel'
  /** From -100 (around you) to 100 (bulging towards you). 0 is flat. */
  curve?: number
  /** Width of a card, in % of the shortest side of the gallery. */
  cardSize?: number
  /** Width divided by height of a card. */
  ratio?: number
  /** Space between the cards, in % of the shortest side of a card. */
  gap?: number
  /** How far every other row or column is moved along, in cards. */
  shift?: number
  /** Round corners, in % of the shortest side of a card. */
  rounding?: number
  /** Leans the wall forward or backward, in degrees. */
  tilt?: number
  /** Strength of the 3D effect, from 1 to 100. */
  closeness?: number
  /** How much the pictures fade out at the edges, from 0 to 1. */
  edge?: number
  /** Cards per second. Negative goes the other way. */
  speed?: number
  /** Stops the movement. For your own pause button. */
  paused?: boolean
  /** Seconds it glides on after you let go. */
  smoothing?: number
}>(), {
  label: 'Gallery',
  direction: 'sideways',
  alternate: true,
  shape: 'sphere',
  curve: -85,
  cardSize: 22,
  ratio: 1.7,
  gap: 8,
  shift: 0,
  rounding: 8,
  tilt: 0,
  closeness: 50,
  edge: 0,
  speed: 0.25,
  paused: false,
  smoothing: 0.9,
})

defineEmits<{ select: [index: number, event: MouseEvent] }>()

const stage = useTemplateRef<InstanceType<typeof CardStage>>('stage')

const settings = computed<WallSettings>(() => ({
  count: props.images.length,
  cardSize: props.cardSize,
  ratio: props.ratio,
  gap: props.gap,
  direction: props.direction,
  alternate: props.alternate,
  shape: props.shape,
  curve: props.curve,
  shift: props.shift,
  tilt: props.tilt,
  closeness: props.closeness,
}))

/** The curve that fits stays the same until the frame or a setting changes. */
let fitted: { width: number, height: number, settings: WallSettings, fit: Fit } | undefined

function fitNow(view: View): Fit {
  const { width, height } = view
  if (fitted?.width !== width || fitted.height !== height || fitted.settings !== settings.value) {
    fitted = { width, height, settings: settings.value, fit: fitWall(view, settings.value) }
  }
  return fitted.fit
}

/** The stage only moves `x` to a picture. This moves the wall up or down along with it, from `start` to `end`. */
let glide = { start: 0, end: 0, from: 0, to: 0, done: 1 }
let lastX = 0

function withGlide(view: View): View {
  const { start, end, from, to } = glide
  if (glide.done < 1) glide.done = Math.max(glide.done, Math.min(1, (view.x - start) / (end - start)))
  return { ...view, y: view.y + from + (to - from) * glide.done }
}

function arrange(view: View): Scene {
  lastX = view.x
  return props.images.length === 0 ? { cards: [] } : arrangeWall(withGlide(view), settings.value, fitNow(view))
}

function find(image: number, view: View): number {
  const from = withGlide({ ...view, x: lastX }).y - view.y
  const { stepX } = sizesOf(view, settings.value)
  const { x, y } = nearestCard(image, { ...view, y: view.y + from }, settings.value)
  const end = view.x + x / stepX
  // A card that is in the middle already stays there.
  if (Math.abs(end - lastX) < 0.01) return end
  glide = { start: lastX, end, from, to: from - y / stepX, done: 0 }
  return end
}

defineExpose({
  next: () => stage.value?.next(),
  previous: () => stage.value?.previous(),
  goTo: (image: number) => stage.value?.goTo(image),
})
</script>

<template>
  <CardStage
    ref="stage"
    class="remco-curved-wall"
    :images="images"
    :label="label"
    :arrange="arrange"
    :spacing="view => sizesOf(view, settings).stepX"
    :find="find"
    drag="both"
    :ratio="ratio"
    :rounding="rounding"
    :closeness="closeness"
    :dim="Math.max(0, curve) / 140"
    :edge="edge"
    :speed="speed"
    :paused="paused"
    :smoothing="smoothing"
    @select="(index, event) => $emit('select', index, event)"
  />
</template>
