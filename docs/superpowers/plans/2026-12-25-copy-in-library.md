# Copy-in Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `remco add marquee` copies an editable component into any Nuxt project, and one folder per item generates its docs page.

**Architecture:** `library/<name>/` holds an item's code, demo and `meta.json`. A dependency-free Node script copies items into a site. The docs app globs the same folders to build its menu, pages and playground.

**Tech Stack:** Node 24 (`node:test`), Vue 3.5, Nuxt 4, GSAP 3, Reka UI 2 (docs only), playwright-core (measuring only).

**Spec:** `docs/superpowers/specs/2026-12-25-copy-in-library-design.md`

## Global Constraints

- npm only. Work on branch `remco-library`, never directly on `main`.
- Items land in `app/components/remco/<name>/`; components are `<Remco…>`; CSS variables are `--remco-*`, always with a fallback value.
- **The component file is the PascalCase of its folder** (`thinking-orb/ThinkingOrb.vue`). Otherwise Nuxt names it `RemcoThinkingOrbsThinkingOrb` (tested).
- **Prefer one `.vue` file per item.** Nuxt also registers `.ts` files in `components/` as unused component names (tested: harmless, types stay clean), so split only when a file gets hard to read.
- Item code imports only `vue`, its declared dependencies, `./*` and `../_shared/*`, and imports everything explicitly: no Nuxt or VueUse auto-imports.
- Items use scoped plain CSS: no LESS, Tailwind or Reka UI.
- Items are SSR-safe, show their content without JavaScript, respect reduced motion, stop when off-screen, and clean up on unmount.
- A demo costs under 3 ms a frame on the development Mac.

## Review Focus

1. `remco add` in a folder that isn't a project: says so and writes nothing (Task 1).
2. Adding an item whose copy was edited: the edits survive unless `--force` (Task 1).
3. A site edited a shared helper that a second item also needs: the helper is kept and named in the output (Task 1).
4. Marquee content narrower than the screen: no empty gap (Task 5).
5. Leaving a page mid-animation: no leftover ScrollTriggers or frame callbacks (Tasks 4–6).

## Files

| Path | Responsibility |
|---|---|
| `bin/remco.mjs` | Command line: `add`, `list` |
| `scripts/items.mjs` | Find, read, validate items; decide which files to copy |
| `scripts/check.mjs`, `scripts/new.mjs` | `npm run check`, `npm run new` |
| `scripts/measure.mjs` | Frame cost and page errors in real Chrome |
| `tests/*.test.mjs` | `node:test` tests |
| `library/_shared/*.ts` | Helpers used by several items |
| `library/<name>/` | The items |
| `apps/docs/app/utils/library.ts` | Loads every item for the docs |
| `apps/docs/app/pages/docs/components/[name].vue` | The one generated page |

---

### Task 1: `remco add` and `remco list`

**Files:** Create `bin/remco.mjs`, `scripts/items.mjs`, `tests/remco.test.mjs`. Modify `package.json`.

**Interfaces — Produces:**
- `listItems(root: string): Item[]` where `Item = { name, dir, meta }`; skips `_shared`
- `filesToCopy(root, name): { from: string, to: string }[]`; `to` is relative to the site; excludes `meta.json` and `demo.vue`; includes `_shared/<helper>.ts` for each entry in `meta.shared`
- `run(argv: string[], { cwd, root, install, log }): number` (exit code); `install(cwd, ['gsap@^3.14.2'])` is injected so tests don't touch npm

