<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** Address of the video. */
  src?: string
  /** Image shown until the video has loaded, and with reduced motion. */
  poster?: string
  /** How many screen heights of scrolling the video takes. */
  length?: number
  /** Plays forward, backward, or forward and then back again in one go. */
  direction?: 'forward' | 'backward' | 'back-and-forth'
  /** Jumps through this many still pictures, like stop motion. 0 is smooth. */
  steps?: number
  /** How much smaller the video starts, in %. It grows to its full size while it comes into view. */
  grow?: number
  /** Seconds the video needs to catch up with the scrolling. 0 is locked. */
  smoothing?: number
  /** Describes the video to screen readers. Empty means it is decoration. */
  label?: string
}>(), {
  src: '',
  poster: '',
  length: 2,
  direction: 'forward',
  steps: 0,
  grow: 0,
  smoothing: 0.2,
  label: '',
})

const emit = defineEmits<{
  /** 0 at the start of the video, 1 at the end. For captions that follow it. */
  progress: [value: number]
}>()

/** Differences smaller than half a frame at 60 fps are not worth a seek. */
const MIN_SEEK = 1 / 120

const track = ref<HTMLElement>()
const stage = ref<HTMLElement>()
const video = ref<HTMLVideoElement>()
const near = ref(false)

const raf = useRaf()
const { reduced } = useReducedMotion()
const scrubbing = computed(() => near.value && !reduced.value)

// iOS shows an empty box until a video plays or seeks. "#t" makes it seek.
const source = computed(() => {
  if (!props.src) return undefined
  return props.poster || props.src.includes('#') ? props.src : `${props.src}#t=0.001`
})

/** The part of the scroll distance in which the video is still growing. */
const GROW_UNTIL = 0.3

let shown: number | undefined
let playing: number | undefined
let size = 1
let stopLoop: (() => void) | undefined
let observer: IntersectionObserver | undefined

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/** How far the sticky stage has travelled through the track, 0 to 1. */
function scrollProgress(): number {
  if (!track.value || !stage.value) return 0
  const trackBox = track.value.getBoundingClientRect()
  const distance = trackBox.height - stage.value.offsetHeight
  if (distance < 1) return 0
  return clamp((stageTop() - trackBox.top) / distance)
}

/** Without the scale of `grow`, which shrinks towards the middle. */
function stageTop(): number {
  const { top, height } = stage.value!.getBoundingClientRect()
  return top + (height - stage.value!.offsetHeight) / 2
}

/** 0 when the video enters the screen at the bottom, 1 when it has its full size. */
function grownSoFar(): number {
  if (!track.value || !stage.value) return 1
  const { top, height } = track.value.getBoundingClientRect()
  const stick = Number.parseFloat(getComputedStyle(stage.value).top) || 0
  const end = stick - (height - stage.value.offsetHeight) * GROW_UNTIL
  return clamp((window.innerHeight - top) / Math.max(1, window.innerHeight - end))
}

/** From how far you scrolled to the place in the video, both 0 to 1. */
function placeInVideo(scrolled: number): number {
  const place = props.direction === 'forward' ? scrolled : props.direction === 'backward' ? 1 - scrolled : 1 - Math.abs(scrolled * 2 - 1)
  return props.steps > 0 ? Math.round(place * props.steps) / props.steps : place
}

function update(_time: number, deltaTime: number): void {
  const target = scrollProgress()
  const first = shown === undefined
  // After `smoothing` seconds, 95% of the difference is gone.
  const step = first || props.smoothing <= 0 ? 1 : 1 - Math.exp((-3 * deltaTime) / (props.smoothing * 1000))
  shown = (shown ?? target) + (target - (shown ?? target)) * step
  if (Math.abs(target - shown) < 0.0005) shown = target

  const place = placeInVideo(shown)
  if (place !== playing) emit('progress', place)
  playing = place
  seek(place)

  const wanted = props.grow > 0 ? 1 - props.grow / 100 * (1 - grownSoFar()) : 1
  size += (wanted - size) * step
  if (Math.abs(wanted - size) < 0.0005) size = wanted
  if (stage.value) stage.value.style.scale = size === 1 ? '' : String(size)
}

function seek(progress: number): void {
  const element = video.value
  // One seek at a time: queued seeks pile up and the picture freezes.
  if (!element || element.seeking || element.readyState < 1) return
  if (element.duration === Infinity) {
    // Recorded clips don't know their duration until you seek past the end.
    element.currentTime = 1e10
    return
  }
  // Just before the end, because some browsers show nothing at the very end.
  const time = progress * Math.max(0, element.duration - 0.01)
  if (Math.abs(time - element.currentTime) > MIN_SEEK) element.currentTime = time
}

/** iOS only loads and draws frames after the video has played once. */
function wakeUp(): void {
  const element = video.value
  if (!element || !props.src) return
  element.play().then(() => element.pause()).catch(() => {})
}

watch(scrubbing, (on) => {
  stopLoop?.()
  stopLoop = undefined
  if (on) {
    shown = playing = undefined
    stopLoop = raf.add(update)
    return
  }
  if (reduced.value && stage.value) stage.value.style.scale = ''
  // Back to the poster or the first frame.
  if (reduced.value && video.value && video.value.currentTime > MIN_SEEK) video.value.load()
})

watch([scrubbing, source], ([on]) => {
  if (on) wakeUp()
}, { flush: 'post' })

onMounted(() => {
  if (!track.value) return
  // One screen of margin, so the video is loading before it comes into view.
  observer = new IntersectionObserver(([entry]) => {
    near.value = entry?.isIntersecting ?? false
  }, { rootMargin: '100% 0px' })
  observer.observe(track.value)
})

onBeforeUnmount(() => {
  stopLoop?.()
  observer?.disconnect()
  // Without this the browser may keep downloading the video.
  video.value?.pause()
  video.value?.removeAttribute('src')
  video.value?.load()
})
</script>

<template>
  <div ref="track" class="remco-video-scrub" :style="{ '--length': length }">
    <div ref="stage" class="stage">
      <video
        ref="video"
        class="video"
        :src="source"
        :poster="poster || undefined"
        :preload="scrubbing ? 'auto' : 'metadata'"
        :role="label ? 'img' : undefined"
        :aria-label="label || undefined"
        :aria-hidden="label ? undefined : 'true'"
        muted
        playsinline
        disablepictureinpicture
      />
      <div v-if="$slots.default" class="content">
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
.stage {
  position: relative;
  overflow: hidden;
  border-radius: var(--remco-video-scrub-radius, 0);
}

.video {
  display: block;
  width: 100%;
  max-height: 100vh;
  object-fit: var(--remco-video-scrub-fit, cover);
}

.content {
  position: absolute;
  inset: 0;
}

/* The stage sticks to the screen while the taller track scrolls past. */
@media (prefers-reduced-motion: no-preference) {
  .remco-video-scrub {
    height: calc(var(--remco-video-scrub-height, 100vh) + var(--length) * 100vh);
  }

  .stage {
    position: sticky;
    top: var(--remco-video-scrub-top, 0px);
    height: var(--remco-video-scrub-height, 100vh);
  }

  .video {
    height: 100%;
    max-height: none;
  }
}
</style>
