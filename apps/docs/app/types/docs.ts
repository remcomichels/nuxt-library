// ─────────────────────────────────────────────────────────────────────────────
// Shared types for the docs site's component-doc pages (props tables, etc).
// ─────────────────────────────────────────────────────────────────────────────

export interface DocsPropRow {
  name: string
  type: string
  default?: string
  description: string
}
