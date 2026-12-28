/** The shape of `library/<name>/meta.json`; `npm run check` validates it. */
export interface LibrarySetting {
  name: string
  /** advanced = documented, but without a control in the playground. */
  type: 'number' | 'boolean' | 'choice' | 'color' | 'text' | 'advanced'
  description: string
  default?: unknown
  /** Shown in the usage code, for a setting the component can't do without. */
  example?: unknown
  /** The name of a variable from `usage.script`, shown as `:data="data"`. */
  bind?: string
  min?: number
  max?: number
  step?: number
  options?: string[]
}

export interface LibraryVariant {
  /** Variants with the same group stand together under this heading. */
  group?: string
  name: string
  /** The heading inside the example, so not every card says the same. */
  title: string
  /** Only what differs from the defaults. */
  settings: LibraryValues
  /** Slot text for its code, when it differs from the one of the item. */
  slot?: string
}

export interface LibraryMeta {
  title: string
  /** Shows "New" behind it in the menu, until you remove this line. */
  new?: true
  /** The title and tabs stay in view while the example scrolls below them, for cards that pile up there. */
  holdHeading?: true
  category: string
  description: string
  howItWorks: string
  useWhen: string
  dependencies: Record<string, string>
  shared: string[]
  /** Example slot text for the usage snippet. */
  slot?: string
  /** For an item that needs more than its tag: the code in <script setup>, and what comes after the tag. */
  usage?: { script: string, after?: string }
  /** Other looks of the same component, shown as cards below the example. */
  variants?: LibraryVariant[]
  settings: LibrarySetting[]
  cssVariables: Array<{ name: string, default: string, description: string }>
}

export type LibraryValues = Record<string, unknown>
