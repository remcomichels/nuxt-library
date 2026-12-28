<script setup lang="ts">
import ParticleImage from './ParticleImage.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// A drawn compass jellyfish, so the demo needs no image file. The water around
// it is transparent: there are only particles where there is jellyfish.
const line = (points: number[][]) => `M${points.map(([x, y]) => `${x!.toFixed(1)} ${y!.toFixed(1)}`).join('L')}`

/** A strand that hangs from the bell and drifts to the right as it gets longer. */
function strand(x: number, top: number, length: number, sway: number, seed: number): string {
  return line(Array.from({ length: 40 }, (_, index) => {
    const down = index / 39
    const wave = Math.sin(down * 8 - seed) * sway * Math.sqrt(down)
    return [x + wave + down * down * 120, top + down * length]
  }))
}

/** The bell: an arched dome with a scalloped edge. */
function bell(): string {
  const edge = Array.from({ length: 16 }, (_, index) => {
    const from = 830 - index * 41.25
    return `Q${(from - 20.6).toFixed(1)} ${478 + 34 * Math.sin((index + 0.5) / 16 * Math.PI)} ${(from - 41.25).toFixed(1)} ${(440 + 26 * Math.sin((index + 1) / 16 * Math.PI)).toFixed(1)}`
  }).join('')
  return `M170 440C160 210 300 70 500 70S840 210 830 440${edge}Z`
}

const ribs = Array.from({ length: 13 }, (_, index) => {
  const side = (index - 6) / 6
  const end = 500 + Math.sin(side * 1.45) * 325
  return `<path d="M${500 + side * 30} 120C${500 + side * 190} 150 ${end} 270 ${end} ${462 - Math.abs(side) * 24}" stroke="${index % 2 ? '#ffe3c2' : '#a3213f'}" stroke-width="${index % 2 ? 5 : 20 - Math.abs(side) * 9}" opacity="${index % 2 ? 0.7 : 0.6}"/>`
}).join('')
const tentacles = Array.from({ length: 22 }, (_, index) =>
  `<path d="${strand(195 + index * 29, 450, 430 + (index * 137) % 190, 30, index * 0.22)}" stroke="${index % 3 ? '#ff7a5c' : '#ffc08a'}" stroke-width="${index % 3 ? 3.5 : 6}" opacity="0.75"/>`).join('')
const arms = Array.from({ length: 9 }, (_, index) =>
  `<path d="${strand(410 + index * 22, 430, 360 + (index * 71) % 130, 44, index * 1.1)}" stroke="url(#arm)" stroke-width="${34 - (index % 3) * 9}" opacity="0.72"/>`).join('')

const picture = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1100" viewBox="20 20 1080 1100">
<defs>
<radialGradient id="bell" cx=".42" cy=".2" r=".9"><stop offset="0" stop-color="#fff1d6"/><stop offset=".3" stop-color="#ffb27d"/><stop offset=".65" stop-color="#ee5a4f"/><stop offset="1" stop-color="#7a1c4b"/></radialGradient>
<linearGradient id="arm" gradientUnits="userSpaceOnUse" x1="0" y1="430" x2="0" y2="900"><stop offset="0" stop-color="#ffd9b8"/><stop offset=".5" stop-color="#ff8f86"/><stop offset="1" stop-color="#8d3bd1" stop-opacity=".25"/></linearGradient>
<radialGradient id="shine"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<clipPath id="inside"><path d="${bell()}"/></clipPath>
</defs>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">${tentacles}${arms}</g>
<path d="${bell()}" fill="url(#bell)"/>
<g clip-path="url(#inside)" fill="none" stroke-linecap="round">${ribs}
<path d="M170 432C300 520 700 520 830 432" stroke="#5e1240" stroke-width="22" opacity=".55"/></g>
<ellipse cx="385" cy="190" rx="130" ry="62" transform="rotate(-32 385 190)" fill="url(#shine)"/>
</svg>`)}`
</script>

<template>
  <figure class="demo">
    <ParticleImage
      class="demo__image"
      v-bind="settings"
      :src="String(settings?.src || picture)"
      :alt="String(settings?.alt || 'An orange compass jellyfish with long trailing tentacles')"
    />
    <figcaption class="demo__caption">
      <span>{{ title ?? 'Compass jellyfish' }}</span>
      <span class="demo__note">{{ title ? 'Drifting at 12 metres' : 'Chrysaora hysoscella, drifting at 12 metres' }}</span>
    </figcaption>
  </figure>
</template>

<style scoped>
.demo {
  margin: 0;
}

.demo__image {
  max-width: 600px;
  margin-inline: auto;
}

.demo__caption {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 24px;
  margin-top: 24px;
  font-size: 22px;
  letter-spacing: -0.02em;
}

.demo__note {
  color: light-dark(rgb(14 14 14 / 0.6), rgb(241 242 238 / 0.6));
  font-size: 14px;
  letter-spacing: 0;
}
</style>
