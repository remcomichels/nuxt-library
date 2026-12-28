<script setup lang="ts">
import { ref } from 'vue'
import PixelReveal from './PixelReveal.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const svg = (width: number, height: number, content: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`)}`

const gradient = (id: string, colors: string[], attributes = 'x2="0" y2="1"') =>
  `<linearGradient id="${id}" ${attributes}>${colors.map((color, index) => `<stop offset="${index / (colors.length - 1)}" stop-color="${color}"/>`).join('')}</linearGradient>`

// Always the same "random" numbers, so the server and the browser draw the same picture.
const noise = (seed: number) => {
  const value = Math.sin(seed * 127.1) * 43758.5453
  return value - Math.floor(value)
}

function lagoon(): string {
  const ridge = (base: number, height: number, seed: number) => {
    let path = `M0 ${base}`
    for (let x = 0; x <= 1440; x += 10) {
      const wave = Math.sin(x / 190 + seed) + Math.sin(x / 71 + seed * 2.3) * 0.5 + Math.sin(x / 21 + seed * 5) * 0.14
      path += `L${x} ${(base - Math.max(0, wave + 0.75) * height).toFixed(1)}`
    }
    return `${path}L1440 ${base}Z`
  }
  let glints = ''
  for (let i = 0; i < 190; i++) {
    const depth = noise(i + 1) ** 1.4
    const width = 20 + depth * 150 * noise(i + 400)
    const x = 930 + (noise(i + 200) - 0.5) * (150 + depth * 420) - width / 2
    glints += `<rect x="${x.toFixed(0)}" y="${(584 + depth * 370).toFixed(0)}" width="${width.toFixed(0)}" height="${(2 + depth * 7).toFixed(1)}" rx="3" fill="${i % 3 ? '#ffd08a' : '#ff7d5c'}" opacity="${(0.85 - depth * 0.5).toFixed(2)}"/>`
  }
  let reeds = ''
  for (let i = 0; i < 70; i++) {
    const x = noise(i + 700) ** 1.7 * 520 - 20
    const height = 140 + noise(i + 800) * 330 * (1 - x / 620)
    const lean = 20 + noise(i + 900) * 90
    reeds += `<path d="M${x.toFixed(0)} 970q${(lean * 0.2).toFixed(0)} ${(-height * 0.6).toFixed(0)} ${lean.toFixed(0)} ${(-height).toFixed(0)}"/>`
  }
  return svg(1440, 960, `<defs>${gradient('sky', ['#1d1a4b', '#6b2f7e', '#e2566a', '#ff9a5a', '#ffd89a'])}${gradient('sea', ['#f0785f', '#8d3a78', '#2a1c55', '#0f0d2b'])}
    <radialGradient id="glow"><stop stop-color="#fff3c4"/><stop offset=".25" stop-color="#ffd27d" stop-opacity=".75"/><stop offset="1" stop-color="#ff8a5a" stop-opacity="0"/></radialGradient></defs>
    <rect width="1440" height="960" fill="url(#sky)"/>
    <g fill="#ffb08a"><ellipse cx="380" cy="250" rx="420" ry="16" opacity=".35"/><ellipse cx="610" cy="292" rx="360" ry="11" opacity=".5"/><ellipse cx="1240" cy="190" rx="330" ry="14" opacity=".3"/><ellipse cx="1130" cy="346" rx="420" ry="9" opacity=".55"/></g>
    <circle cx="930" cy="450" r="380" fill="url(#glow)"/><circle cx="930" cy="450" r="104" fill="#fff6d8"/>
    <path d="${ridge(582, 92, 1.1)}" fill="#a83f74"/><path d="${ridge(582, 60, 3.4)}" fill="#5f2a68"/><path d="${ridge(582, 30, 5.2)}" fill="#2d1a4e"/>
    <rect y="580" width="1440" height="380" fill="url(#sea)"/>${glints}
    <g fill="#140d2b"><path d="M1010 742q120 46 270 0l-34 44q-104 24-202 0z"/><path d="M1134 756V486l8-2v272z"/><path d="M1146 500q112 96 98 226l-98 18z" fill="#f6e3c0"/><path d="M1130 530q-76 90-84 194l84 20z" fill="#e9a27c"/></g>
    <g fill="none" stroke="#0b0820" stroke-width="7" stroke-linecap="round">${reeds}</g>`)
}

