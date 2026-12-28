<script setup lang="ts">
import { computed, useId } from 'vue'
import Parallax from './Parallax.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** A variant shows one wide scene that suits it. */
  title?: string
}>()

const id = useId()
const scene = computed(() => {
  if (props.settings?.layers) return 'mountains'
  if (!props.title) return 'all'
  if (props.settings?.zoom) return 'arches'
  return props.settings?.direction === 'horizontal' ? 'columns' : 'sea'
})

/** A row of fir trees along the bottom, each a little different. */
const trees = Array.from({ length: 34 }, (_, index) => {
  const x = index * 22 - 10 + (index * 7) % 9
  const top = 340 - (index * 0.618 % 1) * 70 - Math.abs(index - 16) * 5
  const branches = [0.35, 0.65, 1].map((part, step) => `L${x + 7 + step * 5} ${top + (470 - top) * part}L${x + 4 + step * 2} ${top + (470 - top) * part - 6}`)
  const mirrored = [1, 0.65, 0.35].map((part, step) => `L${x - 4 - (2 - step) * 2} ${top + (470 - top) * part - 6}L${x - 7 - (2 - step) * 5} ${top + (470 - top) * part}`)
  return `M${x} ${top}${branches.join('')}${mirrored.join('')}Z`
}).join('')
</script>