- [ ] **Step 1:** `git switch -c remco-library`, then commit the finished fixes, the spec and this plan as two commits (`fix: …`, `docs: …`).
- [ ] **Step 2: Write failing tests** using a temp library (`marquee` with `shared: ["useRaf"]` and `dependencies: { "gsap": "^3.14.2" }`) and a temp site:
  - `add copies component and shared helper, not meta or demo`: `Marquee.vue` and `_shared/useRaf.ts` exist under `app/components/remco/`; `meta.json` and `demo.vue` don't; returns 0
  - `add installs only missing dependencies`: `install` called with `['gsap@^3.14.2']`; not called when the site already lists gsap
  - `add outside a project writes nothing`: no `package.json` → returns 1, `app/` absent, message contains `package.json`
  - `add keeps an edited copy`: edit the copy, add again → returns 1, edit intact, message names `Marquee.vue`; with `--force` → returns 0, file replaced
  - `add keeps an edited shared helper`: edited `useRaf.ts` survives, returns 0, message names it; replaced only with `--force`
  - `unknown item` → returns 1 and lists the available names; `../x` as a name is rejected the same way
  - `list` prints name and description of each item
- [ ] **Step 3:** `node --test tests/` → FAIL (module not found).
- [ ] **Step 4:** Implement. All checks run before the first write. In root `package.json` add `"bin": { "remco": "./bin/remco.mjs" }` and `"test": "node --test tests/"`.
- [ ] **Step 5:** `npm test` → PASS. Commit `feat: add the remco command`.
- [ ] **Step 6 (Remco):** run `npm link` in the library once. If npm reports a permission error (its global folder is `/usr/local`), don't use sudo; add `alias remco="node <library path>/bin/remco.mjs"` to `~/.zshrc`.

### Task 2: Item format, `npm run check` and `npm run new`

**Files:** Create `scripts/check.mjs`, `scripts/new.mjs`, `tests/check.test.mjs`. Modify `scripts/items.mjs`, `package.json`, `.github/workflows/ci.yml`.

**Interfaces — Produces:** `validateItem(root, name): string[]` (problems, empty when fine) and this `meta.json` shape:

```ts
interface Meta {
  title: string; category: string; description: string; howItWorks: string; useWhen: string
  dependencies: Record<string, string>   // package → version range
  shared: string[]                       // names in library/_shared
  slot?: string                          // example slot text for the usage snippet
  settings: Setting[]
  cssVariables: { name: string; default: string; description: string }[]
}
interface Setting {
  name: string; description: string; default?: unknown
  type: 'number' | 'boolean' | 'choice' | 'color' | 'text' | 'advanced'  // advanced = documented, no control
  min?: number; max?: number; step?: number   // number
  options?: string[]                          // choice
}
```

- [ ] **Step 1: Write failing tests**, one broken fixture each, asserting the message names the culprit: empty `howItWorks`; setting without a matching prop; prop without a setting; import of undeclared `gsap/ScrollTrigger`; import of `../other-item/X.vue`; `reka-ui` as a dependency; unknown shared helper; component file not matching its folder; `--remco-*` used in CSS without a fallback or missing from `cssVariables`. Plus: a valid item returns `[]`, and `new` output has only the "fill in" problems for its empty texts.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement. Read props with `compileScript(parse(src).descriptor, { id: name }).bindings`, keeping entries equal to `'props'` (from `vue/compiler-sfc`; tested). Items therefore use `withDefaults(defineProps<…>())`, not destructured props. `npm run new <name>` creates `<Name>.vue`, `demo.vue` and `meta.json`, and refuses an existing name.
- [ ] **Step 4:** Add `check` and `new` scripts. In CI, replace the "Build packages" step with `npm test` and `npm run check`.
- [ ] **Step 5:** `npm test` → PASS. Commit `feat: item format, check and new commands`.

### Task 3: Generated docs

**Files:** Create `apps/docs/app/utils/library.ts`, `pages/docs/components/[name].vue`, `components/docs-playground.vue`, `tests/usage.test.mjs`, `scripts/usage.mjs`. Modify `docsNav.ts`, `docs-sidebar.vue`, `docs-topbar.vue`, `docs-tabs.vue`, `nuxt.config.ts`, `apps/docs/package.json`.

**Interfaces:**
- Consumes: `Meta`, `Setting` (Task 2).
- Produces: `LIBRARY: { name: string; meta: Meta; demo: AsyncComponent }[]`; `usageSnippet(name, meta, values): string` in `scripts/usage.mjs`, shared by the docs and its test. A `demo.vue` takes an optional prop `settings?: Record<string, unknown>`: absent on Preview, live values on Playground.

