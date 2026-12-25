# Design: a library you download as editable code

Status: approved. Date: 2026-12-25.

## Why

A personal collection of high-end effects and components for building
award-level websites quickly. It will grow a lot, so three things have to stay
easy: adding an item, understanding it, and getting it into a site and
adjusting it there.

Today:

- The documented `npm install @remco/thinking-orbs` fails; it was never published.
- One new component means a package, a handwritten docs page, a custom
  playground, a menu entry, and its props written in three places.
- About 20 finished effects sit in `apps/docs/app/composables`, where other
  projects can't get them. Many use GSAP, which the "only Vue" rule forbids.

## Goals

- One command downloads an item into a Nuxt project as readable, editable files.
- One folder holds everything about an item. The docs are generated from it.
- One command creates that folder.

## Not goals

- Publishing to npm, or pushing updates into sites that already copied an item.
- React support.
- Building the whole roadmap now. This is the system plus three items to prove it.

It has failed if adding an item still means editing files outside its folder,
or if a downloaded item needs this repo's LESS, Tailwind or global setup.

## Approaches

| | Good | Bad |
|---|---|---|
| **Copy the source in (chosen)** | Fully adjustable per site, no publishing | Fixes don't reach old copies by themselves |
| npm package per item (today's plan) | Easy updates | Hard to customise, slow to add to |
| One big npm package | Simplest to publish | Hard to customise, and every site depends on all of it |

Remco chose editable source, with CSS variables for styling, and no third-party
UI library or downloader in his websites.

**Download command: our own small script, `remco`.** It copies an item's folder from
the library on this Mac into the current website. Trialled on 2026-12-25 with a
throwaway version: it copied the files, left out the demo and `meta.json`, and
refused to overwrite an existing item. Rejected: `shadcn-vue` (a third-party
tool plus a settings file in every site) and running the script through npm
straight from GitHub (npm 12 on this Mac has `allow-git = none`, which blocks it).

## How it works

### One folder per item

```
library/
  marquee/
    meta.json        name, category, explanation, settings, dependencies
    Marquee.vue      the component (or a use*.ts for a pure composable)
    useMarquee.ts    its logic, if it needs a separate file
    demo.vue         what the docs preview shows; never downloaded
```

```json
{
  "title": "Marquee",
  "category": "Motion",
  "description": "An endless strip that speeds up as you scroll.",
  "howItWorks": "Two identical tracks move side by side and wrap around.",
  "useWhen": "Logo rows and oversized headlines.",
  "dependencies": {},
  "settings": [
    { "name": "speed", "type": "number", "default": 20, "min": 0, "max": 200,
      "description": "Pixels per second." }
  ],
  "cssVariables": [
    { "name": "--remco-marquee-gap", "default": "2rem", "description": "Space between items." }
  ]
}
```

### What you do

```bash
npm run new marquee     # in the library
remco add marquee          # in a website
```

Files land in `app/components/remco/marquee/`, so Nuxt offers `<RemcoMarquee>` without
an import. A site needs no setup. `remco` becomes available everywhere after
running `npm link` once in the library. `remco list` shows what there is, and
adding an item that is already there lists the files that differ and stops;
`remco add marquee --force` replaces them.

### Docs that build themselves

One page template reads every `meta.json` and produces the menu, preview,
explanation, install command, settings table and playground. The playground
picks a control per setting type: number → slider, choice → select, yes/no →
switch, colour → colour picker. The planned "Soon" list stays, and an entry
disappears from it once its folder exists.

### Rules for every item

- **Self-contained.** No imports from the docs site or its LESS. Shared helpers
  such as reduced-motion are listed in the item and downloaded with it.
- **Ordinary Vue files with scoped plain CSS.** They are meant to be read and
  edited, so today's "no `.vue`, no CSS" package rule goes.
- **Dependencies are allowed but declared:** GSAP for motion that needs it. The command
  installs only what the item lists.
- **Styling through variables with a built-in fallback**, for example
  `var(--remco-ease, cubic-bezier(.6, 0, .2, 1))`. An item looks right with no
  setup, and a site can override `--remco-*` once to restyle everything.
- **Respects reduced motion, cleans up after itself, stops when off-screen.**
- **Affordable to run.** The Flowing orb took about 11 ms a frame unnoticed, so
  a new item's demo is measured before it is added. Target: under 3 ms a frame
  on the development Mac.

### Reka UI: docs site only

The docs site's own tabs and playground controls use Reka UI, which adds the
arrow-key support the current tabs lack. Library items never depend on it, so it
never ends up in a website. Interactive items (modals, menus) are built by hand
on browser features such as `<dialog>`, with keyboard and focus behaviour tested.

### Checks

`npm run check` runs locally and in CI, and fails when an item has no
explanation, its settings don't match its component's props, it imports
something undeclared or outside its folder.

## Order of work

1. **Build `remco add`** and prove it with one item in an empty Nuxt project.
2. Folder format, checks and `npm run new`.
3. Generated docs pages, menu and playground, with Reka UI controls.
4. Three items: **Thinking Orb** (move the existing one), **Marquee** (no
   dependencies), **Word reveal** (GSAP).
5. Remove `packages/`, and update both `CLAUDE.md` files, the README and CI to
   the new rules.

The existing composables are starting material, not finished items: each is
reworked into a component. After these three, the rest follow, then the first
interactive component (modal cards).

## Things to know

- `remco` needs the library on the machine. On another computer, clone it first.
- Step 5 replaces the "packages are independent" rule in `CLAUDE.md`. Items stay
  independent of each other; they are just no longer npm packages.
- herdr is optional. It suits building several items at once, one agent per
  folder, and nothing here depends on it.

## Left to the builder

Exact script names and layout, how settings are compared with props, and the
visual details of the generated pages (keep the current look).
