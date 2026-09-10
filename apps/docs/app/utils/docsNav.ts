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

/**
 * The personal roadmap — planned packages not built yet, shown muted in the
 * sidebar under "Components". `from` names the apps/docs composable(s) an
 * item would be built out of, where one already exists (see
 * apps/docs/app/composables/) — everything else starts from scratch.
 *
 * Order: every flat (no-children) item first, then every category that
 * expands into sub-items — kept as two separate blocks in the sidebar.
 */
export interface DocsPlannedItem {
  label: string
  from?: string
  children?: DocsPlannedItem[]
}

export const DOCS_NAV_PLANNED: DocsPlannedItem[] = [
  // Flat items — no sub-items, nothing to expand.
  { label: 'Marquee', from: 'useMarquee' },
  { label: 'Globe' },
  { label: 'Cursor', from: 'useCustomCursor' },
  { label: 'Animated Lists / Toast' },
  { label: 'Modal Cards' },
  { label: 'Count Up', from: 'useCountUp' },
  { label: 'Parallax', from: 'useParallax' },
  { label: 'Scroll Progress', from: 'useScrollProgress' },
  { label: 'Tilt Card', from: 'useTilt' },
  { label: 'Floating Elements', from: 'useMagnetic (ambient drift — not cursor-magnetic, despite the name)' },
  { label: 'Video Scrub', from: 'useVideoScrub' },

  // Categories — expand into their own sub-items.
  {
    label: 'Text',
    children: [
      { label: 'Stagger reveal' },
      { label: 'Split / letter reveal', from: 'useLetterAnimation, useSplitText' },
      { label: 'Line reveal', from: 'useLineReveal' },
      { label: 'Word fade', from: 'useWordFade' },
      { label: 'Word reveal', from: 'useWordReveal' },
      { label: '???' },
    ],
  },
  {
    label: 'Backgrounds',
    children: [
      { label: 'Blinking squares' },
      { label: 'Glass' },
      { label: 'Grain' },
    ],
  },
  {
    label: 'Gallery',
    children: [
      { label: '3D gallery' },
      { label: 'Infinite gallery' },
      { label: 'Stacking cards', from: 'useStackingCards' },
    ],
  },
  {
    label: 'Image',
    children: [
      { label: 'Particle image' },
      { label: 'Pixel reveal' },
      { label: 'Pixel morph on hover' },
      { label: 'Blur-up reveal', from: 'useImageReveal' },
      { label: 'Clip-path reveal', from: 'useClipReveal' },
    ],
  },
  {
    label: 'Charts',
    children: [
      { label: 'Area' },
      { label: 'Bar' },
      { label: 'Candlestick' },
      { label: 'Choropleth' },
      { label: 'Composed' },
      { label: 'Funnel' },
      { label: 'Gauge' },
      { label: 'Heatmap' },
      { label: 'Line' },
      { label: 'Profit/Loss line' },
      { label: 'Live line' },
      { label: 'Pie' },
      { label: 'Radar' },
      { label: 'Ring' },
      { label: 'Scatter' },
      { label: 'Sankey' },
      { label: 'Sunburst' },
    ],
  },
]
