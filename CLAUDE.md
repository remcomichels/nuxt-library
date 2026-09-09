# nuxt-library monorepo

An npm-workspaces monorepo: a Vue component library published as several
independently-installable `@remco/*` packages, plus a docs/showcase site
that demos all of them.

```
apps/docs/         # Nuxt 4 docs & showcase site — see apps/docs/CLAUDE.md
packages/*/         # One npm package per component family (e.g. thinking-orbs)
```

## The core rule: packages are independent

Each `packages/<name>` is its own publishable unit (`@remco/<name>`). It must
never import from another package or from `apps/docs`. `npm install
@remco/thinking-orbs` must pull in exactly that package's code plus its
declared `peerDependencies` (just `vue`) — nothing else in this repo.
`apps/docs` is the only place allowed to depend on every package at once.

## Package shape (follow `packages/thinking-orbs`)

- `src/index.ts` — the package's only public entry point; re-export from
  internal files, don't let consumers deep-import.
- Plain `.ts` files, not `.vue` SFCs — components are `defineComponent` +
  a render function (`h()`). This keeps the package's own build (`unbuild`)
  free of Vue SFC compiler plugins.
- No CSS/LESS files and no Nuxt/VueUse auto-imports — inline styles where
  needed (`style: 'display:block'` etc.) and plain Vue APIs
  (`ref`/`watch`/`toValue`/`onScopeDispose`) only. `vue` is a
  `peerDependency`, never a `dependency`.
- `build.config.ts` (unbuild) → `dist/` as ESM + CJS + `.d.ts`.
- Package-local `tsconfig.json` (`noEmit`, `noUncheckedIndexedAccess`) — not
  the Nuxt app's tsconfig.
- A `README.md` with install/usage — this doubles as the source the docs
  site's "Install & usage" tab is written from.

## apps/docs

The showcase/docs site. It's a full Nuxt 4 app with its own stack
(Storyblok, Supabase, LESS, GSAP/Lenis) and its own conventions — see
[apps/docs/CLAUDE.md](apps/docs/CLAUDE.md) and `apps/docs/.claude/skills/*`.
Those skills are Nuxt/Storyblok/LESS-specific and intentionally live under
`apps/docs/.claude/` rather than at the repo root, so they don't fire when
editing framework-agnostic `packages/*` code.

## Commands (run from the repo root)

```bash
npm install         # installs + links every workspace
npm run dev          # apps/docs dev server
npm run build         # every workspace's own build script (--if-present)
npm run lint          # every workspace's own lint script (--if-present)
npm run typecheck     # every workspace's own typecheck script (--if-present)
```

Package manager: **npm only** (workspaces), not pnpm or yarn.
