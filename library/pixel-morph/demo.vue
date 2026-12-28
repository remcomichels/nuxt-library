<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { whenReached } from '../_shared/whenReached'
import PixelMorph from './PixelMorph.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// Three drawn pictures, so the demo needs no image files.
let seed = 7
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
const times = (count: number, draw: (index: number) => string) => Array.from({ length: count }, (_, index) => draw(index)).join('')
const gradient = (id: string, colors: string[], end = 'x2="0" y2="1"') =>
  `<linearGradient id="${id}" ${end}>${colors.map((color, index) => `<stop offset="${index / (colors.length - 1)}" stop-color="${color}"/>`).join('')}</linearGradient>`
const picture = (width: number, height: number, content: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`)}`

function dunes(): string {
  // Each dune has a sunny side and a side in the shade, split by a winding crest.
  const dune = (x: number, y: number, sun: string, shade: string) =>
    `<path fill="${sun}" d="M${x - 900} 820Q${x - 330} ${y + 130} ${x} ${y}Q${x + 260} ${y + 150} ${x + 900} 820Z"/>`
    + `<path fill="${shade}" d="M${x} ${y}Q${x + 260} ${y + 150} ${x + 900} 820H${x - 160}Q${x + 130} ${y + 330} ${x - 20} ${y + 190}Q${x - 90} ${y + 110} ${x} ${y}Z"/>`
  const camel = (x: number) => `<path transform="translate(${x} 398)" d="M0 26V12Q3 6 8 7Q12-3 17 6Q23 5 25 9L30-3L37-2L36 2L32 3L29 14L25 17V26H22L21 17H6L3 26Z"/>`
  return picture(1200, 800, `<defs>${gradient('a', ['#f2703f', '#ffb765', '#ffe6b0'])}${gradient('b', ['#f7a14e', '#d9602f'])}${gradient('c', ['#8f2d2b', '#4b1526'])}</defs>
    <rect width="1200" height="800" fill="url(#a)"/><circle cx="830" cy="250" r="128" fill="#fff3d1"/>
    ${dune(980, 380, '#f0a35c', '#c9633d')}${dune(250, 420, '#ea8b45', '#a94432')}
    <g fill="#4b1526">${times(5, index => camel(505 + index * 52))}</g>
    <path fill="#dd7238" d="M0 470Q420 380 760 424T1200 450V800H0Z"/>
    ${dune(690, 500, 'url(#b)', 'url(#c)')}
    <g fill="none" stroke="#ffc27a" stroke-opacity=".35" stroke-width="3">${times(9, index => `<path d="M${-40 + index * 14} ${640 + index * 20}Q${170 + index * 10} ${600 + index * 21} ${430 - index * 16} ${655 + index * 17}"/>`)}</g>`)
}

function harbour(): string {
  const lights = ['#ffd36b', '#ff8a5c', '#7be0ff', '#ff5fa2']
  const towers = times(17, (index) => {
    const width = 52 + random() * 44
    const height = 170 + random() * 300
    const x = index * 74 - 20
    const windows = times(Math.floor(height / 24) * 3, (cell) => {
      if (random() < 0.45) return ''
      const color = random() < 0.75 ? lights[0] : lights[Math.floor(random() * 4)]
      return `<rect x="${x + 9 + cell % 3 * (width - 14) / 3}" y="${560 - height + 14 + Math.floor(cell / 3) * 24}" width="10" height="12" fill="${color}" opacity="${0.5 + random() * 0.5}"/>`
    })
    return `<rect x="${x}" y="${560 - height}" width="${width}" height="${height}" fill="${index % 2 ? '#141a4a' : '#0d1136'}"/>${windows}`
  })
  const reflections = times(90, () => {
    const y = 575 + random() ** 1.5 * 215
    const width = 20 + random() * 110
    return `<rect x="${random() * 1200 - width / 2}" y="${y}" width="${width}" height="${2 + (y - 570) / 45}" rx="2" fill="${lights[Math.floor(random() * 4)]}" opacity="${0.25 + random() * 0.5}"/>`
  })
  return picture(1200, 800, `<defs>${gradient('a', ['#090b2b', '#2b2272', '#a43c92'])}${gradient('b', ['#2c1f63', '#070920'])}</defs>
    <rect width="1200" height="800" fill="url(#a)"/>
    <g fill="#fff">${times(70, () => `<circle cx="${random() * 1200}" cy="${random() * 260}" r="${0.8 + random() * 1.6}"/>`)}</g>
    <circle cx="700" cy="140" r="50" fill="#f6ecff"/>
    ${towers}<rect y="560" width="1200" height="240" fill="url(#b)"/>${reflections}
    <path fill="#f7f1ff" d="M690 655H910L884 694H722Z"/><path fill="#ff5fa2" d="M724 632H872V655H724Z"/><path fill="#f7f1ff" d="M752 606H838V632H752Z"/>
    <g fill="#ffd36b">${times(6, index => `<rect x="${736 + index * 22}" y="638" width="12" height="10"/>`)}</g>`)
}

// Taller than the other two, to show that every shape fills the frame.
function citrus(): string {
  const slice = (x: number, y: number, size: number, [peel, pith, flesh, light]: string[], turn: number) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size / 100})">
    <circle cx="14" cy="18" r="100" fill="#0b4a3c" opacity=".45"/><circle r="100" fill="${peel}"/><circle r="91" fill="${pith}"/>
    ${times(9, index => `<g transform="rotate(${index * 40})"><path fill="${flesh}" stroke="${flesh}" stroke-width="8" stroke-linejoin="round" d="M0-16L23-74Q0-84-23-74Z"/><path stroke="${light}" stroke-width="3" stroke-linecap="round" d="M-8-64L-3-42M8-68L4-50"/></g>`)}</g>`
  const leaf = (x: number, y: number, turn: number, size: number) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size})"><path fill="#0d5a45" d="M0 0Q60-70 170 0Q60 70 0 0Z"/><path fill="#47b071" d="M0 0Q60-70 170 0Z"/></g>`
  const orange = ['#ff8a1f', '#fff0d0', '#ff9f2e', '#ffd07a']
  const lime = ['#5fae2e', '#f1fbd3', '#a8d944', '#dcf58d']
  const grapefruit = ['#ffb03b', '#fff1dc', '#ff5a5f', '#ffa49a']
  return picture(900, 1200, `<defs>${gradient('a', ['#7fe0c0', '#2fae93'], 'x2="1" y2="1"')}</defs><rect width="900" height="1200" fill="url(#a)"/>
    ${leaf(330, 420, -150, 1.5)}${leaf(560, 780, 20, 1.7)}${leaf(640, 330, -50, 1.2)}
    ${slice(300, 640, 225, grapefruit, 10)}${slice(665, 520, 165, orange, 24)}${slice(610, 830, 118, lime, 5)}
    ${slice(120, 340, 150, lime, 30)}${slice(420, 340, 82, orange, 0)}${slice(860, 760, 130, grapefruit, 18)}
    ${slice(780, 180, 190, orange, 12)}${slice(180, 1040, 170, orange, 40)}${slice(560, 1100, 150, grapefruit, 0)}`)
}

