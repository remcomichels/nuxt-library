<script setup lang="ts">
import { ref, useId } from 'vue'
import Glass from './Glass.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const id = useId()
const playing = ref(false)
const stage = ref<HTMLElement>()
const position = ref({ x: 0, y: 0 })
let grip: { x: number, y: number } | undefined

/** Moves the player, but never out of the picture. */
function moveTo(x: number, y: number, player: HTMLElement): void {
  if (!stage.value) return
  const roomX = (stage.value.clientWidth - player.offsetWidth) / 2 - 12
  const up = 12 - player.offsetTop
  const down = stage.value.clientHeight - player.offsetHeight - player.offsetTop - 12
  position.value = {
    x: Math.max(-roomX, Math.min(roomX, x)),
    y: Math.max(up, Math.min(down, y)),
  }
}

function grab(event: PointerEvent): void {
  if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return
  grip = { x: event.clientX - position.value.x, y: event.clientY - position.value.y }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function drag(event: PointerEvent): void {
  if (grip) moveTo(event.clientX - grip.x, event.clientY - grip.y, event.currentTarget as HTMLElement)
}

function nudge(event: KeyboardEvent): void {
  const step = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[event.key]
  if (!step || event.target !== event.currentTarget) return
  event.preventDefault()
  moveTo(position.value.x + step[0]!, position.value.y + step[1]!, event.currentTarget as HTMLElement)
}
</script>

<template>
  <div ref="stage" class="stage">
    <svg class="scene" viewBox="0 0 720 560" preserveAspectRatio="xMidYMid slice" role="img" aria-label="A tiled terrace with a lemon tree, looking out over the sea">
      <defs>
        <pattern :id="`${id}-tile`" width="48" height="48" patternUnits="userSpaceOnUse">
          <path d="M0 0H48V48H0Z" fill="#f6ead2" />
          <path d="M0 0H20A20 20 0 0 1 0 20ZM48 0V20A20 20 0 0 1 28 0ZM48 48H28A20 20 0 0 1 48 28ZM0 48V28A20 20 0 0 1 20 48Z" fill="#1f4fc4" />
          <path d="M24 7Q28 20 41 24Q28 28 24 41Q20 28 7 24Q20 20 24 7Z" fill="#f0592f" />
          <circle cx="24" cy="24" r="4" fill="#ffc93c" />
          <path d="M0 0H48V48" fill="none" stroke="#cdb994" />
        </pattern>
        <pattern :id="`${id}-floor`" width="80" height="40" patternUnits="userSpaceOnUse">
          <path d="M0 0H80V40H0Z" fill="#f8dfc0" />
          <path d="M40 0L80 20L40 40L0 20Z" fill="#c23a2b" />
        </pattern>
        <pattern :id="`${id}-awning`" width="72" height="80" patternUnits="userSpaceOnUse">
          <path d="M0 0H36V54A18 18 0 0 1 0 54Z" fill="#ffc93c" />
          <path d="M36 0H72V54A18 18 0 0 1 36 54Z" fill="#fff6e2" />
        </pattern>
        <clipPath :id="`${id}-arch`"><path d="M214 440V246A146 146 0 0 1 506 246V440Z" /></clipPath>
      </defs>

      <rect width="720" height="440" :fill="`url(#${id}-tile)`" />
      <path d="M192 440V246A168 168 0 0 1 528 246V440Z" fill="#fff6e2" />
      <g :clip-path="`url(#${id}-arch)`">
        <rect x="214" y="100" width="292" height="340" fill="#ff9e6b" />
        <circle cx="360" cy="286" r="128" fill="#ffb673" />
        <circle cx="360" cy="286" r="96" fill="#ffcf7d" />
        <circle cx="360" cy="286" r="62" fill="#fff0b8" />
        <path d="M214 300H506V440H214Z" fill="#0f7f93" />
        <path v-for="row in 9" :key="row" :d="`M214 ${302 + row * 14}q12 -8 24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0`" fill="none" :stroke="row % 2 ? '#7fd6cf' : '#ffd98f'" :stroke-width="1 + row * 0.35" />
        <path d="M404 306L438 224V306ZM444 306V238L468 306ZM396 311H476L462 326H410Z" fill="#fff6e2" />
        <path d="M214 300L236 270L262 282L286 262L318 300Z" fill="#5b3a8c" />
      </g>
      <rect y="440" width="720" height="120" :fill="`url(#${id}-floor)`" />
      <path d="M0 436H720V446H0Z" fill="#1a2c6b" />

      <g v-for="side in [0, 1]" :key="side" :transform="side ? 'translate(720 0) scale(-1 1)' : undefined">
        <path d="M96 470C92 400 108 350 98 262M98 340C80 310 66 300 52 290M100 320C120 296 132 288 146 280" fill="none" stroke="#5a3420" stroke-width="8" stroke-linecap="round" />
        <path
          v-for="[x, y, turn] in [[98, 236, 0], [66, 250, -50], [130, 246, 48], [44, 288, -80], [152, 282, 80], [78, 210, -24], [120, 206, 26], [70, 300, -120], [126, 312, 118], [98, 280, 8], [36, 250, -62], [162, 244, 60]]"
          :key="`${x}-${y}`"
          d="M0 26C-20 8 -16 -20 0 -36C16 -20 20 8 0 26Z"
          :fill="(x + y) % 3 ? '#1c7a48' : '#0f5636'"
          :transform="`translate(${x} ${y}) rotate(${turn})`"
        />
        <ellipse v-for="[x, y] in [[62, 276], [112, 262], [142, 308], [84, 238], [146, 226]]" :key="x" :cx="x" :cy="y" rx="12" ry="15" fill="#ffd21f" stroke="#e8a90c" stroke-width="2" />
        <path d="M52 452H144L132 526H64Z" fill="#e0562e" />
        <path d="M46 446H150V464H46Z" fill="#f47a48" />
        <path d="M60 492l12 -10l12 10l12 -10l12 10l12 -10l14 10" fill="none" stroke="#fff0b8" stroke-width="4" />
      </g>

      <rect width="720" height="80" :fill="`url(#${id}-awning)`" />
    </svg>

    <Glass
      class="player"
      v-bind="settings"
      role="group"
      aria-label="Music player. Drag it, or move it with the arrow keys."
      tabindex="0"
      :style="{ transform: `translate(${position.x}px, ${position.y}px)` }"
      @pointerdown="grab"
      @pointermove="drag"
      @pointerup="grip = undefined"
      @pointercancel="grip = undefined"
      @keydown="nudge"
    >
      <svg class="cover" viewBox="0 0 64 64" aria-hidden="true">
        <path d="M0 0H64V64H0Z" fill="#ff6a3d" />
        <circle cx="32" cy="30" r="18" fill="#ffd98f" />
        <path d="M0 38q8 -6 16 0t16 0t16 0t16 0V64H0Z" fill="#12318a" />
        <path d="M0 50q8 -6 16 0t16 0t16 0t16 0" fill="none" stroke="#7fd6cf" stroke-width="3" />
      </svg>
      <div class="song">
        <p class="title">{{ title ?? 'Slow Ferry' }}</p>
        <p class="artist">Marisol Quartet</p>
        <div class="track"><div class="played" :class="{ playing }" /></div>
      </div>
      <button class="play" type="button" :aria-label="playing ? 'Pause' : 'Play'" @click="playing = !playing">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path :d="playing ? 'M7 5h3.5v14H7ZM13.5 5H17v14h-3.5Z' : 'M8 4.5v15L19.5 12Z'" fill="currentColor" />
        </svg>
      </button>
    </Glass>
  </div>
</template>

<style scoped>
.stage {
  position: relative;
  height: 560px;
  overflow: hidden;
  border-radius: 20px;
}

.scene {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.player {
  position: absolute;
  inset: 354px 0 auto;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 18px;
  width: min(100% - 32px, 460px);
  margin: 0 auto;
  padding: 30px 32px;
  color: #fff;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.player:active {
  cursor: grabbing;
}

.player:focus-visible,
.play:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 3px;
}

.cover {
  flex: none;
  width: 64px;
  border-radius: 12px;
}

.song {
  flex: 1;
  min-width: 0;
}

.title,
.artist {
  margin: 0;
  line-height: 1.3;
}

.title {
  font-size: 19px;
  font-weight: 600;
}

.artist {
  font-size: 15px;
}

.track {
  height: 4px;
  margin-top: 10px;
  overflow: hidden;
  border-radius: 2px;
  background: rgb(255 255 255 / 30%);
}

.played {
  height: 100%;
  background: #fff;
  transform: scaleX(0.32);
  transform-origin: left;
  animation: play 60s linear paused both;
}

.playing {
  animation-play-state: running;
}

@keyframes play {
  from { transform: scaleX(0.32); }
  to { transform: scaleX(1); }
}

.play {
  flex: none;
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: #0d1016;
  background: #fff;
  cursor: pointer;
}

.play svg {
  width: 24px;
}
</style>
