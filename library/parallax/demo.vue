<script setup lang="ts">
import { useId } from 'vue'
import Parallax from './Parallax.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{ settings?: Record<string, unknown> }>()

const id = useId()
</script>

<template>
  <div class="scenes">
    <figure class="scene scene--dunes">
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

    <figure class="scene scene--arches">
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

    <figure class="scene scene--sea">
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

svg {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
