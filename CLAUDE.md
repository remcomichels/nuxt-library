# nuxt-library

A personal library of Vue components for award-level websites, plus a docs site that shows them.
Components are **copied** into websites as editable source with `remco add <name>`. They are not
npm packages.

```
library/<name>/     # One component ("item")
library/_shared/    # Helpers that items may import
bin/remco.mjs       # `remco list`, `remco add <name…> [--force]`
scripts/            # new, check, measure, browser (opens one item for tests)
tests/              # node:test; tests/browser/<name>.test.mjs runs in Chrome
apps/docs/          # Nuxt 4 docs site, see apps/docs/CLAUDE.md
```

## The core rule: an item works anywhere

An item is copied into websites this repo knows nothing about. So it may only import `vue`, the
packages in its own `meta.json`, its own files (`./*`) and helpers (`../_shared/*`). Never from
another item or `apps/docs`. `npm run check` enforces this.

## An item

- `PascalName.vue`: must match the folder (`tilt-card/TiltCard.vue`), so Nuxt names it `<RemcoTiltCard>`.
  Prefer this single file.
  No part of the name starts with a number (`gallery3d`, not `gallery-3d`): Nuxt names it differently.
- `demo.vue`: shown on the docs page. Takes `settings?: Record<string, unknown>` and passes it on.
  Not copied to websites.
- `meta.json`: texts, settings, CSS variables and dependencies. The docs page, playground and menu
  are generated from it. Give a setting an `example` when the component is useless without it, so the
  usage code works when pasted, and a `usage` (`script`, `after`) when the tag alone is not enough. `bind` shows a setting as `:data="data"`, a variable
  from that script. `variants` (`name`, `title`, `settings`, and a `slot` when its code needs other content, and a `group` to put them together under a heading: two by two, the first one large when the number is odd) are other looks of the same item, shown live below
  the example. `"new": true` shows a New pill in the docs menu; remove the line when it is no longer new. `"holdHeading": true` keeps the title and tabs of its docs page in view while cards pile up below them. `title` goes to `demo.vue`, which shows it instead of its own heading. Only add one that clearly looks different at about 340px wide. Write plain English in short sentences.

Rules:

- Import everything explicitly, including from `vue`. No Nuxt or VueUse auto-imports.
- `withDefaults(defineProps<{…}>(), {…})`, and settings respond when they change.
- Settings with the same name mean the same thing in every item. `smoothing` is the seconds until 95%
  of the distance is covered (0 follows exactly): `1 - Math.exp(-3 * deltaTime / (smoothing * 1000))`.
  `start` is how far down the screen the top edge is when it plays, in % of the screen height: use
  `whenReached`. `ease` as text is a CSS easing (check it with `CSS.supports`); as a choice it lists its options.
- Scoped plain CSS. No LESS, Tailwind or UI library. Variables are named `--remco-<name>-*` and
  always have a fallback.
- Every item works on a light and a dark page. Take colours from the page (`currentcolor`, `Canvas`) or write `light-dark(light, dark)`: both follow the CSS
  `color-scheme`. What a script draws reads its colours again when they change: a 1ms `transition` on the element with `@transitionend`, or `isDark` and `onColorScheme` from `_shared/colorScheme`.
  In a demo too, except on top of a picture.
- Use the browser's own features first; add `gsap` only when it earns its place.
- Content is in the server HTML and visible without JavaScript.
- With reduced motion, show the content and skip the movement (`useReducedMotion`).
- Frame loops go through `useRaf`, stop off-screen, and everything is cleaned up on unmount.
- Other people's code: this repo is public. Reuse only MIT or similarly free code, with its full copyright and
  licence notice in a comment at the top of the file. Never copy or port React Bits or Vue Bits: their licence forbids it.
- Charts share `ChartFrame` (size, entrance, legend, tooltip, keyboard, table), `ChartAxes`, `ChartHover` (what follows the mouse in charts along an x axis; give `ChartFrame` the `xs` too), `chart` (maths), `chartColors`
  and `useSmooth` in `_shared`; `library/line-chart` shows how. They share the `--remco-chart-*` variables too, and settings
  with the same name (`data`, `x`, `series`, `label`, `height`, `grid`, `legend`, `duration`, `start`, `format`) mean the same.
- Options that charts share: `ChartBehind` (`background`, `bands`), `ChartFront` (`trend`, `values`, `notes`, the selected range), `ChartFill` (`fill` as `pattern` or `dither`),
  `ChartBrush` (`brush`), `ChartAxes` (`gridLines`, a second scale through `yRight`) and `ChartFrame` (`select`, `loading`). Their maths is in `chartExtras`. `line-chart` and `area-chart` use all of it. `tests/browser/chart-options.test.mjs` tests them in every chart that has them.
- The gooey items share `GooLayer`: it draws one liquid shape behind the elements it gets. An item only moves ordinary elements with CSS. They share the `--remco-gooey-*` variables too.
- The 3D picture galleries share `CardStage` (loading, WebGL, dragging, clicking, keyboard, the plain list) and `cardRenderer` (drawing, and which card is under the pointer). An item only says
  where its cards go (`arrange`, `spacing`, `find`); `library/ring-gallery` shows how. Settings and `--remco-gallery-*` variables with the same name mean the same. `demoCovers` has pictures for their demos.
- `active`, `range` and the other models of `ChartFrame` only change once the parent has the new value: don't read them back right after writing them.
- Never animate `fill` or `stroke` colours in `@keyframes`: with `color-mix()` and `currentcolor` that crashes the tab in Chrome 159.
- Under 3 ms per frame on top of the empty page (`npm run measure <name>`).

## apps/docs

A Nuxt 4 app with its own stack (LESS, Storyblok, Supabase, GSAP, Lenis, Reka UI) and conventions:
see [apps/docs/CLAUDE.md](apps/docs/CLAUDE.md) and `apps/docs/.claude/skills/*`. Those rules are for
the docs site only, not for `library/`.

## Commands (from the repo root)

```bash
npm install
npm run new <name>       # create an item
npm run check [<name>]
npm run measure <name>
npm test
npm run test:browser
npm run dev              # docs site
npm run lint
npm run typecheck
npm run build
```

Package manager: **npm only** (workspaces).
