<script setup lang="ts">
import { computed, onBeforeUnmount, useTemplateRef, watch } from 'vue'
import Reveal from './Reveal.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The name of a variant: a smaller scene that suits its look. */
  title?: string
}>()

const blocks = useTemplateRef<InstanceType<typeof Reveal>[]>('blocks')
const scene = computed(() => {
  if (!props.title) return 'story'
  if (props.settings?.blur) return 'words'
  if (props.settings?.scale) return 'grid'
  return props.settings?.rotate ? 'cards' : 'days'
})

const days = [
  ['Mon', 'Ferry to the outer islands', '06:40'],
  ['Tue', 'Fog until noon, then gold', '12:15'],
  ['Wed', 'The long walk to the lighthouse', '09:00'],
  ['Thu', 'Nothing planned, on purpose', '—'],
]

// Play again once a slider comes to rest, so the new values can be seen.
let timer: ReturnType<typeof setTimeout> | undefined
watch(() => JSON.stringify(props.settings), () => {
  clearTimeout(timer)
  timer = setTimeout(() => blocks.value?.forEach(block => block.replay()), 200)
})
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div v-if="scene !== 'story'" class="scene">
    <Reveal v-if="scene === 'words'" v-bind="settings" class="words">
      <p v-for="words in ['The fog lifts', 'at a quarter', 'past twelve']" :key="words">{{ words }}</p>
    </Reveal>
    <Reveal v-else-if="scene === 'grid'" v-bind="settings" class="grid">
      <div v-for="index in 8" :key="index" class="tile" :class="['dawn', 'dusk', 'noon'][(index + (index > 4 ? 1 : 0)) % 3]" />
    </Reveal>
    <Reveal v-else-if="scene === 'cards'" v-bind="settings" class="cards">
      <article v-for="(look, index) in ['dawn', 'noon', 'dusk', 'dawn']" :key="index" class="card">
        <div :class="look" />
        <p>{{ days[index]![0] }}</p>
      </article>
    </Reveal>
    <Reveal v-else v-bind="settings" tag="ul" class="days">
      <li v-for="[day, plan, time] in days" :key="day">
        <span class="day">{{ day }}</span>
        <span>{{ plan }}</span>
        <span class="time">{{ time }}</span>
      </li>
    </Reveal>
  </div>
  <div v-else class="story">
    <!-- v-for of one, so every block ends up in the same `blocks` list. -->
    <template v-for="only in 1" :key="only">
      <Reveal ref="blocks" class="opening" :stagger="0.12" v-bind="settings">
        <p class="small">Four days, one coast</p>
        <p class="title">Slow light over the northern sea</p>
        <a class="link" href="#days" @click.prevent>Read the journal</a>
      </Reveal>

      <Reveal ref="blocks" :distance="70" :duration="1.2" v-bind="settings">
        <div class="view" />
      </Reveal>

      <Reveal ref="blocks" class="prints" :stagger="0.14" :distance="60" v-bind="settings">
        <div class="print dawn" />
        <div class="print noon" />
        <div class="print dusk" />
      </Reveal>

      <Reveal ref="blocks" tag="ul" class="days" from="left" :stagger="0.1" v-bind="settings">
        <li v-for="[day, plan, time] in days" :key="day">
          <span class="day">{{ day }}</span>
          <span>{{ plan }}</span>
          <span class="time">{{ time }}</span>
        </li>
      </Reveal>

      <Reveal ref="blocks" class="closing" from="right" :distance="80" v-bind="settings">
        We came for the sun and stayed for the hour after it.
      </Reveal>
    </template>
  </div>
</template>

<style scoped>
.scene {
  container-type: inline-size;
  box-sizing: border-box;
  display: grid;
  align-content: center;
  min-height: 440px;
  padding: 48px clamp(16px, 5vw, 48px);
  overflow: clip;
  border-radius: 16px;
  background: light-dark(rgb(14 14 14 / 4%), rgb(241 242 238 / 4%));
}

.scene p {
  margin: 0;
}

.words {
  font-size: clamp(38px, 11cqw, 92px);
  font-weight: 500;
  line-height: 1;
  letter-spacing: -0.045em;
  text-align: center;
}

.scene .words p {
  line-height: 1.02;
}

.grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.tile {
  aspect-ratio: 1;
  border-radius: 10px;
}

.cards {
  display: flex;
  justify-content: center;
}

.card {
  box-sizing: border-box;
  flex: 0 1 190px;
  min-width: 0;
  padding: 10px;
  border-radius: 12px;
  background: #f1f2ee;
  box-shadow: 0 16px 40px rgb(0 0 0 / 40%);
  color: #17130f;
}

/* Lies a little askew and over the one before it, like cards on a table. */
.card + .card {
  margin-left: -18px;
}

.card:nth-child(odd) {
  rotate: -4deg;
}

.card:nth-child(even) {
  margin-top: 26px;
  rotate: 3deg;
}

.card div {
  aspect-ratio: 3 / 4;
  border-radius: 6px;
}

.card p {
  padding: 10px 4px 2px;
  font-size: 17px;
  font-weight: 500;
}

.story {
  container-type: inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 140px;
  padding: 80px 20px 120px;
}

.story p {
  margin: 0;
}

.small {
  color: light-dark(#a34a1c, #e8a27c);
}

.title {
  margin-block: 16px 28px !important;
  max-width: 11ch;
  font-size: clamp(44px, 12cqw, 84px);
  font-weight: 500;
  line-height: 0.98;
  letter-spacing: -0.045em;
  text-wrap: balance;
}

.link {
  display: inline-block;
  color: inherit;
  text-underline-offset: 6px;
  text-decoration-thickness: 1px;
}

.view {
  aspect-ratio: 3 / 2;
  border-radius: 6px;
  background:
    linear-gradient(#0000 62%, #10202b 62.2%, #0b151d),
    radial-gradient(circle at 64% 56%, #fff1d6 0 5%, #ffc98f 5.4%, #f08a5d66 22%, #0000 48%),
    linear-gradient(#223a52, #6f6a80 34%, #d98d72 58%, #f3b98a 62%);
}

.prints {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: start;
  gap: 14px;
}

.print {
  aspect-ratio: 3 / 4;
  border-radius: 6px;
}

.print:nth-child(2) {
  margin-top: 36px;
}

.print:nth-child(3) {
  margin-top: 72px;
}

.dawn {
  background: linear-gradient(#0000 70%, #31424d 70.4%, #1d2a33), linear-gradient(#a9b9c4, #e7cdbf 70%);
}

.noon {
  background: linear-gradient(#0000 48%, #2f6f7e 48.4%, #143c49), linear-gradient(#5c9fb8, #cfe3e2 48%);
}

.dusk {
  background: linear-gradient(#0000 60%, #241a2b 60.4%, #130e18), linear-gradient(#2c2547, #b0546a 48%, #f0a070 60%);
}

.days {
  margin: 0;
  padding: 0;
  list-style: none;
}

.days li {
  display: grid;
  grid-template-columns: 56px 1fr auto;
  gap: 12px;
  padding: 20px 0;
  border-top: 1px solid light-dark(#0e0e0e2b, #f1f2ee2b);
}

.day,
.time {
  color: light-dark(#5c5e58, #a3a69f);
}

.closing {
  font-size: clamp(30px, 7cqw, 48px);
  line-height: 1.12;
  letter-spacing: -0.03em;
}
</style>