<template>
  <div class="scenes" :class="{ 'is-single': title }">
    <figure v-if="scene === 'mountains'" class="scene scene--sea">
      <Parallax class="frame" v-bind="settings">
        <svg viewBox="0 0 700 466" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Moonrise behind mountains and a dark forest">
          <defs>
            <linearGradient :id="`${id}-air`" x2="0" y2="1"><stop stop-color="#1c2350" /><stop offset=".55" stop-color="#c8627a" /><stop offset="1" stop-color="#ffc58a" /></linearGradient>
          </defs>
          <rect width="700" height="466" :fill="`url(#${id}-air)`" />
          <circle cx="455" cy="172" r="58" fill="#ffe9c9" />
        </svg>
        <svg viewBox="0 0 700 466" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M-60 330 60 214 128 268 232 142 330 262 402 204 520 312 610 236 760 340V560H-60Z" fill="#8d4f80" />
          <path d="M232 142 330 262 402 204 440 239 372 300 296 318 252 240Z" fill="#7a4377" />
        </svg>
        <svg viewBox="0 0 700 466" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M-60 372 40 300 150 356 268 268 366 348 470 282 590 366 760 292V560H-60Z" fill="#4c2f63" />
          <path d="M268 268 366 348 470 282 520 317 420 400 330 380Z" fill="#412758" />
        </svg>
        <svg viewBox="0 0 700 466" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M-60 410Q120 340 330 392T760 372V560H-60Z" fill="#2a1b45" />
        </svg>
        <svg viewBox="0 0 700 466" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path :d="trees" fill="#120c22" />
          <path d="M-60 440Q340 408 760 440V560H-60Z" fill="#120c22" />
        </svg>
      </Parallax>
    </figure>

    <figure v-if="scene === 'columns'" class="scene scene--sea">
      <Parallax class="frame" v-bind="settings">
        <svg viewBox="0 0 900 600" preserveAspectRatio="xMidYMid slice" role="img" aria-label="A row of arches with the evening sky behind them">
          <defs>
            <linearGradient :id="`${id}-evening`" x2="0" y2="1"><stop stop-color="#25386b" /><stop offset=".6" stop-color="#e07f62" /><stop offset="1" stop-color="#ffd59b" /></linearGradient>
            <linearGradient :id="`${id}-stone`" x2="1" y2="0"><stop stop-color="#f0e2cb" /><stop offset="1" stop-color="#c3a582" /></linearGradient>
          </defs>
          <rect width="900" height="600" :fill="`url(#${id}-evening)`" />
          <circle cx="450" cy="380" r="54" fill="#fff0cf" />
          <path d="M0 470Q220 430 450 462T900 446V600H0Z" fill="#7a3c4c" />
          <path fill-rule="evenodd" :fill="`url(#${id}-stone)`" d="M0 0H900V600H0Z M30 560V250a75 75 0 0 1 150 0V560Z M210 560V250a75 75 0 0 1 150 0V560Z M390 560V250a75 75 0 0 1 150 0V560Z M570 560V250a75 75 0 0 1 150 0V560Z M750 560V250a75 75 0 0 1 150 0V560Z" />
          <g fill="#8a6a52" opacity=".55">
            <path v-for="column in 5" :key="column" :d="`M${column * 180 - 150} 560V250a75 75 0 0 1 75-75a91 91 0 0 0-57 75V560Z`" />
          </g>
        </svg>
      </Parallax>
    </figure>

    <figure v-if="scene === 'all'" class="scene scene--dunes">
      <Parallax class="frame" v-bind="settings">
        <svg viewBox="0 0 400 520" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Sun above red dunes">
          <defs>
            <linearGradient :id="`${id}-sky`" x2="0" y2="1">
              <stop stop-color="#2b1b3d" /><stop offset=".45" stop-color="#b4483f" /><stop offset=".7" stop-color="#f2a35e" />
            </linearGradient>
            <linearGradient :id="`${id}-far`" x2="0" y2="1"><stop stop-color="#c8583f" /><stop offset="1" stop-color="#7d2c34" /></linearGradient>
            <linearGradient :id="`${id}-mid`" x2="1" y2="1"><stop stop-color="#8f3436" /><stop offset="1" stop-color="#401a2b" /></linearGradient>
            <linearGradient :id="`${id}-near`" x2="1" y2="1"><stop stop-color="#4d1d2c" /><stop offset="1" stop-color="#170d18" /></linearGradient>
          </defs>
          <rect width="400" height="520" :fill="`url(#${id}-sky)`" />
          <circle cx="262" cy="222" r="62" fill="#ffe3b0" />
          <path d="M0 312Q90 262 190 300T400 278V520H0Z" :fill="`url(#${id}-far)`" />
          <path d="M0 372Q130 296 226 352T400 344V520H0Z" :fill="`url(#${id}-mid)`" />
          <path d="M0 418Q70 402 168 436T400 392V520H0Z" :fill="`url(#${id}-near)`" />
        </svg>
      </Parallax>
    </figure>

    <figure v-if="scene === 'all' || scene === 'arches'" class="scene scene--arches">
      <Parallax class="frame" v-bind="settings">
        <svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Three arches, one inside the other">
          <defs>
            <linearGradient :id="`${id}-wall`" x2="1" y2="1"><stop stop-color="#e9dcc6" /><stop offset="1" stop-color="#b99f7f" /></linearGradient>
            <linearGradient :id="`${id}-inner`" x2="1" y2="0"><stop stop-color="#8b6f58" /><stop offset="1" stop-color="#d6bd9c" /></linearGradient>
            <linearGradient :id="`${id}-deep`" x2="1" y2="0"><stop stop-color="#3d3a45" /><stop offset="1" stop-color="#94775f" /></linearGradient>
            <linearGradient :id="`${id}-dusk`" x2="0" y2="1"><stop stop-color="#27466b" /><stop offset="1" stop-color="#e8b58c" /></linearGradient>
          </defs>
          <rect width="400" height="400" :fill="`url(#${id}-wall)`" />
          <path d="M70 400V190a130 130 0 0 1 260 0V400Z" :fill="`url(#${id}-inner)`" />
          <path d="M116 400V206a94 94 0 0 1 188 0V400Z" :fill="`url(#${id}-deep)`" />
          <path d="M156 400V222a62 62 0 0 1 124 0V400Z" :fill="`url(#${id}-dusk)`" />
        </svg>
      </Parallax>
    </figure>

    <figure v-if="scene === 'all' || scene === 'sea'" class="scene scene--sea">
      <Parallax class="frame" v-bind="settings">
        <svg viewBox="0 0 700 460" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Moon above a calm sea">
          <defs>
            <linearGradient :id="`${id}-night`" x2="0" y2="1"><stop stop-color="#07131f" /><stop offset="1" stop-color="#4d7f8c" /></linearGradient>
            <linearGradient :id="`${id}-water`" x2="0" y2="1"><stop stop-color="#2c5866" /><stop offset="1" stop-color="#06121b" /></linearGradient>
          </defs>
          <rect width="700" height="270" :fill="`url(#${id}-night)`" />
          <circle cx="350" cy="168" r="44" fill="#f3efdc" />
          <rect y="268" width="700" height="192" :fill="`url(#${id}-water)`" />
          <g stroke="#f3efdc" stroke-linecap="round" stroke-width="3">
            <path d="M306 284h88" opacity=".8" /><path d="M322 300h70" opacity=".6" /><path d="M298 320h84" opacity=".45" />
            <path d="M330 344h62" opacity=".32" /><path d="M310 372h72" opacity=".2" /><path d="M334 404h46" opacity=".12" />
          </g>
        </svg>
      </Parallax>
    </figure>
  </div>
</template>

<style scoped>
.scenes {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  row-gap: clamp(40px, 9vw, 96px);
  padding-block: 40px;
}

.scene {
  margin: 0;
}

.scene--dunes {
  grid-column: 1 / 9;
}

.scene--arches {
  grid-column: 7 / 13;
}

.scene--sea {
  grid-column: 1 / 13;
}

.frame {
  aspect-ratio: 4 / 5;
  border-radius: 4px;
}

.scene--arches .frame {
  aspect-ratio: 1;
}

.scene--sea .frame {
  aspect-ratio: 3 / 2;
}

.is-single {
  padding-block: 0;
}

.is-single .scene {
  grid-column: 1 / -1;
}

.is-single .frame {
  aspect-ratio: 3 / 2;
}

svg {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
