---
name: code-structure-conventions
description: >
  Enforces the file organization, naming, and import conventions for this Nuxt 4 boilerplate.
  Use this skill whenever you are: creating any new file (component, composable, plugin, utility,
  type, page, or server route); deciding where something should live; adding or consuming a global
  ($gsap, $lenis, $supabase, $ScrollTrigger); refactoring file locations; scaffolding a new
  feature; or any time code is being organized. If the user asks "where should I put X",
  "how do I add X", or "create a new X", this skill must fire. Also use it when writing code
  that touches animations, scroll effects, or Supabase — those have specific import rules that
  differ from standard Nuxt practice.
---

# Code Structure Conventions

This skill captures the conventions that differ from generic Nuxt 4 defaults — things that would
be easy to get wrong without knowing how this boilerplate is actually wired.

---

## Directory map

```
app/
├── app.vue                  # Root — initialises global useState only, renders <NuxtLayout />
├── router.options.ts        # Router config (scroll behaviour etc.)
├── components/
│   ├── *.vue                # Auto-imported as <NuxtXxx /> (Nuxt prefix applied)
│   └── storyblok/           # Auto-imported globally, NO prefix — matched by Storyblok component name
├── composables/
│   └── useXxx.ts            # Auto-imported, useXxx naming required
├── layouts/
│   └── default.vue          # Wraps every page: NuxtHeader → NuxtPage → NuxtFooter
├── pages/
│   ├── [...slug].vue        # Catch-all — handles every CMS/marketing URL via Storyblok
│   ├── index.vue            # Redirects "/" to /docs/introduction
│   ├── login.vue            # Standing exception — not CMS-driven
│   └── docs/                # The component-library docs site — plain code-driven pages,
│                             # not Storyblok. See code-structure-conventions §1.
├── plugins/
│   ├── *.client.ts          # Client-only (lenis, gsap, main)
│   └── *.ts                 # Both sides (supabase)
├── types/
│   ├── storyblok.ts         # Shared Storyblok types
│   └── supabase.d.ts        # Supabase type augmentation for NuxtApp / Vue
├── utils/
│   └── *.ts                 # Pure functions — auto-imported, no Vue reactivity
└── assets/
    ├── js/
    │   ├── main.ts          # Global JS entry — export initGlobalInteractions() here
    │   └── components/
    │       └── <name>.ts    # Logic for ONE specific .vue component, named to match it
    └── less/                # Styling (separate skill)

public/                      # Static assets — NOT inside app/
server/
└── plugins/
    └── sitemap.ts           # Nitro server plugins
```

---

## Rules that are easy to get wrong

### 1. CMS content vs. the docs site — two different routing trees

`app/pages/[...slug].vue` handles every marketing/CMS URL via Storyblok. Do NOT create new
top-level pages for CMS content — that still routes through the catch-all.

