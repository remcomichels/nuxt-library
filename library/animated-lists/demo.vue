<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import AnimatedLists from './AnimatedLists.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The name of a variant. Every variant has a list that suits it. */
  title?: string
}>()

type Team = 'Stage' | 'Crew' | 'Weather'
interface Message { id: number, minute: number, team: Team, text: string, from: string }

const MOST = 6
const EVERY = 2800
const teams: Team[] = ['Stage', 'Crew', 'Weather']
const filters = ['All', ...teams] as const

// What comes in over the radio during one festival night, over and over.
const radio: [Team, string, string][] = [
  ['Crew', 'Two more people for the bar, please', 'Ilse, east field'],
  ['Weather', 'Wind picks up after ten', 'Weather desk'],
  ['Stage', 'Soundcheck done, doors can open', 'Marlon, tent two'],
  ['Crew', 'Lost: one very small red boot', 'Info point'],
  ['Stage', 'Drummer found, he was asleep', 'Noor, main stage'],
  ['Weather', 'Dry until midnight, promise', 'Weather desk'],
  ['Stage', 'Encore agreed, eight minutes', 'Noor, main stage'],
  ['Crew', 'Gate three is moving again', 'Sem, entrance'],
  ['Weather', 'Fog over the lake, lights look great', 'Weather desk'],
  ['Crew', 'Fresh coffee behind the tower', 'Ilse, east field'],
  ['Stage', 'Lasers stay off until the birds settle', 'Marlon, tent two'],
]

let count = 0
function nextMessage(): Message {
  const [team, text, from] = radio[count % radio.length]!
  return { id: count++, minute: 21 * 60 + count * 3, team, text, from }
}

const messages = ref<Message[]>(Array.from({ length: MOST }, nextMessage).reverse())
const filter = ref<typeof filters[number]>('All')
const grouped = ref(false)
const shown = computed(() => {
  const list = messages.value.filter(({ team }) => filter.value === 'All' || team === filter.value)
  return grouped.value ? list.sort((a, b) => teams.indexOf(a.team) - teams.indexOf(b.team)) : list
})

const clock = (minute: number) =>
  `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`

async function finish({ id }: Message, event: MouseEvent): Promise<void> {
  const place = shown.value.findIndex(message => message.id === id)
  const list = (event.currentTarget as HTMLElement).closest('ul')
  messages.value = messages.value.filter(message => message.id !== id)
  await nextTick()
  // The button is gone, so hand its focus to the next message.
  const next = shown.value[Math.min(place, shown.value.length - 1)]
  list?.querySelector<HTMLElement>(`[data-id="${next?.id}"] button`)?.focus({ preventScroll: true })
}

// The lists of the variants.
const scores = ref([['Ilse', 41], ['Marlon', 38], ['Noor', 35], ['Sem', 33], ['Joost', 30]].map(([name, score]) => ({ name: String(name), score: Number(score), gained: 0 })))
const ranking = computed(() => [...scores.value].sort((a, b) => b.score - a.score))
const photos = ref(Array.from({ length: 12 }, (_, index) => index))
const colours = ['#ff6a3d', '#f2e3c2', '#9dbbe8']
const colour = ref(-1)
const picked = computed(() => photos.value.filter(photo => colour.value < 0 || photo % 3 === colour.value))
const talk = ['Are you at the gate?', 'Almost, five minutes', 'I have your ticket', 'You are the best', 'Main stage or lake?', 'Lake first, it is still light', 'Bring the blanket', 'And coffee', 'Always coffee', 'See you there']
const chat = ref([0, 1, 2])
const allTags = ['Techno', 'Brass', 'Folk', 'Ambient', 'Choir', 'Punk', 'Disco', 'Jazz', 'Spoken word', 'Dub', 'Opera', 'Garage']
const tags = ref([...allTags])

let turn = 0
/** The same numbers every time, so the demo has no surprises. */
const pick = (length: number) => Math.floor(Math.abs(Math.sin(++turn * 127.1) * 43758.5) % length)

