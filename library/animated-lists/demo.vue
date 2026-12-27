<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import AnimatedLists from './AnimatedLists.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{ settings?: Record<string, unknown> }>()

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

// Messages only come in while someone can see them, and never by themselves for
// visitors who asked for less motion.
const live = ref(true)
const feed = useTemplateRef<HTMLElement>('feed')
let onScreen = false
let timer: ReturnType<typeof setInterval> | undefined
let observer: IntersectionObserver | undefined
let calm: MediaQueryList | undefined

function receive(): void {
  if (live.value && onScreen && !document.hidden) messages.value = [nextMessage(), ...messages.value].slice(0, MOST)
}

const calmDown = () => { live.value = !calm?.matches }

onMounted(() => {
  calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  calm.addEventListener('change', calmDown)
  calmDown()
  observer = new IntersectionObserver((entries) => { onScreen = entries.at(-1)!.isIntersecting })
  observer.observe(feed.value!)
  timer = setInterval(receive, EVERY)
})
onBeforeUnmount(() => {
  calm?.removeEventListener('change', calmDown)
  observer?.disconnect()
  clearInterval(timer)
})
</script>

<template>
  <section ref="feed" class="feed" aria-label="Festival radio">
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
  color: #a3a69f;
  transition: color 0.2s;
}

.controls .group {
  margin-inline: -12px;
}

.controls button:hover {
  color: #f1f2ee;
}

.controls button[aria-pressed='true'] {
  color: #f1f2ee;
  text-decoration: underline;
  text-underline-offset: 7px;
}

.feed .live {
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
  color: #a3a69f;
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
