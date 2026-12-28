<script setup lang="ts">
import Cursor from './Cursor.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant, which also gets its own colours. */
  title?: string
}>()

const SKIES: Record<string, string[]> = {
  'Night Swim': ['#141b3c', '#3b4f8f', '#0b1026', '#c9d6ff'],
  'String of Pearls': ['#e3b3bd', '#fbe9e4', '#4a2433', '#fffaf0'],
  'Full Circle': ['#f0c25e', '#fbeec4', '#3b2c0f', '#d8482b'],
  'In the Frame': ['#0c241d', '#2c5c4a', '#06120e', '#fdf3c4'],
  'Day for Night': ['#0f0f14', '#3d3d4a', '#060608', '#f1f2ee'],
  'Drop of Honey': ['#2e0f06', '#8a3a10', '#160602', '#ffc65c'],
}
const sky = (title: string) => {
  const [top, bottom, land, sun] = SKIES[title] ?? SKIES['Night Swim']!
  return { '--top': top, '--bottom': bottom, '--land': land, '--sun': sun }
}
</script>

<template>
  <Cursor v-bind="settings">
    <div v-if="title" class="variant">
      <div class="variant-text">
        <p class="variant-title">{{ title }}</p>
        <div class="pills">
          <button v-for="name in ['Work', 'Studio', 'Contact']" :key="name" type="button" class="pill">{{ name }}</button>
        </div>
      </div>
      <button type="button" class="picture" data-cursor="View" :aria-label="`View the project ${title}`" :style="sky(title)" />
    </div>
    <div v-else class="demo">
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
  border-bottom: 1px solid light-dark(#0e0e0e2e, #f1f2ee2e);
  font-size: clamp(32px, 8vw, 56px);
  font-weight: 500;
  letter-spacing: -0.04em;
  line-height: 1;
}

.field {
  box-sizing: border-box;
  width: 100%;
  padding: 14px 16px;
  border: 1px solid light-dark(#0e0e0e4d, #f1f2ee4d);
  border-radius: 6px;
  background: none;
  color: inherit;
  font: inherit;
}

.field::placeholder {
  color: light-dark(#0e0e0ea6, #f1f2eea6);
}

.variant {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: 40px;
  padding: 48px 0;
}

.variant-text {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 40px;
}

.variant-title {
  margin: 0;
  font-size: clamp(44px, 8vw, 76px);
  font-weight: 500;
  letter-spacing: -0.045em;
  line-height: 0.95;
}

.pills {
  display: flex;
  flex-wrap: wrap;
  gap: 28px;
}

.pill {
  padding: 10px 18px;
  border: 1px solid light-dark(#0e0e0e40, #f1f2ee40);
  border-radius: 99px;
  font-size: 16px;
  line-height: 1.2;
}

.picture {
  aspect-ratio: 4 / 5;
  max-height: 380px;
  width: 100%;
  border-radius: 6px;
  background:
    radial-gradient(circle at 64% 36%, var(--sun) 0 13%, transparent 13.4%),
    radial-gradient(120% 40% at 10% 104%, var(--land) 60%, transparent 60.4%),
    radial-gradient(130% 34% at 96% 98%, color-mix(in srgb, var(--land), var(--bottom) 30%) 60%, transparent 60.4%),
    linear-gradient(var(--top), var(--bottom) 78%);
}

:is(.art, .row, .field, .pill, .picture):focus-visible {
  outline: 2px solid #f1f2ee;
  outline-offset: 4px;
}
</style>