function shuffle(): void {
  const list = [...photos.value]
  for (let i = list.length - 1; i > 0; i--) {
    const other = pick(i + 1)
    ;[list[i], list[other]] = [list[other]!, list[i]!]
  }
  photos.value = list
}

function score(): void {
  // Whoever is lower has more to win, so places keep changing.
  const winner = ranking.value[1 + pick(4)]!
  scores.value = scores.value.map(player => ({ ...player, gained: player.name === winner.name ? 4 + pick(6) : 0 }))
    .map(player => ({ ...player, score: player.score + player.gained }))
}

function removeTag(tag: string): void {
  tags.value = tags.value.filter(other => other !== tag)
}

const steps: Record<string, () => void> = {
  'Scoreboard': score,
  'Photo grid': shuffle,
  'Chat': () => { chat.value = [...chat.value, chat.value.at(-1)! + 1].slice(-5) },
}
const step = props.title ? steps[props.title] : receive

// Messages only come in while someone can see them, and never by themselves for
// visitors who asked for less motion.
const live = ref(true)
const feed = useTemplateRef<HTMLElement>('feed')
let onScreen = false
let timer: ReturnType<typeof setInterval> | undefined
let observer: IntersectionObserver | undefined
let calm: MediaQueryList | undefined

function receive(): void {
  messages.value = [nextMessage(), ...messages.value].slice(0, MOST)
}

const calmDown = () => { live.value = !calm?.matches }

onMounted(() => {
  calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  calm.addEventListener('change', calmDown)
  calmDown()
  observer = new IntersectionObserver((entries) => { onScreen = entries.at(-1)!.isIntersecting })
  observer.observe(feed.value!)
  if (step) timer = setInterval(() => { if (live.value && onScreen && !document.hidden) step() }, props.title === 'Chat' ? 1700 : props.title ? 2200 : EVERY)
})
onBeforeUnmount(() => {
  calm?.removeEventListener('change', calmDown)
  observer?.disconnect()
  clearInterval(timer)
})
</script>

<template>
  <section v-if="title" ref="feed" class="scene" :aria-label="title">
    <header class="tools">
      <template v-if="title === 'Photo grid'">
        <button type="button" @click="shuffle">Shuffle</button>
        <button v-for="(value, index) in colours" :key="value" type="button" class="dot" :style="{ background: value }" :aria-label="`Only colour ${index + 1}`" :aria-pressed="colour === index" @click="colour = colour === index ? -1 : index" />
      </template>
      <button v-if="title === 'Tags'" type="button" :disabled="tags.length === allTags.length" @click="tags = [...allTags]">Bring them back</button>
      <button v-else class="live" type="button" :aria-pressed="live" @click="live = !live">Live</button>
    </header>

    <AnimatedLists v-if="title === 'Scoreboard'" class="scores" role="list" v-bind="settings">
      <li v-for="(player, index) in ranking" :key="player.name" :class="{ 'is-first': index === 0 }">
        <span class="rank">{{ index + 1 }}</span>
        <span>{{ player.name }}</span>
        <span class="gained">{{ player.gained ? `+${player.gained}` : '' }}</span>
        <strong>{{ player.score }}</strong>
      </li>
    </AnimatedLists>
    <AnimatedLists v-else-if="title === 'Photo grid'" class="photos" role="list" v-bind="settings">
      <li v-for="photo in picked" :key="photo" :style="{ '--colour': colours[photo % 3], '--turn': `${photo * 47}deg`, '--at': `${20 + photo * 37 % 60}%` }" />
    </AnimatedLists>
    <AnimatedLists v-else-if="title === 'Chat'" class="chat" role="list" v-bind="settings">
      <li v-for="message in chat" :key="message" :class="{ 'is-mine': message % 2 }">{{ talk[message % talk.length] }}</li>
    </AnimatedLists>
    <AnimatedLists v-else class="tags" role="list" v-bind="settings">
      <li v-for="tag in tags" :key="tag"><button type="button" :aria-label="`Remove ${tag}`" @click="removeTag(tag)">{{ tag }} <span aria-hidden="true">×</span></button></li>
    </AnimatedLists>
  </section>

  <section v-else ref="feed" class="feed" aria-label="Festival radio">
    <header class="head">
      <h3 class="title">Night radio</h3>
      <button class="live" type="button" :aria-pressed="live" @click="live = !live">Live</button>
    </header>

    <div class="controls">
      <div class="filters" role="group" aria-label="Show messages from">
        <button v-for="name in filters" :key="name" type="button" :aria-pressed="filter === name" @click="filter = name">
          {{ name }}
        </button>
      </div>
      <button class="group" type="button" :aria-pressed="grouped" @click="grouped = !grouped">By team</button>
    </div>

    <!-- role="list": Safari forgets that a list without bullets is a list. -->
    <AnimatedLists class="messages" role="list" v-bind="settings">
      <li v-for="message in shown" :key="message.id" class="message" :class="message.team.toLowerCase()" :data-id="message.id">
        <time class="time">{{ clock(message.minute) }}</time>
        <div>
          <p class="text">{{ message.text }}</p>
          <p class="from">{{ message.from }}</p>
        </div>
        <button class="done" type="button" :aria-label="`Done: ${message.text}`" @click="finish(message, $event)">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4.5 10.5 3.7 3.7 7.3-8" /></svg>
        </button>
      </li>
    </AnimatedLists>
  </section>
