# nuxt-library

A monorepo for a small Vue component library — each component "family"
(thinking-orbs, and more to come: gooey, sliders, charts…) ships as its own
independently-installable npm package under the `@remco` scope, plus a docs
site that showcases all of them with live previews, install/usage snippets,
and a props playground (shadcn-style).

## Layout

```
apps/
  docs/                   # The showcase/docs site (Nuxt 4) — consumes the packages below
packages/
  thinking-orbs/          # @remco/thinking-orbs — an animated particle-sphere loader
  <next-package>/         # e.g. gooey, sliders, charts… each one the same shape
```

Every package under `packages/*` is self-contained: its own `package.json`,
its own `src/`, its own build. **Installing one package never pulls in
another's code** — `npm install @remco/thinking-orbs` gets you exactly that,
nothing else in this repo. `apps/docs` is the only thing that depends on all
of them at once, because it needs to demo every one.

A new package should follow the same shape as `packages/thinking-orbs`:
- `src/index.ts` — the only file the outside world imports from
- its own `package.json` (scoped `@remco/<name>`, `peerDependencies: { vue }`, nothing else required at runtime)
- `build.config.ts` (`unbuild`) + `tsconfig.json` for building `dist/` (ESM + CJS + `.d.ts`)
- a `README.md` with install/usage, matching the docs site's "Install & usage" tab for that package

## Getting started

```bash
npm install
npm run dev          # starts apps/docs
npm run build         # builds every workspace that defines a build script
npm run lint          # lints every workspace that defines a lint script
npm run typecheck     # typechecks every workspace that defines a typecheck script
```

This is an [npm workspaces](https://docs.npmjs.com/cli/v10/using-npm/workspaces)
monorepo — one `npm install` at the root installs and links every app and
package. Use npm only (not pnpm/yarn) — see [apps/docs/CLAUDE.md](apps/docs/CLAUDE.md)
for that app's own conventions (Nuxt/Storyblok/LESS specifics live there, not
at the repo root, since `packages/*` is framework-agnostic Vue and shouldn't
inherit Nuxt-specific rules).

## Publishing a package

```bash
cd packages/thinking-orbs
npm run build
npm publish --access public
```