- [ ] **Step 1: Failing test** for `usageSnippet`: only non-default values appear; number and boolean are bound (`:speed="40"`, `paused`); text is a plain attribute with `"` escaped; the slot text is included; component is `<RemcoMarquee>`.
- [ ] **Step 2:** Implement it; `npm test` → PASS.
- [ ] **Step 3:** In `nuxt.config.ts`, allow the repo root in `vite.server.fs`. In `library.ts`, load `../../../../library/*/meta.json` eagerly and `demo.vue` lazily with `import.meta.glob`.
- [ ] **Step 4:** Add `reka-ui@^2.13.0` to `apps/docs`. Rebuild `docs-tabs.vue` on Reka Tabs with its current look and `v-model` contract. Build `docs-playground.vue` with Reka Slider, Select and Switch, plus native colour and text inputs.
- [ ] **Step 5:** `[name].vue` keeps the current tabs (Preview, Install & Usage, Props, Playground) and adds "How it works" and "Use it when". The install block shows `remco add <name>`. An unknown name gives the 404 page. Lazy-load demos so a page only runs its own.
- [ ] **Step 6:** The sidebar groups `LIBRARY` by category and hides a planned entry once its item exists. The topbar "Components" link goes to the first item.
- [ ] **Step 7:** With a temporary item from `npm run new`, check in the browser that its page, menu entry, arrow keys on tabs, playground and copy button work at 1440 and 390 px. Remove it. Run lint and typecheck. Commit `feat: generate docs from the library`.

### Task 4: Thinking Orb and the measuring script

**Files:** Create `scripts/measure.mjs`, `library/thinking-orb/{ThinkingOrb.vue,demo.vue,meta.json}`. Move `engine.ts`, `types.ts`, `useThinkingOrb.ts` there with `git mv`. Delete the old orb page, playground and LESS.

**Interfaces — Produces:** `npm run measure -- <name>` prints `ms/frame` and page errors; exits 1 above 3 ms or on any error.

- [ ] **Step 1:** Write `measure.mjs` with `playwright-core` (root devDependency) driving installed Chrome against `BASE_URL` (default `https://localhost:3000`), about 5 s per run. **Cost = main thread + GPU**, taken from a trace of `CrRendererMain` and `CrGpuMain`: script time alone missed the Flowing orb's 11 ms.
- [ ] **Step 2: Prove it catches that case:** a temporary demo making 130 blurred strokes a frame → exit 1; an empty demo → exit 0.
- [ ] **Step 3:** Turn `ThinkingOrb.ts` into an SFC with the same props, defaults and `aria-label`. `modeOptions` becomes an `advanced` setting. The demo shows all 13 states without `settings`, a single orb with them, and uses `theme="dark"`.
- [ ] **Step 4:** Measure a single orb in each state (limit 3 ms) and the 13-orb grid (recorded, exempt: it is a showcase, about 10 ms today).
- [ ] **Step 5:** Navigate away and back 5 times → running frame callbacks don't increase.
- [ ] **Step 6:** `remco add thinking-orb` into an empty Nuxt project; `nuxt build` and typecheck pass there. Commit `feat: thinking orb as a library item`.

### Task 5: Marquee

**Files:** Create `library/_shared/{useReducedMotion,useRaf}.ts`, `library/marquee/*`. Source: `useMarquee.ts`.

