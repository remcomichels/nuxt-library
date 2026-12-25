---
name: animation-patterns
description: >
  Animation conventions for the docs site in apps/docs. Use this skill any time you write GSAP
  animations, add ScrollTrigger, work with Lenis, add scroll or entrance effects, text reveals,
  hover motion, a marquee or a page intro in apps/docs. Also fire when the user says "animate this",
  "add a scroll animation", "reveal text on scroll", "marquee", "smooth scroll", "add an entrance
  animation", or any phrasing that involves motion, timing, or GSAP. CRITICAL rules: (1) Use an
  existing component from library/ before writing an animation. (2) Everything is cleaned up on
  unmount. (3) Respect reduced motion. (4) Never access document/window outside onMounted or
  import.meta.client. For building a library component, follow the root CLAUDE.md instead.
---

# Animation patterns (apps/docs)

## 1. Look in the library first

`library/` holds the finished effects: text reveals, marquee, parallax, tilt, cursor, intro and more.
Run `node bin/remco.mjs list` from the repo root to see them. The docs site imports them directly:

```ts
import Reveal from '../../../../library/reveal/Reveal.vue'
```

A new effect that could be useful in a website belongs in `library/` (`npm run new <name>`), not here.
The rules for that are in the root `CLAUDE.md`.

## 2. What the plugins provide

- `app/plugins/gsap.client.ts`: `$gsap` and `$ScrollTrigger`, with `power3.out` as the default ease.
- `app/plugins/lenis.client.ts`: `$lenis`, smooth scrolling with its own frame loop. Don't call
  `lenis.raf()` and don't create a second instance.
- `app/plugins/main.client.ts`: runs `initGlobalInteractions()` after every page load.

In `.vue` files and `app/assets/js/`, use `$gsap` and `$ScrollTrigger` from `useNuxtApp()` inside
`onMounted`. In `app/composables/`, import from `gsap` directly: the plugins don't exist on the server.

## 3. Clean up on unmount

Pages are swapped without a reload, so anything left behind keeps running.

```ts
let context: gsap.Context | undefined

onMounted(() => {
  context = $gsap.context(() => {
    $gsap.from('.card', { y: 40, scrollTrigger: '.cards' })
  }, root.value)
})
onUnmounted(() => context?.revert())
```

Also disconnect observers, remove listeners and unsubscribe from `useRaf`. Never call
`ScrollTrigger.killAll()`: it also stops the animations of other components.

## 4. Reduced motion

`useReducedMotion()` returns `{ reduced }`. Show the content and skip the movement.

## 5. CSS or GSAP

Use a CSS transition with a class for a simple change when something comes into view. Use GSAP for
staggering, scrubbing and timelines. Animate `transform`, `opacity` and `clip-path`, not layout.

## 6. Lenis

```ts
const { $lenis } = useNuxtApp()
$lenis.scrollTo(target, { offset: -100 })
```

Lenis takes over the wheel for the whole page. Give elements with their own scrolling
`data-lenis-prevent`.

## Related skills

- File locations: `code-structure-conventions`
- CSS animation tokens (`@ease`, `@durationFast`): `less-design-system`
