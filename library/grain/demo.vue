<script setup lang="ts">
import { ref } from 'vue'
import Grain from './Grain.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const split = ref(50)
</script>

<template>
  <!-- The same picture twice: with grain below, and without it on top of the left part. -->
  <div class="stage" :style="{ '--split': `${split}%` }">
    <Grain class="print" v-bind="settings">
      <div class="art" />
    </Grain>
    <div class="art clean" aria-hidden="true" />

    <div class="caption">
      <h3 class="title">{{ title ?? 'Slow Sun' }}</h3>
      <!-- A variant card has no room for this. -->
      <p v-if="!title" class="info">Light works by Ilse&nbsp;Verhoeven<br>Hall 4, until 8 June</p>
    </div>

    <span class="tag tag-left" aria-hidden="true">Clean</span>
    <span class="tag tag-right" aria-hidden="true">Grain</span>
    <div class="divider" aria-hidden="true" />
    <input v-model.number="split" class="range" type="range" min="0" max="100" aria-label="How much of the picture has no grain">
  </div>
</template>

<style scoped>
.stage {
  position: relative;
  max-width: 1080px;
  margin: 0 auto;
  overflow: hidden;
  color: #f6ead6;
}

.art {
  aspect-ratio: 4 / 3;
  background:
    linear-gradient(transparent 58%, rgb(9 24 27 / 0.92) 88%),
    radial-gradient(circle at 50% 44%, #ffd79a 0, #ff9a4d 12%, #ec4f2b 25%, transparent 27.5%),
    radial-gradient(circle at 50% 50%, rgb(236 79 43 / 0.75), rgb(160 52 45 / 0.4) 34%, transparent 66%),
    linear-gradient(#0c2b30, #2b5a58 55%, #8f6a4c 78%, #1a2c2c);
}

.clean {
  position: absolute;
  inset: 0;
  clip-path: inset(0 calc(100% - var(--split)) 0 0);
}

.caption {
  position: absolute;
  inset: auto 0 0;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  padding: 22px;
}

.title {
  /* One word per line. */
  width: min-content;
  margin: 0;
  font-size: clamp(46px, 10vw, 96px);
  font-weight: 600;
  line-height: 0.86;
  letter-spacing: -0.045em;
}

.info {
  margin: 0;
  font-size: 14px;
  line-height: 1.4;
  text-align: right;
}

.tag {
  position: absolute;
  top: 22px;
  font-size: 14px;
  line-height: 1;
}

.tag-left {
  left: 22px;
}

.tag-right {
  right: 22px;
}

.divider {
  position: absolute;
  inset: 0 auto 0 var(--split);
  width: 1px;
  background: #f6ead6;
}

.divider::after {
  content: '';
  position: absolute;
  top: 44%;
  left: 50%;
  box-sizing: border-box;
  width: 34px;
  height: 34px;
  border: 1px solid #f6ead6;
  border-radius: 50%;
  background: #ec4f2b;
  transform: translate(-50%, -50%);
}

/* The real slider lies invisibly over the picture, so keyboard and touch just work. */
.range {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: ew-resize;
  touch-action: pan-y;
}

.stage:has(.range:focus-visible) .divider::after {
  outline: 2px solid #f6ead6;
  outline-offset: 3px;
}

@media (max-width: 600px) {
  .art {
    aspect-ratio: 4 / 5;
  }

  .info {
    max-width: 9.5em;
  }
}
</style>
