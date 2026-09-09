# @remco/thinking-orbs

A tiny, dependency-free animated "thinking" indicator for Vue 3 — a particle
sphere drawn on a single `<canvas>`, with 13 different states/motions (spin,
scan, solve, listen, connect, weave, compose, breathe, shape, think, plan,
flow, twist). Pure Canvas 2D, no WebGL, no runtime dependencies beyond Vue
itself.

## Install

```bash
npm install @remco/thinking-orbs
```

## Usage

```vue
<script setup lang="ts">
import { ThinkingOrb } from '@remco/thinking-orbs'
</script>

<template>
  <ThinkingOrb state="searching" :size="64" />
</template>
```

## Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `state` | `OrbState` | `'working'` | Which of the 13 states to draw — see below. |
| `size` | `number` | `64` | Logical (CSS pixel) size of the square canvas. |
| `speed` | `number` | `1` | Multiplies the mode's base rotation speed. |
| `color` | `string \| null` | `null` | CSS colour (`#rrggbb` or `rgb()`/`rgba()`). `null` draws plain grayscale. |
| `theme` | `'auto' \| 'light' \| 'dark'` | `'auto'` | `'auto'` follows `prefers-color-scheme`. |
| `dotDensity` | `number` | `1` | Multiplies dot/segment counts. |
| `dotSize` | `number` | `1` | Multiplies dot radius and line width. |
| `paused` | `boolean` | `false` | Freezes the animation on its current frame. |
| `modeOptions` | `OrbModeOptions` | — | Advanced per-mode overrides (see `src/engine.ts`). |
| `label` | `string` | — | Overrides the default `aria-label`. Pass `''` to omit it for decorative use. |

The orb automatically respects `prefers-reduced-motion` (renders one still
frame instead of animating), pauses while scrolled off-screen or the tab is
hidden, and resizes for `devicePixelRatio`.

## States

```
working · searching · solving · listening · connecting · weaving
composing · breathing · shaping · thinking · planning · flowing · twisting
```

## Composable

For manual control (e.g. drawing into your own `<canvas>` ref, or outside a
component's template), use `useThinkingOrb` directly — same options as the
component's props, each accepting a ref, a getter, or a plain value:

```ts
import { useThinkingOrb } from '@remco/thinking-orbs'

const canvasRef = ref<HTMLCanvasElement | null>(null)
useThinkingOrb(canvasRef, { state: 'thinking', size: 48 })
```

## Engine only

`generateOrbScene` / `drawOrbFrame` expose the underlying pure drawing
engine with no Vue dependency at all — useful for rendering into an
`OffscreenCanvas`, a worker, or tests.

```ts
import { drawOrbFrame } from '@remco/thinking-orbs'

drawOrbFrame(ctx, { state: 'flowing', size: 64, time: elapsedSeconds })
```
