// ─────────────────────────────────────────────────────────────────────────────
// Static sidebar/topbar nav config for the docs site. Plain data, no Vue
// reactivity — lives in utils/ per code-structure-conventions.
// ─────────────────────────────────────────────────────────────────────────────

export interface DocsNavLink {
  label: string
  to: string
}

export interface DocsNavGroup {
  title: string
  links: DocsNavLink[]
}

export const DOCS_NAV: DocsNavGroup[] = [
  {
    title: 'Getting Started',
    links: [
      { label: 'Introduction', to: '/docs/introduction' },
      { label: 'Installation', to: '/docs/installation' },
      { label: 'Accessibility', to: '/docs/accessibility' },
    ],
  },
  {
    title: 'Components',
    links: [
      { label: 'Thinking Orbs', to: '/docs/components/thinking-orbs' },
    ],
  },
]

/** Planned packages not built yet — shown muted in the sidebar so the roadmap is visible. */
export const DOCS_NAV_SOON: string[] = ['Gooey', 'Sliders', 'Charts']
