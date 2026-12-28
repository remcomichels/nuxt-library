// ─────────────────────────────────────────────────────────────────────────────
// Shared types for the docs site's component-doc pages (props tables, etc).
// ─────────────────────────────────────────────────────────────────────────────

export interface DocsPropRow {
  /** To link to this row. */
  id?: string
  name: string
  type: string
  default?: string
  description: string
}