function poppies(): string {
  const flower = (x: number, y: number, size: number, color: string, dark: string) => {
    let petals = ''
    for (let i = 0; i < 6; i++) petals += `<ellipse cx="0" cy="${-size * 0.55}" rx="${size * 0.5}" ry="${size * 0.62}" fill="${i % 2 ? color : dark}" transform="rotate(${i * 60 + x})"/>`
    return `<g transform="translate(${x} ${y})">${petals}<circle r="${size * 0.24}" fill="#1c1420"/><circle r="${size * 0.1}" fill="#e9c46a"/></g>`
  }
  return svg(720, 960, `<defs>${gradient('wall', ['#0f4c4a', '#1b7a6c', '#0b3536'], 'x2="1" y2="1"')}${gradient('vase', ['#f7ead0', '#e2b98c', '#8f4b3c'], 'x2="1" y2="0"')}</defs>
    <rect width="720" height="960" fill="url(#wall)"/><path d="M470 0h250v640L250 960H0z" fill="#3aa38a" opacity=".35"/>
    <rect y="800" width="720" height="160" fill="#d9753b"/><ellipse cx="450" cy="842" rx="240" ry="24" fill="#7c3420" opacity=".6"/>
    <g fill="none" stroke="#0a2a26" stroke-width="9"><path d="M350 560Q330 400 210 300M360 560Q370 340 380 190M370 560Q420 420 530 330M355 560Q300 470 150 480M372 560Q450 500 580 520"/></g>
    <path d="M285 540h150q-10 60 60 130 50 90-40 176H265q-90-86-40-176 70-70 60-130z" fill="url(#vase)"/><path d="M214 716q146 40 292 0l2 34q-148 42-296 0z" fill="#23636b"/>
    ${flower(150, 480, 78, '#f4a3a0', '#e5767c')}${flower(580, 520, 84, '#ffc857', '#f29f3d')}${flower(210, 292, 104, '#ff5a3c', '#d93a2b')}${flower(530, 322, 112, '#ff7a59', '#e8432f')}${flower(380, 176, 122, '#ffe1c4', '#ffb58f')}`)
}

function stairs(): string {
  let steps = ''
  for (let i = 0; i < 9; i++) {
    const y = 960 - i * 62
    const x = 90 + i * 62
    steps += `<path d="M${x} ${y - 62}H720V${y}H${x}z" fill="${i % 2 ? '#e8543f' : '#f0664a'}"/><path d="M${x} ${y - 62}h${720 - x}v14H${x}z" fill="#ffb27a"/>`
  }
  return svg(720, 960, `<defs>${gradient('air', ['#2647c8', '#5b8df0', '#bfe0ff'])}${gradient('plaster', ['#ffd3bd', '#f58a78'], 'x2="1" y2="1"')}</defs>
    <rect width="720" height="960" fill="url(#air)"/><g fill="#fff"><circle cx="150" cy="230" r="42"/><circle cx="205" cy="205" r="58"/><circle cx="268" cy="232" r="40"/><rect x="110" y="230" width="196" height="42" rx="21"/></g>
    <path d="M330 90h390v870H330z" fill="url(#plaster)"/><path d="M430 470V280a95 95 0 0 1 190 0v190z" fill="#5a1f4d"/><path d="M462 470V286a78 78 0 0 1 158-6v190z" fill="#2a1238"/>
    ${steps}<path d="M0 960V620l330 340z" fill="#7d2350" opacity=".75"/><circle cx="215" cy="560" r="66" fill="#ffd23f"/><path d="M215 494a66 66 0 0 1 0 132 90 90 0 0 0 0-132z" fill="#f2992e"/>`)
}

