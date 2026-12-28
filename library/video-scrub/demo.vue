<script lang="ts">
/** All examples on a page share one recording. */
let recording: Promise<string> | undefined
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import VideoScrub from './VideoScrub.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The text on the video in a variant. */
  title?: string
}>()

// This demo has no video file. It draws a solar eclipse on a canvas and records
// it. In your website you only need: <VideoScrub src="/film.mp4" poster="/film.jpg" />
const WIDTH = 720
const HEIGHT = 900
const SECONDS = 2
const RAYS = 220

const clip = ref('')
const firstFrame = ref('')
const progress = ref(0)

const phase = computed(() => {
  if (progress.value < 0.4) return 'First contact'
  return progress.value < 0.6 ? 'Totality' : 'Last contact'
})
const clock = computed(() => {
  const seconds = Math.round(progress.value * 9240)
  const parts = [17 + Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
  return parts.map(part => String(part).padStart(2, '0')).join(':')
})

const stars = Array.from({ length: 90 }, (_, index) => ({
  x: (index * 0.61803) % 1 * WIDTH,
  y: (index * 0.75488) % 1 * HEIGHT,
  size: 0.6 + (index * 0.317) % 1 * 1.3,
}))

/** One frame of the eclipse. `time` runs from 0 to 1, totality is at 0.5. */
function draw(context: CanvasRenderingContext2D, time: number): void {
  const x = WIDTH / 2
  const y = HEIGHT * 0.44
  const radius = 150
  const offset = (time - 0.5) * 2
  const dark = Math.max(0, 1 - Math.abs(offset) * 1.5) ** 2
  const totality = Math.max(0, 1 - Math.abs(offset) * 9)

  const sky = context.createLinearGradient(0, 0, 0, HEIGHT)
  sky.addColorStop(0, `rgb(${44 - 38 * dark}, ${26 - 20 * dark}, ${40 - 26 * dark})`)
  sky.addColorStop(0.6, `rgb(${138 - 122 * dark}, ${50 - 38 * dark}, ${38 - 14 * dark})`)
  sky.addColorStop(1, `rgb(${158 - 76 * dark}, ${62 - 34 * dark}, ${40 - 14 * dark})`)
  context.fillStyle = sky
  context.fillRect(0, 0, WIDTH, HEIGHT)

  context.fillStyle = `rgba(255, 244, 230, ${dark})`
  for (const star of stars) {
    context.beginPath()
    context.arc(star.x, star.y, star.size, 0, Math.PI * 2)
    context.fill()
  }

  const glow = context.createRadialGradient(x, y, radius * 0.9, x, y, radius * 3.2)
  glow.addColorStop(0, `rgba(255, 214, 160, ${0.75 - 0.2 * dark})`)
  glow.addColorStop(0.25, `rgba(255, 170, 100, ${0.28 - 0.08 * dark})`)
  glow.addColorStop(1, 'rgba(255, 140, 80, 0)')
  context.fillStyle = glow
  context.fillRect(0, 0, WIDTH, HEIGHT)

  // The corona: many faint, thin rays that only show when the sun is covered.
  context.save()
  context.translate(x, y)
  for (let ray = 0; ray < RAYS; ray++) {
    context.rotate((Math.PI * 2) / RAYS)
    const angle = (ray / RAYS) * Math.PI * 2
    const streamer = Math.abs(Math.sin(angle * 1.5 + 0.6)) ** 3 + 0.35 * Math.abs(Math.sin(angle * 7))
    const reach = radius * (1.35 + 0.8 * streamer + 0.35 * ((ray * 0.61803) % 1))
    const light = context.createLinearGradient(0, -radius, 0, -reach)
    light.addColorStop(0, `rgba(255, 244, 228, ${0.09 * totality})`)
    light.addColorStop(0.35, `rgba(255, 236, 214, ${0.035 * totality})`)
    light.addColorStop(1, 'rgba(255, 236, 214, 0)')
    context.fillStyle = light
    context.beginPath()
    context.moveTo(-radius * 0.16, -radius * 0.95)
    context.lineTo(0, -reach)
    context.lineTo(radius * 0.16, -radius * 0.95)
    context.fill()
  }
  context.restore()

  context.fillStyle = '#fff3dc'
  context.beginPath()
  context.arc(x, y, radius, 0, Math.PI * 2)
  context.fill()

  const moon = Math.round(14 - 8 * dark)
  context.fillStyle = `rgb(${moon + 12}, ${moon}, ${moon + 8})`
  context.beginPath()
  context.arc(x + offset * radius * 1.7, y - offset * radius * 0.75, radius * 1.015, 0, Math.PI * 2)
  context.fill()
}

/** Plays the eclipse on the canvas once, and records it. Gives nothing where recording is not possible. */
function record(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D): Promise<string> {
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) return Promise.resolve('')
  return new Promise((resolve) => {
    const stream = canvas.captureStream(60)
    const chunks: Blob[] = []
    const options: MediaRecorderOptions & { videoKeyFrameIntervalDuration: number } = {
      videoBitsPerSecond: 12_000_000,
      videoKeyFrameIntervalDuration: 100,
    }
    const recorder = new MediaRecorder(stream, options)
    recorder.ondataavailable = event => chunks.push(event.data)
    recorder.onstop = () => {
      for (const media of stream.getTracks()) media.stop()
      resolve(URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType })))
    }
    recorder.start()

    const start = performance.now()
    requestAnimationFrame(function step(now) {
      const time = Math.max(0, now - start) / 1000 / SECONDS
      draw(context, Math.min(1, time))
      if (time < 1.03) requestAnimationFrame(step)
      else recorder.stop()
    })
  })
}

let mounted = true
onMounted(async () => {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')
  if (!context) return
  draw(context, 0)
  firstFrame.value = canvas.toDataURL('image/jpeg', 0.9)
  recording ??= record(canvas, context)
  const url = await recording
  if (mounted) clip.value = url
})
onBeforeUnmount(() => { mounted = false })
</script>

<template>
  <VideoScrub
    class="eclipse"
    :class="{ 'is-variant': title }"
    v-bind="props.settings"
    :src="String(props.settings?.src || clip)"
    :poster="String(props.settings?.poster || firstFrame)"
    :label="String(props.settings?.label || 'The moon slides in front of the sun and away again')"
    @progress="progress = $event"
  >
    <div class="caption">
      <span>{{ title ?? phase }}</span>
      <span class="clock" aria-hidden="true">{{ clock }}</span>
    </div>
  </VideoScrub>
</template>

<style scoped>
.eclipse {
  --remco-video-scrub-height: 84vh;
  --remco-video-scrub-top: 8vh;
  --remco-video-scrub-radius: 20px;
}

.is-variant {
  --remco-video-scrub-height: 64vh;
  --remco-video-scrub-top: 18vh;
}

.caption {
  position: absolute;
  inset: auto 0 0;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: clamp(20px, 5vw, 36px);
  color: #fff6e9;
  font-size: clamp(26px, 6vw, 44px);
  line-height: 1.1;
  letter-spacing: -0.03em;
}

.clock {
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
}
</style>
