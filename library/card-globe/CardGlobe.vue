<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import CardStage from '../_shared/CardStage.vue'
import type { Picture, Scene, View } from '../_shared/cardRenderer'
import { createGlobe } from './globe'
import type { GlobeCard } from './globe'

const props = withDefaults(defineProps<{
  /** The pictures: { src, alt, href }. */
  images: Picture[]
  /** Name of the gallery for screen readers. */
  label?: string
  /** Diameter of the globe, in % of the shortest side of the gallery. */
  size?: number
  /** Width of a card, in % of the shortest side. */
  cardSize?: number
  /** Width divided by height of a card. */
  ratio?: number
  /** Space between the cards, in % of the width of a card. */
  gap?: number
  /** Round corners, in % of the shortest side of a card. */
  rounding?: number
  /** Leans the globe forward or backward, in degrees. */
  tilt?: number
  /** Turns the whole globe like a clock, in degrees. */
  roll?: number
  /** Neighbouring rows turn in opposite directions. */
  alternate?: boolean
  /** Strength of the 3D effect, from 1 to 100. */
  closeness?: number
  /** How much darker the back is, from 0 to 1. */
  dim?: number
  /** Cards per second. Negative goes the other way. */
  speed?: number
  /** Holds the globe still. You can still drag it. */
  paused?: boolean
  /** Seconds it glides on after you let go. 0 stops at once. */
  smoothing?: number
}>(), {
  label: 'Gallery',
  size: 118,
  cardSize: 15,
  ratio: 1,
  gap: 9,
  rounding: 10,
  tilt: 12,
  roll: 0,
  alternate: false,
  closeness: 40,
  dim: 0.95,
  speed: 0.6,
  paused: false,
  smoothing: 1.2,
})

defineEmits<{ select: [index: number, event: MouseEvent] }>()

/** Leaning further than this, in degrees, would turn the globe upside down. */
const MOST_LEAN = 80
/** A picture you go to is at most this far above or below the middle, in degrees. */
const IN_SIGHT = 25
const DEGREE = Math.PI / 180

const stage = useTemplateRef<InstanceType<typeof CardStage>>('stage')

const globe = computed(() => createGlobe({
  width: props.cardSize / Math.max(1, props.size / 2),
  ratio: props.ratio,
  gap: Math.max(0, props.gap) / 100,
  pictures: props.images.length,
}))
const limited = (degrees: number, least = -MOST_LEAN, most = MOST_LEAN) => Math.max(least, Math.min(most, degrees))
const directionOf = (card: GlobeCard) => props.alternate && card.row % 2 !== 0 ? -1 : 1

/** Added to the lean. Dragging past the limit goes in here, so dragging back works at once. */
let correction = 0
let lean = 0
let last = { x: 0, y: 0 }
/** While it turns to a picture, it also leans to it. */
let way: { to: number, left: number, lean: number } | undefined

function leanFor(view: View): number {
  if (way && view.y !== last.y) way = undefined
  last = { x: view.x, y: view.y }
  const asked = limited(props.tilt) - view.y * globe.value.step / DEGREE
  if (way) {
    const left = Math.abs(way.to - view.x)
    if (left < way.left) {
      correction += (way.lean - asked - correction) * (1 - left / way.left)
      way.left = left
    }
    if (left < 0.001) way = undefined
  }
  lean = limited(asked + correction)
  correction = lean - asked
  return lean
}

function arrange(view: View): Scene {
  const radius = view.side * props.size / 200
  const { cards, width, height, step } = globe.value
  const turned = (view.flow + view.x) * step
  return {
    pivot: -radius,
    tilt: leanFor(view),
    roll: props.roll,
    far: radius * 2,
    cards: cards.map((card) => {
      const angle = card.longitude - turned * directionOf(card)
      const around = Math.cos(card.latitude) * radius
      return {
        key: `${card.row}:${card.index}`,
        image: card.image,
        x: around * Math.sin(angle),
        y: Math.sin(card.latitude) * radius,
        z: around * Math.cos(angle) - radius,
        yaw: angle,
        pitch: -card.latitude,
        bendX: 1 / radius,
        bendY: 1 / radius,
        width: width * radius * card.scale,
        height: height * radius * card.scale,
      }
    }),
  }
}

const spacing = (view: View) => view.side * props.size / 200 * globe.value.step

/** Goes for the row with this picture that is nearest to the equator, and there for the nearest card. */
function find(image: number, view: View): number {
  const { cards, step } = globe.value
  const round = 2 * Math.PI / step
  const same = cards.filter(card => card.image === image)
  const row = Math.min(...same.map(card => Math.abs(card.row)))
  let to = Infinity
  let latitude = 0
  for (const card of same) {
    if (Math.abs(card.row) !== row) continue
    const x = card.longitude * directionOf(card) / step - view.flow
    const nearest = x + Math.round((view.x - x) / round) * round
    if (Math.abs(nearest - view.x) < Math.abs(to - view.x)) [to, latitude] = [nearest, card.latitude / DEGREE]
  }
  if (to === Infinity) return view.x
  const room = Math.min(IN_SIGHT, Math.asin(Math.min(1, 60 / props.size)) / DEGREE)
  const wanted = limited(limited(lean, latitude - room, latitude + room))
  if (wanted !== lean) {
    // The lean follows the turn, so there must be a little turn.
    if (Math.abs(to - last.x) < 0.02) to = last.x + 0.02
    way = { to, left: Math.abs(to - last.x), lean: wanted }
  }
  return to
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
    class="remco-card-globe"
    :images="images"
    :label="label"
    :arrange="arrange"
    :spacing="spacing"
    :find="find"
    drag="both"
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
