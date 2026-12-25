<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'

const props = withDefaults(defineProps<{
  /** Seconds the cover stays still first. */
  delay?: number
  /** Seconds the slide takes. */
  duration?: number
  /** The side it leaves through. */
  direction?: 'up' | 'down' | 'left' | 'right'
  /** Any CSS easing. The default is the same curve as GSAP's power3.inOut. */
  ease?: string
  /** Play on every page load, or only on the first one of a browser session. */
  once?: 'load' | 'session'
  /** Cover the nearest positioned parent instead of the whole screen. */
  contained?: boolean
}>(), {
  delay: 0.3,
  duration: 1,
  direction: 'up',
  ease: 'cubic-bezier(0.76, 0, 0.24, 1)',
  once: 'load',
  contained: false,
})

/** The cover is gone, also when it was skipped or never shown. */
const emit = defineEmits<{ done: [] }>()

const AWAY = {
  up: 'translateY(-100%)',
  down: 'translateY(100%)',
  left: 'translateX(-100%)',
  right: 'translateX(100%)',
}

const STORAGE_KEY = 'remco-intro'

// Part of the server HTML, so a returning visitor never sees the cover flash
// while the website's own JavaScript is still loading.
const HIDE_IF_SEEN = `try{if(sessionStorage.getItem('${STORAGE_KEY}'))document.currentScript.parentElement.dataset.seen=''}catch{}`

const panel = ref<HTMLElement>()
const visible = ref(true)
const run = ref(0)

function finish(): void {
  if (!visible.value) return
  visible.value = false
  emit('done')
}

// Ignores animations of the slot content, and of a panel that replay() replaced.
function onAnimationOver(event: AnimationEvent): void {
  if (event.target === panel.value) finish()
}

// The CSS animation starts at first paint, so it can be over before Vue
// listens. With reduced motion there is no animation at all.
function finishIfOver(): void {
  const animations = panel.value?.getAnimations() ?? []
  if (animations.every(animation => animation.playState === 'finished')) finish()
}

/** True from the second page load of this browser session. */
function seenBefore(): boolean {
  try {
    const seen = sessionStorage.getItem(STORAGE_KEY) !== null
    sessionStorage.setItem(STORAGE_KEY, '1')
    return seen
  } catch {
    return false // Storage is blocked: just play it.
  }
}

/** Play it again, also when `once` is 'session'. */
async function replay(): Promise<void> {
  run.value++
  visible.value = true
  await nextTick()
  finishIfOver()
}

onMounted(() => {
  if (props.once === 'session' && seenBefore()) finish()
  else finishIfOver()
})

defineExpose({ replay, skip: finish })
</script>

<template>
  <div v-if="visible" :key="run" class="remco-intro" :class="{ 'is-contained': contained }">
    <component :is="'script'" v-if="once === 'session' && run === 0" :innerHTML="HIDE_IF_SEEN" />
    <div
      ref="panel"
      class="remco-intro__panel"
      :style="{
        '--away': AWAY[direction],
        animationDelay: `${delay}s`,
        animationDuration: `${duration}s`,
        animationTimingFunction: ease,
      }"
      @animationend="onAnimationOver"
      @animationcancel="onAnimationOver"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
/* Clips the panel while it leaves. Never catches clicks itself: without
   JavaScript this element stays in the page. */
.remco-intro {
  position: fixed;
  inset: 0;
  z-index: var(--remco-intro-z-index, 9999);
  overflow: hidden;
  pointer-events: none;
}

.remco-intro.is-contained {
  position: absolute;
  border-radius: inherit;
}

.remco-intro[data-seen] {
  display: none;
}

.remco-intro__panel {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  overflow: hidden;
  pointer-events: auto;
  color: var(--remco-intro-color, #f1f2ee);
  background: var(--remco-intro-background, #0e0e0e);
  animation: remco-intro-leave 1s both;
}

/* Plain CSS, so the cover also leaves when JavaScript fails to load. */
@keyframes remco-intro-leave {
  from {
    visibility: visible;
    transform: none;
  }

  to {
    visibility: hidden;
    transform: var(--away);
  }
}

@media (prefers-reduced-motion: reduce) {
  .remco-intro {
    display: none;
  }
}
</style>
