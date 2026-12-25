<script setup lang="ts">
import { onBeforeUnmount, useTemplateRef, watch } from 'vue'
import Reveal from './Reveal.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{ settings?: Record<string, unknown> }>()

const blocks = useTemplateRef<InstanceType<typeof Reveal>[]>('blocks')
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
  <div class="story">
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
  color: #e8a27c;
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
  border-top: 1px solid #f1f2ee2b;
}

.day,
.time {
  color: #a3a69f;
}

.closing {
  font-size: clamp(30px, 7cqw, 48px);
  line-height: 1.12;
  letter-spacing: -0.03em;
}
</style>
