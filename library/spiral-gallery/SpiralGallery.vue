<script setup lang="ts">
import { useTemplateRef } from 'vue'
import CardStage from '../_shared/CardStage.vue'
import type { Card, Picture, Scene, View } from '../_shared/cardRenderer'

const props = withDefaults(defineProps<{
  /** The pictures: { src, alt, href }. */
  images: Picture[]
  /** Name of the gallery for screen readers. */
  label?: string
  /** Diameter of the spiral, in % of the shortest side of the gallery. */
  size?: number
  /** Height of one full turn, in % of the shortest side. */
  rise?: number
  /** Width of a card, in % of the shortest side. */
  cardSize?: number
  /** Space between two cards, in % of the width of a card. 0 makes one closed band. */
  gap?: number
  /** Width divided by height of a card. */
  ratio?: number
  /** Round corners, in % of the shortest side of a card. */
  rounding?: number
  /** Makes the spiral narrower at the top, or at the bottom when negative. 0 is straight. */
  taper?: number
  /** The cards follow the curve of the spiral. */
  bend?: boolean
  /** Leans the spiral forward or backward, in degrees. */
  tilt?: number
  /** Turns the whole spiral like a clock, in degrees. */
  roll?: number
  /** Strength of the 3D effect, from 1 to 100. */
  closeness?: number
  /** How much darker the back is, from 0 to 1. */
  dim?: number
  /** Cards per second. Positive moves up, negative moves down. */
  speed?: number
  /** Stops the movement. For your own pause button. */
  paused?: boolean
  /** Seconds it glides on after you let go. */
  smoothing?: number
}>(), {
  label: 'Gallery',
  size: 100,
  rise: 62,
  cardSize: 34,
  gap: 8,
  ratio: 1,
  rounding: 6,
  taper: 0,
  bend: true,
  tilt: 8,
  roll: 0,
  closeness: 40,
  dim: 0.6,
  speed: 0.6,
  paused: false,
  smoothing: 0.9,
})

defineEmits<{ select: [index: number, event: MouseEvent] }>()

/** A tapered spiral ends in a point. Cards smaller than this part of their size have faded out. */
const SMALLEST = 0.06

const stage = useTemplateRef<InstanceType<typeof CardStage>>('stage')

function sizes(view: View) {
  const radius = view.side * props.size / 200
  const width = view.side * props.cardSize / 100
  /** From one card to the next, along the curve. */
  const along = width * (1 + Math.max(0, props.gap) / 100)
  return { radius, width, height: width / props.ratio, along, step: along / radius }
}

function arrange(view: View): Scene {
  const { radius, width, height, step } = sizes(view)
  const count = props.images.length
  if (count === 0) return { cards: [] }
  const perRadian = view.side * Math.max(1, props.rise) / 100 / (2 * Math.PI)
  // The same distance as CardStage uses.
  const eye = view.side * 60 / Math.max(1, props.closeness)
  const [tilt, roll] = [props.tilt * Math.PI / 180, props.roll * Math.PI / 180]
  const [halfWidth, halfHeight] = [view.width / 2, view.height / 2]

  // A cone: at the top of the frame the size is 1 - taper, at the bottom 1 + taper. Everything
  // grows together (cards, curve and rise), so the cards keep fitting next to each other.
  const taper = Math.max(-0.95, Math.min(0.95, props.taper)) / (halfHeight * (1 + radius / eye))
  const growth = taper * perRadian
  /** On a cone the cards lean with the side. */
  const lean = -Math.atan(taper * radius)
  const slope = perRadian / radius / Math.cos(lean)
  const angleAt = (y: number) => taper === 0
    ? -y / perRadian
    : Math.log(Math.max(SMALLEST, 1 - taper * y)) / growth

  // How far up and down the spiral somebody can see a card, also at the back when it leans.
  const cardRoom = Math.hypot(width, height + slope * width) * 0.56
  const half = halfHeight * Math.abs(Math.cos(roll)) + halfWidth * Math.abs(Math.sin(roll))
  const steep = Math.abs(Math.sin(tilt))
  const across = Math.max(0.1, Math.cos(tilt) - half * steep / eye)
  const back = (half * radius / eye + radius * steep + cardRoom) / across
  const seen = (half * (1 + radius / eye) / across + back) / Math.max(0.1, 1 - Math.abs(taper) * back)
  const reach = Math.min(seen, view.side * 5)

  const travelled = view.flow + view.x
  const first = Math.ceil(angleAt(reach) / step + travelled)
  const last = Math.floor(angleAt(-reach) / step + travelled)

  const largest = 1 + Math.abs(taper) * reach
  const cards: Card[] = []
  for (let index = first; index <= last; index++) {
    const angle = (index - travelled) * step
    const scale = Math.exp(growth * angle)
    const y = taper === 0 ? -angle * perRadian : (1 - scale) / taper
    const x = Math.sin(angle) * radius * scale
    const z = Math.cos(angle) * radius * scale - radius

    // Leave out what is outside the frame, with room for the whole card.
    const forward = z + radius
    const up = Math.cos(tilt) * y - Math.sin(tilt) * forward
    const depth = Math.sin(tilt) * y + Math.cos(tilt) * forward - radius
    const room = cardRoom * scale
    if (depth + room > eye * 0.98) continue
    const near = eye / (eye - depth - room)
    const far = eye / (eye - depth + room)
    const outside = (at: number, half: number) => Math.max(0, Math.abs(at) - room) * (Math.abs(at) > room ? far : near) > half
    if (outside(Math.cos(roll) * up - Math.sin(roll) * x, halfHeight) || outside(Math.cos(roll) * x + Math.sin(roll) * up, halfWidth)) continue

    cards.push({
      key: String(index),
      image: ((index % count) + count) % count,
      x,
      y,
      z,
      yaw: angle,
      pitch: lean,
      // Without a gap the cards overlap a little, so no light comes through.
      width: (width + (props.gap <= 0 ? 1.5 : 0)) * scale,
      height: height * scale,
      bendX: props.bend ? 1 / (radius * scale) : 0,
      slope,
      // Fades at the point of a cone, very far away and right in front of your eyes.
      opacity: Math.max(0, Math.min(1,
        (scale - SMALLEST) / 0.12,
        reach < seen ? (reach - Math.abs(y)) / view.side : 1,
        (eye * 0.98 - depth - room) / (eye * 0.15),
      )),
    })
  }
  return { cards, pivot: -radius, tilt: props.tilt, roll: props.roll, far: radius * 2, longest: Math.max(width, height) * largest }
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
    class="remco-spiral-gallery"
    :images="images"
    :label="label"
    :arrange="arrange"
    :spacing="view => sizes(view).along"
    :find="find"
    drag="x"
    :ratio="ratio"
    :rounding="rounding"
    :closeness="closeness"
    :dim="dim"
    :speed="speed"
    :paused="paused"
    :smoothing="smoothing"
    @select="(index, event) => $emit('select', index, event)"
  />
</template>
