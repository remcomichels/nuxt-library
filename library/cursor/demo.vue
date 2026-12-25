<script setup lang="ts">
import Cursor from './Cursor.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{ settings?: Record<string, unknown> }>()
</script>

<template>
  <Cursor v-bind="settings">
    <div class="demo">
      <button type="button" class="art" data-cursor="View" aria-label="View the project Low Tide">
        <span class="art-title">Low Tide</span>
      </button>

      <div class="list">
        <button v-for="name in ['Studio', 'Journal', 'Contact']" :key="name" type="button" class="row">
          {{ name }}
        </button>
      </div>

      <input class="field" type="email" placeholder="Your email address" aria-label="Your email address">
    </div>
  </Cursor>
</template>

<style scoped>
.demo {
  display: grid;
  gap: 28px;
  padding: 24px;
}

button {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.art {
  position: relative;
  display: block;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  border-radius: 6px;
  background:
    radial-gradient(circle at 72% 34%, #ffe9c4 0 9%, transparent 9.4%),
    radial-gradient(120% 46% at 20% 104%, #10262e 60%, transparent 60.4%),
    radial-gradient(130% 44% at 86% 92%, #1d4a52 60%, transparent 60.4%),
    radial-gradient(150% 40% at 30% 80%, #38777a 60%, transparent 60.4%),
    linear-gradient(#e0664a, #f0a673 62%);
}

.art-title {
  position: absolute;
  left: 20px;
  bottom: 14px;
  color: #f1f2ee;
  font-size: clamp(28px, 7vw, 52px);
  font-weight: 500;
  letter-spacing: -0.04em;
  line-height: 1;
}

.row {
  display: block;
  width: 100%;
  padding: 14px 0;
  border-bottom: 1px solid #f1f2ee2e;
  font-size: clamp(32px, 8vw, 56px);
  font-weight: 500;
  letter-spacing: -0.04em;
  line-height: 1;
}

.field {
  box-sizing: border-box;
  width: 100%;
  padding: 14px 16px;
  border: 1px solid #f1f2ee4d;
  border-radius: 6px;
  background: none;
  color: inherit;
  font: inherit;
}

.field::placeholder {
  color: #f1f2eea6;
}

:is(.art, .row, .field):focus-visible {
  outline: 2px solid #f1f2ee;
  outline-offset: 4px;
}
</style>
