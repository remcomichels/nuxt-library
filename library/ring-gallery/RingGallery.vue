<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import CardStage from '../_shared/CardStage.vue'
import type { Picture, Scene, View } from '../_shared/cardRenderer'

const props = withDefaults(defineProps<{
  /** The pictures: { src, alt, href }. */
  images: Picture[]
  /** Name of the gallery for screen readers. */
  label?: string
  /** 'horizontal' turns sideways, 'vertical' turns from bottom to top. */
  direction?: 'horizontal' | 'vertical'
  /** Diameter of the ring, in % of the shortest side of the gallery. */
  ringSize?: number
  /** Width of a card, in % of the shortest side. Gets smaller when the pictures don't fit. */
  cardSize?: number
  /** Width divided by height of a card. */
  ratio?: number
  /** Round corners, in % of the shortest side of a card. */
  rounding?: number
  /** The cards follow the curve of the ring. */
  bend?: boolean
  /** Leans the ring, so you see into it, in degrees. A vertical ring turns sideways. */
  tilt?: number
  /** Turns the whole ring like a clock, in degrees. */
  roll?: number
  /** Strength of the 3D effect, from 1 to 100. */
  closeness?: number
  /** How much darker the back is, from 0 to 1. */
  dim?: number
  /** Cards per second. Negative goes the other way. */
  speed?: number
  /** Stands still at every card for a moment. */
  stepped?: boolean
  /** Stops the movement. For your own pause button. */
  paused?: boolean
  /** Seconds it glides on after you let go. */
  smoothing?: number
}>(), {
  label: 'Gallery',
  direction: 'horizontal',
  ringSize: 240,
  cardSize: 58,
  ratio: 1,
  rounding: 8,
  bend: true,
  tilt: 0,
  roll: 0,
  closeness: 40,
  dim: 0.7,
  speed: 0.5,
  stepped: true,
  paused: false,
  smoothing: 0.9,
})

defineEmits<{ select: [index: number, event: MouseEvent] }>()

const GAP = 1.06

const stage = useTemplateRef<InstanceType<typeof CardStage>>('stage')
const vertical = computed(() => props.direction === 'vertical')

function sizes(view: View) {
  const radius = view.side * props.ringSize / 200
  const round = 2 * Math.PI * radius
  const count = Math.max(1, props.images.length)
  let width = view.side * props.cardSize / 100
  const along = vertical.value ? width / props.ratio : width
  // With room to spare, all pictures come round more than once. Slightly smaller cards are better than large gaps.
  const cards = count * Math.max(1, Math.floor(round / (count * along * GAP) + 0.3))
  width *= Math.min(1, round / (cards * along * GAP))
  return { radius, width, height: width / props.ratio, cards, step: 2 * Math.PI / cards }
}

function arrange(view: View): Scene {
  const { radius, width, height, cards, step } = sizes(view)
  const bend = props.bend ? 1 / radius : 0
  // Leaning moves the large front further from the middle than the small back. This puts the whole ring back in the middle.
  const lean = props.tilt * Math.PI / 180
  const eye = view.side * 60 / Math.max(1, props.closeness)
  const middle = Math.sin(lean) * Math.cos(lean) * radius * radius / (eye + radius)
  return {
    pivot: -radius,
    tilt: vertical.value ? 0 : props.tilt,
    roll: props.roll,
    far: radius * 2,
    cards: Array.from({ length: cards }, (_, index) => {
      const angle = (index - view.flow - view.x) * step
      const [side, depth] = [Math.sin(angle) * radius, Math.cos(angle) * radius]
      return {
        key: String(index),
        image: index % props.images.length,
        x: vertical.value ? Math.sin(lean) * depth - middle : side,
        y: vertical.value ? -side : middle / Math.cos(lean),
        z: (vertical.value ? Math.cos(lean) * depth : depth) - radius,
        yaw: vertical.value ? lean : angle,
        pitch: vertical.value ? angle : 0,
        bendX: vertical.value ? 0 : bend,
        bendY: vertical.value ? bend : 0,
        width,
        height,
      }
    }),
  }
}

function spacing(view: View): number {
  const { radius, step } = sizes(view)
  return radius * step
}

function find(image: number, view: View): number {
  const count = props.images.length
  const now = view.flow + view.x
  return image + Math.round((now - image) / count) * count - view.flow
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
    class="remco-ring-gallery"
    :images="images"
    :label="label"
    :arrange="arrange"
    :spacing="spacing"
    :find="find"
    :drag="vertical ? 'y' : 'x'"
    :ratio="ratio"
    :rounding="rounding"
    :closeness="closeness"
    :dim="dim"
    :speed="speed"
    :stepped="stepped"
    :paused="paused"
    :smoothing="smoothing"
    @select="(index, event) => $emit('select', index, event)"
  />
</template>