</template>

<style scoped>
.scene {
  container-type: inline-size;
  box-sizing: border-box;
  min-height: 460px;
  padding: 24px clamp(16px, 5vw, 48px) 48px;
  overflow: clip;
  border-radius: 16px;
  background: light-dark(rgb(14 14 14 / 4%), rgb(241 242 238 / 4%));
}

.scene button {
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.scene button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}

.tools {
  display: flex;
  gap: 14px;
  align-items: center;
  min-height: 44px;
  margin-bottom: 20px;
  font-size: 15px;
}

.tools button:not(.dot, .live) {
  padding: 8px 14px;
  border-radius: 99px;
  background: light-dark(rgb(14 14 14 / 10%), rgb(241 242 238 / 10%));
}

.tools button:disabled {
  opacity: 0.4;
  cursor: default;
}

.tools .live {
  margin-left: auto;
}

.tools .dot {
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: 50%;
}

.tools .dot[aria-pressed='true'] {
  outline: 2px solid light-dark(#0e0e0e, #f1f2ee);
  outline-offset: 3px;
}

.scene ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.scores {
  display: grid;
  gap: 6px;
  max-width: 560px;
  margin: 0 auto !important;
}

.scores li {
  display: grid;
  grid-template-columns: 40px 1fr auto 56px;
  gap: 10px;
  align-items: center;
  height: 58px;
  padding: 0 20px;
  border-radius: 12px;
  background: light-dark(#fff, #2a2a28);
  font-size: 20px;
  transition: background-color 0.6s, color 0.6s;
}

.scores .is-first {
  background: #ff6a3d;
  color: #17130f;
}

.scores strong {
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.rank,
.gained {
  font-size: 16px;
  opacity: 0.7;
}

.photos {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(clamp(72px, 20cqw, 124px), 1fr));
  gap: 12px;
  align-content: start;
  min-height: calc(clamp(72px, 20cqw, 124px) * 3);
}

.photos li {
  aspect-ratio: 1;
  border-radius: 12px;
  background: radial-gradient(circle at var(--at) 70%, #17130f 0 26%, #0000 26.5%), linear-gradient(var(--turn), #17130f55 50%, #0000 50.2%), var(--colour);
}

.chat {
  display: flex;
  flex-direction: column;
  gap: 8px;
  justify-content: flex-end;
  max-width: 460px;
  height: 320px;
  margin: 0 auto !important;
}

.chat li {
  align-self: flex-start;
  padding: 12px 18px;
  border-radius: 22px 22px 22px 6px;
  background: light-dark(#fff, #2f2f2c);
  font-size: 18px;
  line-height: 1.3;
  transform-origin: 0 100%;
}

.chat .is-mine {
  align-self: flex-end;
  border-radius: 22px 22px 6px;
  background: #ff6a3d;
  color: #17130f;
  transform-origin: 100% 100%;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-content: start;
  max-width: 600px;
  min-height: 240px;
}

.tags button {
  padding: 12px 20px;
  border-radius: 99px;
  background: light-dark(#fff, #2f2f2c);
  font-size: clamp(17px, 4cqw, 22px);
  line-height: 1.2;
}

.tags button:hover {
  background: light-dark(#0e0e0e, #f1f2ee);
  color: light-dark(#f1f2ee, #17130f);
}

.tags span {
  margin-left: 6px;
  opacity: 0.5;
}

.feed {
  container-type: inline-size;
  box-sizing: border-box;
  max-width: 720px;
  margin: 0 auto;
  padding: 56px 20px;
}

.head,
.controls,
.filters {
  display: flex;
  align-items: center;
}

.head,
.controls {
  justify-content: space-between;
  gap: 12px;
}

.title {
  margin: 0;
  font-size: clamp(38px, 9cqw, 60px);
  font-weight: 500;
  line-height: 1;
  letter-spacing: -0.045em;
}

.feed button {
  cursor: pointer;
  border: 0;
  font: inherit;
  color: inherit;
  background: none;
}

.feed button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}

.controls {
  flex-wrap: wrap;
  margin: 28px 0 16px;
  font-size: 15px;
}

.filters {
  gap: 4px;
  margin-left: -12px;
}

.controls button {
  padding: 8px 12px;
  color: light-dark(#5c5e58, #a3a69f);
  transition: color 0.2s;
}

.controls .group {
  margin-inline: -12px;
}

.controls button:hover {
  color: light-dark(#0e0e0e, #f1f2ee);
}

.controls button[aria-pressed='true'] {
  color: light-dark(#0e0e0e, #f1f2ee);
  text-decoration: underline;
  text-underline-offset: 7px;
}

:is(.feed, .scene) .live {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 0;
  font-size: 15px;
}

.live::before {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  content: '';
  background: #ff6a3d;
}

.live[aria-pressed='false'] {
  color: light-dark(#5c5e58, #a3a69f);
}

.live[aria-pressed='false']::before {
  background: none;
  box-shadow: inset 0 0 0 1.5px currentcolor;
}

/* Room for all messages, so the page below doesn't move when some are hidden. */
.messages {
  --height: 88px;

  display: grid;
  grid-auto-rows: var(--height);
  align-content: start;
  gap: 6px;
  min-height: calc(var(--height) * 6 + 30px);
  margin: 0;
  padding: 0;
  list-style: none;
}

.message {
  display: grid;
  grid-template-columns: 104px minmax(0, 1fr) 44px;
  align-items: center;
  padding: 0 16px 0 20px;
  border-radius: 10px;
  color: #17130f;
}

.stage {
  background: #ff6a3d;
}

.crew {
  background: #f2e3c2;
}

.weather {
  background: #9dbbe8;
}

.time {
  font-size: 30px;
  font-weight: 500;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
}

.text,
.from {
  margin: 0;
  line-height: 1.25;
}

.text {
  font-size: 18px;
  font-weight: 500;
  letter-spacing: -0.01em;
}

.from {
  margin-top: 4px;
  font-size: 14px;
}

.feed .done {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border-radius: 50%;
  transition: color 0.2s, background-color 0.2s;
}

.feed .done:hover {
  color: #f2e3c2;
  background: #17130f;
}

.done svg {
  width: 20px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.8;
}

@container (max-width: 480px) {
  .message {
    grid-template-columns: 62px minmax(0, 1fr) 44px;
    padding: 0 6px 0 14px;
  }

  .time {
    font-size: 18px;
    letter-spacing: -0.02em;
  }

  .text {
    font-size: 16px;
  }
}
</style>
