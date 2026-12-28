<script setup lang="ts">
import { computed } from 'vue'
import LiquidMetal from './LiquidMetal.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The name of a variant. The metal speaks for itself, so it isn't shown. */
  title?: string
}>()

const look = computed(() => props.settings?.look ?? 'ring')
</script>

<template>
  <div class="stage">
    <div v-if="look === 'ring' && settings?.reflect" class="row">
      <span class="field near">Ask anything…</span>
      <LiquidMetal v-bind="settings">
        <button type="button" class="round" aria-label="Send">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
        </button>
      </LiquidMetal>
    </div>
    <LiquidMetal v-else-if="look === 'ring'" v-bind="settings">
      <button type="button" class="button">Start a project</button>
    </LiquidMetal>
    <p v-else-if="look === 'text'" class="big">
      <LiquidMetal v-bind="settings">Heavy metal</LiquidMetal>
    </p>
    <LiquidMetal v-else-if="title === 'Dark steel'" v-bind="settings">
      <button type="button" class="button">Buy a ticket</button>
    </LiquidMetal>
    <p v-else class="line">
      Night mode
      <LiquidMetal v-bind="settings"><span class="badge">New</span></LiquidMetal>
    </p>
  </div>
</template>

<style scoped>
.stage {
  display: grid;
  place-items: center;
  min-height: 320px;
  overflow: hidden;
  border-radius: 16px;
  background: light-dark(rgb(14 14 14 / 4%), rgb(241 242 238 / 4%));
  color: light-dark(#0e0e0e, #f1f2ee);
}

button {
  margin: 0;
  border: 0;
  border-radius: inherit;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.button {
  padding: 18px 34px;
  font-size: 18px;
  font-weight: 500;
  line-height: 1.2;
}

.round {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  padding: 0;
}

svg {
  width: 22px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.row {
  display: flex;
  gap: 12px;
  align-items: center;
}

.field {
  box-sizing: border-box;
  width: min(280px, 56vw);
  padding: 0 22px;
  border-radius: 99px;
  background: light-dark(#fff, #232322);
  color: light-dark(rgb(14 14 14 / 55%), rgb(241 242 238 / 55%));
  font-size: 17px;
  line-height: 56px;
}

.line {
  display: flex;
  gap: 14px;
  align-items: center;
  margin: 0;
  color: light-dark(rgb(14 14 14 / 70%), rgb(241 242 238 / 70%));
  font-size: clamp(24px, 4vw, 34px);
}

.badge {
  padding: 7px 14px;
  font-size: 16px;
  font-weight: 650;
  line-height: 1.1;
}

.big {
  margin: 0;
  font-size: clamp(46px, 9vw, 110px);
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.05;
  text-align: center;
}
</style>