function owl(): string {
  let feathers = ''
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8 - (row % 2); column++) {
      feathers += `<path d="M${152 + column * 52 + (row % 2) * 26} ${560 + row * 52}h52v24a26 34 0 0 1-52 0z" fill="${['#e0a458', '#b8683a', '#8a4432', '#f0c987'][Math.floor(noise(row * 9 + column + 3) * 4)]}"/>`
    }
  }
  const eye = (x: number) => `<circle cx="${x}" cy="400" r="104" fill="#f7e6c4"/><circle cx="${x}" cy="400" r="74" fill="#ff9f1c"/><circle cx="${x}" cy="400" r="42" fill="#120b1e"/><circle cx="${x + 16}" cy="382" r="13" fill="#fff"/>`
  return svg(720, 960, `<defs>${gradient('night', ['#10123a', '#2f2a78', '#7a3f8f'])}<clipPath id="body"><path d="M130 420Q130 220 360 220T590 420V760Q590 960 360 960T130 760z"/></clipPath></defs>
    <rect width="720" height="960" fill="url(#night)"/><circle cx="520" cy="210" r="170" fill="#f4e9ff" opacity=".9"/><circle cx="470" cy="180" r="24" fill="#cdbbe8"/><circle cx="580" cy="250" r="34" fill="#cdbbe8"/>
    <path d="M132 420L120 160l170 90h140l170-90-12 260z" fill="#6b3430"/><path d="M130 420Q130 220 360 220T590 420V760Q590 960 360 960T130 760z" fill="#6b3430"/><g clip-path="url(#body)">${feathers}</g>
    ${eye(256)}${eye(464)}<path d="M360 420l40 62-40 62-40-62z" fill="#f2c14e"/>`)
}

const pictures = [
  { title: 'Lagoon, 21:40', src: lagoon(), alt: 'A small sailing boat on a lagoon at sunset, seen through reeds', width: 1440, height: 960, pattern: 'sweep' },
  { title: 'Poppies', src: poppies(), alt: 'Orange and pink poppies in a cream vase', width: 720, height: 960, pattern: 'center' },
  { title: 'Red steps', src: stairs(), alt: 'Red stairs next to a pink wall under a blue sky', width: 720, height: 960, pattern: 'random' },
  { title: 'Night watch', src: owl(), alt: 'An owl with orange eyes in front of the moon', width: 720, height: 960, pattern: 'sharpen' },
] as const

// The Playground has its own setting for this.
const small = ref(false)

const reveals = ref<InstanceType<typeof PixelReveal>[]>([])

function replay(): void {
  for (const reveal of reveals.value) reveal.play()
}
</script>

<template>
  <div class="demo">
    <figure v-for="(picture, index) in title ? pictures.slice(0, 1) : pictures" :key="picture.title">
      <PixelReveal
        ref="reveals"
        class="demo__image"
        :pattern="small && picture.pattern === 'sharpen' ? 'random' : picture.pattern"
        :size="small ? 8 : picture.width > 1000 ? 64 : 40"
        v-bind="settings"
        :src="String(settings?.src || picture.src)"
        :alt="String(settings?.alt || picture.alt)"
        :width="picture.width"
        :height="picture.height"
      />
      <figcaption>{{ index === 0 && title ? title : picture.title }}</figcaption>
    </figure>
    <div v-if="!title" class="demo__bar">
      <button type="button" @click="replay">
        Play again
      </button>
      <div v-if="!settings" class="demo__sizes" role="group" aria-label="Size of the pixels">
        <button type="button" :aria-pressed="!small" @click="small = false">Large pixels</button>
        <button type="button" :aria-pressed="small" @click="small = true">Small pixels</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.demo {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px 12px;
}

.demo figure {
  margin: 0;
}

.demo figure:first-child {
  grid-column: 1 / -1;
}

.demo__image {
  border-radius: 4px;
}

.demo figcaption {
  margin-top: 8px;
  font-size: 14px;
  opacity: 0.65;
}

.demo__bar {
  display: flex;
  flex-wrap: wrap;
  grid-column: 1 / -1;
  gap: 8px 24px;
}

.demo__sizes {
  display: flex;
  gap: 8px;
}

.demo button {
  padding: 10px 18px;
  border: 1px solid light-dark(rgb(14 14 14 / 0.25), rgb(241 242 238 / 0.25));
  border-radius: 999px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 15px;
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
}

.demo button:hover,
.demo button[aria-pressed='true'] {
  background: light-dark(#0e0e0e, #f1f2ee);
  color: light-dark(#f1f2ee, #0e0e0e);
}

.demo button:focus-visible {
  outline: 2px solid light-dark(#0e0e0e, #f1f2ee);
  outline-offset: 3px;
}
</style>