**Interfaces — Produces:** `useReducedMotion(): { reduced: Ref<boolean> }` on `matchMedia` (today's uses VueUse); `useRaf(): { add(cb: (time: number, deltaTime: number) => void): () => void }` on one shared `requestAnimationFrame`, with time in seconds and delta in ms as now. Neither needs GSAP, so Marquee has no dependencies.

- [ ] **Step 1:** Component with a default slot and the settings `speed` 20 (px/s), `direction` `left|right`, `scrollBoost` 8 (maximum multiplier; 1 turns it off), `flipOnScroll` true, `pauseOnHover` false; CSS variable `--remco-marquee-gap` 2rem.
- [ ] **Step 2:** Repeat the content enough times to fill the container plus one copy, recomputed on resize. Copies are `aria-hidden` and `inert`.
- [ ] **Step 3: Check in the browser:** one short word at 2560 px leaves no gap; reduced motion shows it still; a screen reader tree has the text once; navigating away stops its callback.
- [ ] **Step 4:** `npm run check`, `npm run measure -- marquee`, and `remco add marquee` in an empty project all pass. Commit `feat: marquee`.

### Task 6: Word reveal

**Files:** Create `library/word-reveal/*`. Source: `useWordReveal.ts`. Dependency: `gsap ^3.14.2`.

- [ ] **Step 1:** Component with a text slot and the settings `tag` (`h1|h2|h3|p|span`, default `p`), `duration` 0.9, `stagger` 0.3, `offset` 20 (px), `rotate` 5 (deg), `start` `'top 90%'`. The global `initPage` event and data attributes disappear.
- [ ] **Step 2:** After fonts load, split and animate inside `gsap.context()`; revert it on unmount. Words are hidden by script only, so the text shows if JavaScript fails.
- [ ] **Step 3: Check in the browser:** animates on scroll; reduced motion shows plain text; resizing after the reveal wraps normally; `ScrollTrigger.getAll().length` returns to its starting value after leaving the page.
- [ ] **Step 4:** Check, measure and `remco add` in an empty project (GSAP gets installed). Commit `feat: word reveal`.

### Task 7: Remove the npm package setup

- [ ] **Step 1:** Delete `packages/`, its workspace entry and the docs dependency; run `npm install`.
- [ ] **Step 2:** Rewrite both `CLAUDE.md` files, `README.md`, the introduction and installation pages, and the package example in the `code-structure-conventions` skill to the new rules. Keep the general Nuxt conventions.
- [ ] **Step 3:** `grep -rn "@remco/\|packages/" --exclude-dir=node_modules --exclude-dir=.git .` finds only `docs/superpowers/`. Lint, typecheck, `npm test`, `npm run check` and the docs build pass. Commit `refactor: replace npm packages with the library`.

**The system is complete here. Review it before continuing.**

### Tasks 8–10: The remaining effects

One commit per item, same steps as Task 6: component, browser check, `check`, `measure`, `remco add`. The composables' option names and defaults become the settings; selectors, data attributes and `useState` signals disappear. Delete each composable once its item works.

| Task | Item ← source | Notes |
|---|---|---|
| **8 Text** | `line-reveal` ← useLineReveal | gsap; re-splits on resize |
| | `letter-reveal` ← useLetterAnimation | gsap; duration 0.9, stagger 0.03, blur 6 |
| | `word-fade` ← useWordFade | gsap; scrubbed; opacityFrom 0.2 |
| | `count-up` ← useCountUp | gsap; duration 2; the server renders the final number |
| **9 Images & scroll** | `clip-reveal` ← useClipReveal | gsap; direction, duration 1 |
| | `image-reveal` ← useImageReveal | gsap; blur 20, scale 1.1; handles cached images |
| | `parallax` ← useParallax | gsap; amount 5 |
| | `stacking-cards` ← useStackingCards | gsap |
| | `video-scrub` ← useVideoScrub | gsap |
| | `scroll-progress` ← useScrollProgress | no dependency |
| | `reveal` ← useInview | no dependency |
| **10 Pointer & page** | `tilt-card` ← useTilt | max 12, perspective 1000, scale 1.02; off on touch |
| | `cursor` ← useCustomCursor | lerp 0.18; off on touch |
| | `float` ← useMagnetic | renamed: it drifts, it isn't magnetic |
| | `intro` ← useIntro | gsap; the docs app then uses this item |

Not items: `useRaf` and `useReducedMotion` (shared helpers), `useScrollVelocity` (shared if a second item needs it), `useSplitText` (GSAP already does this), `usePageTransition` (only a signal for the old composables; delete it last, with the `animation-patterns` catalog).

New ideas from the "Soon" list each start with `npm run new <name>`.
