<script setup lang="ts">
import ModalCards from './ModalCards.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The name of a variant. It shows two cards, and the name isn't shown. */
  title?: string
}>()

const range = (length: number) => Array.from({ length }, (_, index) => index)

// The art is drawn here, so the demo needs no image files.
const ferry = `
  <rect width="960" height="600" fill="#f3c9a0"/>
  <circle cx="660" cy="214" r="118" fill="#e8472b"/>
  <path d="M0 250 130 150l70 52 120-122 150 170 90-64 130 118 120-92 150 118v70H0z" fill="#8fa9a3"/>
  <path d="M320 80l58 66-34 14-22-14-30 22-22-36z" fill="#fbeedd"/>
  <path d="M0 330 90 268l110 58 140-104 170 128H0z" fill="#3f6f70"/>
  <path d="M960 190 850 262l-70-24-160 112h340z" fill="#24504f"/>
  <rect y="348" width="960" height="252" fill="#123b40"/>
  ${range(9).map(i => `<rect x="${560 + (i * 37) % 50}" y="${364 + i * 23}" width="${190 - i * 13}" height="${4 + i}" rx="3" fill="#e8472b" opacity="${0.95 - i * 0.07}"/>`).join('')}
  ${range(12).map(i => `<rect x="${(i * 211) % 900}" y="${372 + i * 18}" width="${70 + (i * 47) % 90}" height="3" rx="1.5" fill="#6d9a96" opacity=".55"/>`).join('')}
  <path d="M150 410h400l-34 62H196z" fill="#f7efe2"/>
  <path d="M164 432h374l-7 14H172z" fill="#e8472b"/>
  <path d="M206 410v-44h252l24 44zM250 366v-34h150l16 34z" fill="#f7efe2"/>
  <path d="M296 332l6-52h44l-6 52z" fill="#e8472b"/><path d="M301 290h44l1-10h-44z" fill="#123b40"/>
  ${range(9).map(i => `<rect x="${222 + i * 25}" y="380" width="14" height="14" rx="2" fill="#123b40"/>`).join('')}
  ${range(5).map(i => `<rect x="${264 + i * 25}" y="342" width="15" height="12" rx="2" fill="#123b40"/>`).join('')}
  <path d="M196 472h320l-14 10H214z" fill="#0b282c"/>`

const stairs = `
  <rect width="960" height="600" fill="#2f6fd6"/>
  <circle cx="742" cy="120" r="46" fill="#fff4dc"/>
  <path d="M0 0h330v600H0z" fill="#e4573d"/><path d="M330 0l90 60v540h-90z" fill="#a9322c"/>
  <path d="M96 470V214a69 69 0 0 1 138 0v256z" fill="#7c1f26"/>
  <path d="M128 470V214a69 69 0 0 1 106-58v314z" fill="#f6b39a"/>
  <path d="M420 600V470h540v130z" fill="#f2907a"/>
  ${range(9).map(i => `<path d="M${420 + i * 60} ${600}V${488 - i * 34}h${540 - i * 60}v${112 + i * 34}z" fill="${i % 2 ? '#f6a68e' : '#f2907a'}"/><path d="M${420 + i * 60} ${488 - i * 34}h60l-22 16h-38z" fill="#ffd9c4"/><path d="M${420 + i * 60} ${488 - i * 34}v${34}l-26 12v-34z" fill="#b8443a"/>`).join('')}
  <path d="M0 600V470h420l-46 130z" fill="#c8432f"/>
  <path d="M600 600 960 396v204z" fill="#8d2a2c" opacity=".55"/>
  <g transform="translate(690 252)"><path d="M0 0c-4 34-14 60-12 84h26C16 58 8 34 6 0z" fill="#fff4dc"/><circle cx="3" cy="-9" r="9" fill="#3a1518"/><path d="M-7 84h5l1 22h-6zM5 84h5l2 22H6z" fill="#3a1518"/></g>`