The docs site (component library docs — introduction, installation, accessibility, and each
`packages/*` component's doc page) is the exception: it is plain, code-driven Vue, not CMS
content, and lives under `app/pages/docs/**` as real pages (e.g. `app/pages/docs/introduction.vue`,
`app/pages/docs/components/thinking-orbs.vue`), using `definePageMeta({ layout: 'docs' })`. Nuxt's
router already prefers these specific routes over the `[...slug]` catch-all, so there's no
conflict. `app/pages/index.vue` redirects `/` to `/docs/introduction`.

Other standing exceptions: Nuxt system routes like `/api/*` (server routes) and the dedicated
`/login` page, neither of which is CMS-driven.

### 2. Component auto-import prefix

- `app/components/header.vue` → `<NuxtHeader />`
- `app/components/storyblok/Hero.vue` → `<Hero />` (no prefix, globally registered)

Never add `import Header from '~/components/header.vue'` — Nuxt handles it.

### 3. Consuming globals — never re-import

These are provided by plugins. Access them via `useNuxtApp()` — do not import the
libraries directly.

```ts
// ✅ Correct — in .vue files and layouts
const { $gsap, $ScrollTrigger, $lenis, $supabase } = useNuxtApp()

// ❌ Wrong in .vue files — unsafe: .client.ts plugins don't run during SSR,
// so $gsap/$ScrollTrigger are undefined when useNuxtApp() is called in setup
import { gsap } from 'gsap'
import Lenis from 'lenis'
import { createClient } from '@supabase/supabase-js'
```

**Exception — composables and plain TS modules import GSAP directly:**

```ts
// ✅ Correct in app/composables/ and app/assets/js/components/
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'

gsap.registerPlugin(ScrollTrigger, SplitText)  // idempotent, safe to call multiple times
```

Why: `useNuxtApp()` is not reliably available in composable setup contexts during SSR, and
`.client.ts` plugins don't run server-side anyway — so `$gsap` is undefined there. The direct
import uses ESM's singleton cache, so you get the same GSAP instance every time. This is the
safe path for composables and `assets/js/components/*.ts` helpers.

This does **not** apply to `$lenis` or `$supabase` — those must always come from `useNuxtApp()`.
See the `animation-patterns` skill for the full GSAP import rule and why it works.

### 4. One-component JS: `app/assets/js/components/<name>.ts`

Logic that belongs exclusively to one `.vue` component lives here, named to match the component.
`header.ts` is the logic file for `header.vue`. `footer.ts` is for `footer.vue`. There is a
strict 1:1 relationship — if the same logic is needed in more than one component, it should
be a composable instead (see Rule 5).

The `.vue` file imports directly from this path:
```ts
// header.vue <script setup>
import { useHeader } from '~/assets/js/components/header'
const { headerMenu, ctaMenu } = useHeader()
```

`app/assets/js/main.ts` is the global entry point. Anything that should run on every page
gets called from `initGlobalInteractions()` there.

### 5. Composables vs one-component JS vs utils

The key question is **scope of reuse**:

| | `app/composables/` | `app/assets/js/components/` | `app/utils/` |
|---|---|---|---|
| Used by many components | ✅ | ❌ | ✅ |
| Used by exactly one component | ❌ | ✅ | — |
| Contains Vue reactivity | ✅ | ✅ | ❌ |
| Pure function, no Vue state | ❌ | ❌ | ✅ |
| Auto-imported by Nuxt | ✅ | ❌ (explicit import) | ✅ |

- `useLetterAnimation`, `useInview`, `useMarquee` → `composables/` — reused across many Storyblok components
- `useHeader` → `assets/js/components/header.ts` — only ever used by `header.vue`
- `resolveStoryblokLink` → `utils/` — pure string transform, no Vue state

### 6. Plugin file naming

- `.client.ts` suffix → runs on client only (lenis, gsap, main interactions)
- `.ts` (no suffix) → runs on both server and client (supabase)

The supabase plugin is deliberately NOT `.client.ts` so the client is available during SSR.

### 7. Shared reactive state across components

Use `useState` (Nuxt's SSR-safe global ref) for state that must be shared between
unrelated components without a prop chain. Two built-in state keys:

```ts
const introComplete     = useState('introComplete', () => false)
const pageTransitioning = useState('pageTransitioning', () => false)
```

Composables read these to know when it is safe to run animations. Do not pass these as props.

### 8. TypeScript types

- Storyblok content types → `app/types/storyblok.ts`
- Supabase augmentation → `app/types/supabase.d.ts`
- Component-local types → top of the file they are used in
- Shared non-Storyblok types → `app/types/` with a descriptive filename

### 9. Static files

Anything in `public/` (images, fonts, manifests, robots) lives at the **project root**
`/public/`, not inside `app/`. Reference them as `/images/logo.png` etc.

### 10. Server-side code

Nitro plugins (e.g. sitemap generation) go in `server/plugins/`. Server API routes go in
`server/api/`. These are plain `.ts` files — no Vue imports.

---

## Related skills

When other skills also apply, defer to them for their domain:

- **LESS variables, vw units, and styling** → `less-design-system`
- **Storyblok component registration and `v-editable`** → `storyblok-patterns`
- **GSAP/Lenis composable patterns and ScrollTrigger lifecycle** → `animation-patterns`