const images = [
  { name: 'Desert', alt: 'Five camels crossing orange dunes at sunset', src: dunes(), width: 1200, height: 800 },
  { name: 'Harbour', alt: 'A ferry in front of a lit skyline at night', src: harbour(), width: 1200, height: 800 },
  { name: 'Market', alt: 'Slices of orange, lime and grapefruit on a mint table', src: citrus(), width: 900, height: 1200 },
]

const active = ref(0)
watch(() => props.settings?.active, (value) => { if (typeof value === 'number') active.value = value }, { immediate: true })

// A variant shows its change by itself once it is in view.
const root = ref<HTMLElement>()
let stopWaiting: (() => void) | undefined
onMounted(() => {
  if (props.title && root.value) stopWaiting = whenReached(root.value, 60, () => { active.value = 1 })
})
onBeforeUnmount(() => stopWaiting?.())
</script>

<template>
  <div ref="root" class="demo">
    <p v-if="title" class="heading">{{ title }}</p>
    <PixelMorph v-bind="settings" class="demo__frame" :active="active">
      <img v-for="image in images" :key="image.name" :src="image.src" :alt="image.alt" :width="image.width" :height="image.height">
    </PixelMorph>
    <div class="demo__bar">
      <!-- Buttons or pointing, never both: pointing shows another image than the chosen button. -->
      <p v-if="settings?.trigger === 'hover'">Point at or tap the picture.</p>
      <template v-else>
        <button v-for="(image, index) in images" :key="image.name" type="button" :aria-pressed="active === index" @click="active = index">
          {{ image.name }}
        </button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.heading {
  margin: 0 0 16px;
  font-size: 18px;
  line-height: 1.3;
}

.demo__frame {
  border-radius: 12px;
}

.demo__frame:focus-visible {
  outline: 2px solid light-dark(#0e0e0e, #f1f2ee);
  outline-offset: 4px;
}

.demo__bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-top: 16px;
  font-size: 15px;
}

.demo__bar p {
  margin: 0 4px;
  color: light-dark(rgb(14 14 14 / 0.65), rgb(241 242 238 / 0.65));
}

.demo button {
  padding: 9px 16px;
  border: 1px solid light-dark(rgb(14 14 14 / 0.25), rgb(241 242 238 / 0.25));
  border-radius: 999px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
}

.demo button:hover {
  border-color: light-dark(#0e0e0e, #f1f2ee);
}

.demo button[aria-pressed='true'] {
  background: light-dark(#0e0e0e, #f1f2ee);
  color: light-dark(#f1f2ee, #0e0e0e);
}

.demo button:focus-visible {
  outline: 2px solid light-dark(#0e0e0e, #f1f2ee);
  outline-offset: 3px;
}
</style>