const glasshouse = `
  <rect width="960" height="600" fill="#0d1b2a"/>
  ${range(34).map(i => `<circle cx="${(i * 283) % 960}" cy="${(i * 97) % 250}" r="${1 + i % 3 * 0.6}" fill="#f4e9c8" opacity="${0.4 + i % 4 * 0.15}"/>`).join('')}
  <path d="M0 470c160-60 300-40 480-34s330-50 480-10v174H0z" fill="#12302b"/>
  <path d="M170 500V280Q480 20 790 280v220z" fill="#f2c14e"/>
  <path d="M170 500V280Q480 20 790 280v220z" fill="#ff8f3f" opacity=".25"/>
  <circle cx="480" cy="300" r="96" fill="#fff0b8"/>
  <svg x="170" width="620" height="500" viewBox="170 0 620 500">${range(7).map(i => `<g transform="translate(${226 + i * 85} 500) scale(${i % 2 ? 1 : -1} 1)" fill="${['#1f5b43', '#2f7d4f', '#17463a'][i % 3]}">
    ${range(6).map(leaf => `<path d="M0 0C-14-${70 + leaf * 14} ${-60 + leaf * 24}-${120 + (i * 29) % 70} ${-88 + leaf * 35}-${96 + (leaf * 31 + i * 17) % 80} ${-50 + leaf * 22}-90 4-60 0 0z"/>`).join('')}</g>`).join('')}</svg>
  <g fill="none" stroke="#0d1b2a" stroke-width="7">
    <path d="M170 500V280Q480 20 790 280v220M170 280h620M170 390h620"/>
    ${range(5).map(i => `<path d="M${273 + i * 103} 500V${[211, 166, 151, 166, 211][i]}"/>`).join('')}
  </g>
  <path d="M0 500h960v100H0z" fill="#0a1520"/>
  <path d="M170 500h620l110 100H60z" fill="#f2c14e" opacity=".22"/>
  ${range(5).map(i => `<path d="M${273 + i * 103} 500l${(i - 2) * 38} 100" stroke="#0a1520" stroke-width="8"/>`).join('')}`

const projects = [
  {
    title: 'Halden Line',
    kind: 'Identity and signage',
    year: '2026',
    art: ferry,
    alt: 'Poster of a white and red ferry crossing a fjord at sunset',
    intro: 'A ferry company with eleven boats, six harbours and not one sign that matched.',
    text: [
      'We spent a week on board before drawing anything. Passengers don’t read timetables on a wet quay, they look for the boat. So the boat became the identity: a white hull, one red band, and a funnel you can spot from the car park.',
      'The same band now runs across tickets, uniforms and harbour signs. It points to the next crossing, so nobody has to ask which side to queue on.',
    ],
    quote: 'People stopped asking our crew where to stand. That was the whole brief.',
    by: 'Ingrid Moe, harbour manager',
    facts: [['Client', 'Halden Ferries'], ['Team', 'Four people'], ['Time', 'Seven months']],
  },
  {
    title: 'Casa Escalera',
    kind: 'Website and film',
    year: '2025',
    art: stairs,
    alt: 'A person in white on a pink outdoor staircase under a bright blue sky',
    intro: 'Nine holiday apartments around one staircase, and a website that climbs along with it.',
    text: [
      'The architect gave every floor its own shade of terracotta. We used those colours to guide the site: each step down the page is a step up the building, from the shaded patio to the roof.',
      'We filmed everything in two mornings, between seven and nine, when the shadows are long enough to draw their own lines on the walls.',
    ],
    quote: 'Guests arrive and already know their way to the roof.',
    by: 'Marta Vidal, owner',
    facts: [['Client', 'Casa Escalera'], ['Team', 'Three people'], ['Time', 'Ten weeks']],
  },
  {
    title: 'Night Garden',
    kind: 'Campaign',
    year: '2025',
    art: glasshouse,
    alt: 'A glowing glasshouse full of plants under a starry sky',
    intro: 'The botanical garden stays open until midnight, for the plants that only flower after dark.',
    text: [
      'Most visitors had never seen the glasshouse lit from the inside. We made that the only image of the campaign, and let the posters glow too: the yellow is printed in ink that holds light for an hour.',
      'Tickets were sold per flower instead of per hour. When the queen of the night opened, 340 people got a message and forty minutes to get there.',
    ],
    quote: 'We sold out eleven nights with one picture.',
    by: 'Joost Verhey, programme lead',
    facts: [['Client', 'Hortus Oost'], ['Team', 'Five people'], ['Time', 'Four months']],
  },
]

const shown = props.title ? projects.slice(1) : projects
</script>

