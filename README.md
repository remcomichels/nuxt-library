# nuxt-library

A personal library of Vue components for award-level websites. One command copies a component into a
Nuxt website, where the code is yours to change.

```bash
cd path/to/my-website
remco list
remco add marquee
```

```vue
<RemcoMarquee :speed="40">Selected work</RemcoMarquee>
```

## Set up once per computer

```bash
npm install
npm link        # makes `remco` available in every folder
```

## Layout

```
library/<name>/     # One component: the .vue file, demo.vue and meta.json
library/_shared/    # Small helpers that several components use
bin/remco.mjs       # The remco command
scripts/            # Create, check and measure components
apps/docs/          # The docs site; builds its pages and menu from library/
```

## Add a component

```bash
npm run new my-effect       # creates library/my-effect
npm run dev                 # see it at https://localhost:3000/docs/components/my-effect
npm run check my-effect     # is it complete, and safe to copy?
npm run measure my-effect   # how much time does it cost per frame?
```

Its page, settings table, playground and menu entry come from `meta.json`.
[CLAUDE.md](CLAUDE.md) has the rules every component follows.

## Commands

```bash
npm run dev            # docs site
npm test               # the command, the checks and the helpers
npm run test:browser   # every component in a real browser (needs Chrome)
npm run check          # every component's files
npm run lint
npm run typecheck
npm run build          # docs site
```

Use npm, not pnpm or yarn.
