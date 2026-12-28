<script setup lang="ts">
import InfiniteGallery from './InfiniteGallery.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{ settings?: Record<string, unknown> }>()

const range = (length: number) => Array.from({ length }, (_, index) => index)
const wave = (y: number, size: number, width = 300) =>
  `M-40 ${y}${range(Math.ceil(width / 80) + 1).map(() => `q20 ${-size} 40 0t40 0`).join('')}`

// Twelve screen prints, all from the same six inks. Each is 300 wide.
const RED = '#e8452c'
const BLUE = '#2346c4'
const YELLOW = '#f6b92e'
const PINK = '#f3a9b5'
const GREEN = '#1f5a45'
const INK = '#17151c'
const PAPER = '#f1e8d8'

const prints = [
  {
    title: 'Low sun', year: 1968, height: 400, paper: PINK, alt: 'A red sun sinking into a striped blue sea',
    art: `<circle cx="150" cy="205" r="104" fill="${RED}"/><rect y="236" width="300" height="164" fill="${BLUE}"/>`
      + range(7).map(i => `<rect x="${58 + i * 9}" y="${246 + i * 21}" width="${184 - i * 18}" height="${11 - i}" rx="5" fill="${i % 2 ? PINK : RED}"/>`).join(''),
  },
  {
    title: 'Two pears', year: 1971, height: 300, paper: YELLOW, alt: 'A green pear in front of a red one on a table',
    art: `<rect y="212" width="300" height="88" fill="${PAPER}"/><g><path d="M192 64c-24 0-30 26-34 50-5 28-34 42-34 78 0 36 30 56 68 56s68-20 68-56c0-36-29-50-34-78-4-24-10-50-34-50Z" fill="${RED}"/><path d="M192 68q0-24 14-36" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/></g>`
      + `<path d="M108 98c-22 0-28 24-32 46-5 26-34 40-34 72 0 34 30 52 66 52s66-18 66-52c0-32-29-46-34-72-4-22-10-46-32-46Z" fill="${GREEN}"/><path d="M108 102q-2-22-16-32" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M66 214q2-26 20-38" fill="none" stroke="${YELLOW}" stroke-width="7" stroke-linecap="round"/>`,
  },
  {
    title: 'Lane four', year: 1974, height: 440, paper: BLUE, alt: 'A swimmer with a red cap seen from above in a blue pool',
    art: range(11).map(i => `<path d="${wave(24 + i * 40, 12)}" fill="none" stroke="#5f86f0" stroke-width="5"/>`).join('')
      + `<path d="M34 0V440M266 0V440" stroke="${PAPER}" stroke-width="9" stroke-dasharray="26 14"/>`
      + `<g fill="none" stroke="${PINK}" stroke-linecap="round"><path d="M150 214V292" stroke-width="54"/><path d="M130 200 92 150 106 86M172 206 214 246 210 306" stroke-width="20"/><path d="M138 312 128 398M162 312 178 392" stroke-width="22"/></g><path d="M123 266h54v34q-27 18-54 0Z" fill="${RED}"/><circle cx="150" cy="160" r="27" fill="${RED}"/><path d="M150 133v54" stroke="${PAPER}" stroke-width="5"/>`,
  },
  {
    title: 'Night ferry', year: 1966, height: 240, paper: INK, alt: 'A lit ferry crossing dark water under a yellow moon',
    art: `<circle cx="236" cy="56" r="25" fill="${YELLOW}"/><path d="M40 128H252L230 164H64Z" fill="${RED}"/><path d="M76 98H210V128H76ZM104 74H176V98H104Z" fill="${PAPER}"/><path d="M130 44H152V74H130Z" fill="${RED}"/>`
      + range(6).map(i => `<rect x="${86 + i * 20}" y="107" width="11" height="11" fill="${INK}"/><rect x="${86 + i * 20}" y="${178 + i % 2 * 5}" width="11" height="${40 - i % 3 * 9}" rx="4" fill="${YELLOW}"/>`).join('')
      + `<path d="${wave(168, 7)}" fill="none" stroke="${BLUE}" stroke-width="6"/><path d="${wave(228, 7)}" fill="none" stroke="${BLUE}" stroke-width="6"/>`,
  },
  {
    title: 'Cut tulips', year: 1979, height: 420, paper: PAPER, alt: 'Three tulips with long green leaves in a blue glass',
    art: `<g fill="none" stroke="${GREEN}" stroke-width="8"><path d="M150 330Q146 200 152 120M150 330Q120 230 74 168M150 330Q184 240 232 186"/></g><path d="M146 330Q60 290 34 210q86 24 112 120ZM154 330q16-120 96-154-6 104-96 154Z" fill="${GREEN}"/>`
      + [[152, 84, RED], [70, 138, PINK], [236, 152, YELLOW]].map(([x, y, fill]) => `<path transform="translate(${x} ${y})" d="M-36-42 -16-20 0-50 16-20 36-42Q46 40 0 42T-36-42Z" fill="${fill}"/>`).join('')
      + `<path d="M104 270H196L184 392H116Z" fill="${BLUE}" opacity=".9"/><path d="M122 290 128 372" stroke="${PAPER}" stroke-width="6" stroke-linecap="round"/>`,
  },
  {
    title: 'Pressure', year: 1965, height: 300, paper: PAPER, alt: 'A grid of black dots that swells in the middle',
    art: range(81).map((i) => {
      const x = i % 9 - 4
      const y = Math.floor(i / 9) - 4
      const near = Math.exp(-((x - 0.8) ** 2 + (y + 0.6) ** 2) / 7)
      return `<circle cx="${150 + x * 32}" cy="${150 + y * 32}" r="${(4 + near * 13).toFixed(1)}" fill="${near > 0.8 ? RED : INK}"/>`
    }).join(''),
  },
  {
    title: 'Moon diary', year: 1969, height: 380, paper: GREEN, alt: 'Twelve phases of the moon in rows of three',
    art: range(12).map((i) => {
      const bulge = Math.cos(i / 11 * Math.PI) * 32
      return `<g transform="translate(${66 + i % 3 * 84} ${62 + Math.floor(i / 3) * 86})"><circle r="32" fill="#153f31"/><path d="M0-32A32 32 0 0 1 0 32A${Math.abs(bulge).toFixed(1)} 32 0 0 ${bulge > 0 ? 0 : 1} 0-32Z" fill="${i === 11 ? YELLOW : PAPER}"/></g>`
    }).join(''),
  },
  {
    title: 'Heron', year: 1977, height: 440, paper: YELLOW, alt: 'A blue heron standing on one leg between reeds',
    art: `<rect y="366" width="300" height="74" fill="${GREEN}"/><g fill="none" stroke="${GREEN}" stroke-width="7" stroke-linecap="round"><path d="M36 380Q34 250 62 170M56 380Q60 300 34 230M262 380Q258 280 276 214"/></g>`
      + `<path d="M172 292V404M172 330 142 306 168 282" fill="none" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><path d="M132 90C82 100 176 150 118 214" fill="none" stroke="${BLUE}" stroke-width="19" stroke-linecap="round"/><path d="M110 206C130 170 210 190 252 300 190 312 100 296 110 206Z" fill="${BLUE}"/><path d="M150 226Q196 232 222 282 168 282 150 226Z" fill="${PAPER}"/><circle cx="134" cy="84" r="18" fill="${BLUE}"/><path d="M122 76 48 92 122 94Z" fill="${RED}"/><path d="M140 70 190 62 148 82Z" fill="${INK}"/><circle cx="130" cy="81" r="4" fill="${PAPER}"/><path d="${wave(404, 8)}" fill="none" stroke="${YELLOW}" stroke-width="4"/>`,
  },
  {
    title: 'Dunes', year: 1972, height: 230, paper: RED, alt: 'Rows of striped dunes under a pale moon',
    art: `<circle cx="78" cy="58" r="24" fill="${PAPER}"/>` + range(9).map(i => `<path d="M-10 ${112 + i * 15}C70 ${50 + i * 21} 130 ${168 + i * 9} 200 ${108 + i * 15}S290 ${84 + i * 17} 320 ${112 + i * 14}V240H-10Z" fill="${i % 2 ? RED : [PINK, YELLOW, PINK, INK, INK][i / 2]}"/>`).join(''),
  },
  {
    title: 'Stairs at noon', year: 1963, height: 360, paper: BLUE, alt: 'Pink stairs climbing past a yellow wall to an open door',
    art: `<path d="M150 0H300V360H150Z" fill="${YELLOW}"/><path d="M212 132V92a26 26 0 0 1 52 0V132Z" fill="${INK}"/>`
      + range(6).map(i => `<path d="M${i * 40 - 10} ${332 - i * 40}H300V${372 - i * 40}H${i * 40 - 10}Z" fill="${PINK}"/><path d="M${i * 40 - 10} ${342 - i * 40}h40v30h-40Z" fill="${RED}"/>`).join('')
      + `<path d="M30 360 230 160H300V360Z" fill="${PAPER}"/><path d="M0 40Q30 20 56 40T112 40" fill="none" stroke="${PAPER}" stroke-width="7" stroke-linecap="round"/>`,
  },
  {
    title: 'Sudden rain', year: 1981, height: 330, paper: PAPER, alt: 'Three umbrellas seen from above in slanting rain',
    art: range(42).map(i => `<path d="M${(i * 47) % 320} ${(i * 71) % 340}l-8 24" stroke="${BLUE}" stroke-width="4" stroke-linecap="round"/>`).join('')
      + [[104, 104, 72, RED, PINK], [214, 196, 62, INK, YELLOW], [82, 248, 50, GREEN, PAPER]].map(([x, y, r, a, b]) =>
        `<g transform="translate(${x} ${y}) scale(${r})">${range(8).map(i => `<path d="M0 0 1 0 .707 .707Z" transform="rotate(${i * 45 + 12})" fill="${i % 2 ? a : b}"/>`).join('')}<circle r=".08" fill="${INK}"/></g>`).join(''),
  },
  {
    title: 'Old friend', year: 1975, height: 350, paper: PINK, alt: 'A black cat asleep in a round red chair',
    art: `<rect y="282" width="300" height="68" fill="${GREEN}"/><path d="M84 270 70 322M216 270 230 322" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><circle cx="150" cy="172" r="116" fill="${RED}"/><ellipse cx="150" cy="216" rx="98" ry="60" fill="${YELLOW}"/>`
      + `<path d="M76 216C76 164 128 140 172 150c44 8 62 44 54 72-8 26-46 32-84 32S76 246 76 216Z" fill="${INK}"/><path d="M78 176 82 142 104 160Q116 157 128 162L148 146 150 182C152 212 134 226 114 226S78 208 78 176Z" fill="${INK}"/><path d="M92 190q8 7 15 0M121 190q8 7 15 0" fill="none" stroke="${PINK}" stroke-width="3.5" stroke-linecap="round"/><path d="M110 202h8l-4 5Z" fill="${PINK}"/><path d="M222 226C226 262 170 262 130 250" fill="none" stroke="${INK}" stroke-width="17" stroke-linecap="round"/>`,
  },
]
</script>

<template>
  <InfiniteGallery class="gallery" label="Screen prints from the archive" :item-width="250" v-bind="settings">
    <a v-for="(print, index) in prints" :key="print.title" class="print" href="#archive" @click.prevent>
      <svg
        class="art"
        :viewBox="`0 0 300 ${print.height}`"
        preserveAspectRatio="xMidYMid slice"
        :style="{ background: print.paper }"
        role="img"
        :aria-label="print.alt"
        v-html="print.art"
      />
      <span class="caption">
        <span class="title">{{ print.title }}</span>
        <span>No. {{ index + 14 }}, {{ print.year }}</span>
      </span>
    </a>
  </InfiniteGallery>
</template>

<style scoped>
.print {
  display: block;
  color: light-dark(#0e0e0e, #f1e8d8);
  text-decoration: none;
}

.art {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 3px;
}

.caption {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding-top: 9px;
  font-size: 13px;
  line-height: 1.3;
  color: light-dark(#655f55, #a39b8e);
}

.title {
  color: light-dark(#0e0e0e, #f1e8d8);
}

.print:hover .title {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.print:focus-visible {
  outline: 2px solid #f6b92e;
  outline-offset: 4px;
}
</style>