<template>
  <div class="work" :class="{ 'is-pair': title, 'is-full': settings?.place === 'full' }">
    <ModalCards v-for="project in shown" :key="project.title" class="item" v-bind="settings" :label="project.title">
      <template #card>
        <article class="card">
          <svg class="art" data-shared="picture" viewBox="0 0 960 600" role="img" :aria-label="project.alt" v-html="project.art" />
          <div class="caption">
            <h3 class="name" data-shared="title">{{ project.title }}</h3>
            <p class="kind">{{ project.kind }}</p>
            <span class="plus" aria-hidden="true" />
          </div>
        </article>
      </template>

      <template #default="{ close }">
        <!-- data-shared: the picture and the title are one element that travels from the card to the details. -->
        <svg class="art large" data-shared="picture" viewBox="0 0 960 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" v-html="project.art" />
        <div class="story">
          <h2 class="title" data-shared="title">{{ project.title }}</h2>
          <p class="intro">{{ project.intro }}</p>
          <dl class="facts">
            <div v-for="[name, value] in [...project.facts, ['Year', project.year]]" :key="name">
              <dt>{{ name }}</dt>
              <dd>{{ value }}</dd>
            </div>
          </dl>
          <div class="text">
            <p v-for="paragraph in project.text" :key="paragraph">{{ paragraph }}</p>
            <blockquote class="quote">
              <p>{{ project.quote }}</p>
              <footer>{{ project.by }}</footer>
            </blockquote>
            <button type="button" class="back" @click="close">Back to all work</button>
          </div>
        </div>
      </template>
    </ModalCards>
  </div>
</template>

<style scoped>
.work {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
  gap: 20px;
  max-width: 720px;
  margin: 0 auto;
}

.item:first-child {
  grid-column: 1 / -1;
}

.is-pair .item:first-child {
  grid-column: auto;
}

.card {
  overflow: hidden;
  border-radius: 14px;
  color: light-dark(#0e0e0e, #f1f2ee);
  background: light-dark(#fafaf8, #171717);
}

.art {
  display: block;
  width: 100%;
  aspect-ratio: 8 / 5;
}

.is-full .large {
  max-height: 68vh;
}

.caption {
  position: relative;
  padding: 16px 60px 18px 20px;
}

.name,
.title {
  margin: 0;
  font-family: 'Iowan Old Style', Palatino, 'Palatino Linotype', Georgia, serif;
  font-weight: 400;
  letter-spacing: -0.015em;
}

.name {
  font-size: 25px;
  line-height: 1.2;
}

.kind {
  margin: 2px 0 0;
  color: light-dark(#5c5e58, #a9aaa5);
  font-size: 15px;
}

.plus {
  position: absolute;
  top: 50%;
  right: 22px;
  width: 18px;
  height: 18px;
  background:
    linear-gradient(currentColor 0 0) center / 100% 1.5px no-repeat,
    linear-gradient(currentColor 0 0) center / 1.5px 100% no-repeat;
  transform: translateY(-50%);
  transition: transform 0.4s cubic-bezier(0.32, 0.72, 0, 1);
}

@media (hover: hover) {
  .card:hover .plus {
    transform: translateY(-50%) rotate(90deg);
  }
}

.story {
  padding: clamp(24px, 5vw, 56px);
}

/* Over the whole screen, the text keeps a comfortable width and the picture a normal height. */
.is-full .story {
  max-width: 900px;
  margin: 0 auto;
}

.title {
  font-size: clamp(38px, 7vw, 68px);
  line-height: 1;
}

.intro {
  max-width: 30em;
  margin: 18px 0 0;
  font-size: clamp(19px, 2.4vw, 23px);
  line-height: 1.4;
}

.facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 18px 24px;
  margin: 36px 0;
  padding: 20px 0;
  border: solid light-dark(#d2d3ce, #3a3a38);
  border-width: 1px 0;
  font-size: 15px;
}

.facts dt {
  color: light-dark(#5c5e58, #a9aaa5);
}

.facts dd {
  margin: 0;
}

.text {
  max-width: 36em;
  font-size: 17px;
  line-height: 1.6;
}

.text p {
  margin: 0 0 1.1em;
}

.quote {
  margin: 36px 0;
}

.quote p {
  margin: 0 0 10px;
  font: 400 clamp(25px, 3.6vw, 34px) / 1.2 'Iowan Old Style', Palatino, 'Palatino Linotype', Georgia, serif;
  letter-spacing: -0.01em;
}

.quote footer {
  color: light-dark(#5c5e58, #a9aaa5);
  font-size: 15px;
}

.back {
  padding: 12px 20px;
  border: 0;
  border-radius: 99px;
  color: light-dark(#f1f2ee, #171717);
  background: light-dark(#0e0e0e, #f1f2ee);
  font: inherit;
  font-size: 16px;
  cursor: pointer;
}

.back:focus-visible {
  outline: 2px solid light-dark(#0e0e0e, #f1f2ee);
  outline-offset: 3px;
}
</style>
