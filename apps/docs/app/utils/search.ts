import type { LibraryMeta } from '../types/library'

export interface SearchEntry {
  /** The kind of thing it is, shown as a heading. */
  group: string
  /** Where it is, from the page down: ['Gauge', 'Half circle']. */
  path: string[]
  to: string
  /** Shown on the right. */
  note?: string
  /** Other words that lead here. */
  about?: string
}

export interface SearchGroup {
  title: string
  entries: SearchEntry[]
}

/** The id of a variant or setting on its page. */
export const anchor = (kind: 'variant' | 'setting', name: string) => `${kind}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

/** Everything there is to find. */
export function searchEntries(guides: Array<{ label: string, to: string }>, items: Array<{ name: string, meta: LibraryMeta }>): SearchEntry[] {
  const page = (name: string) => `/docs/components/${name}`
  return [
    ...guides.map(({ label, to }) => ({ group: 'Getting Started', path: [label], to })),
    ...items.map(({ name, meta }) => ({
      group: 'Components', path: [meta.title], to: page(name), note: meta.category, about: `${meta.category} ${name} ${meta.description} ${meta.useWhen}`,
    })),
    ...items.flatMap(({ name, meta }) => (meta.variants ?? []).map(variant => ({
      group: 'Variants', path: [meta.title, variant.name], to: `${page(name)}#${anchor('variant', variant.name)}`, about: variant.title,
    }))),
    ...items.flatMap(({ name, meta }) => meta.settings.map(setting => ({
      group: 'Settings', path: [meta.title, setting.name], to: `${page(name)}#${anchor('setting', setting.name)}`,
    }))),
  ]
}

/** How well a word fits: at the start of the name is best, somewhere in the description is worst. 0 is no match. */
function score(word: string, entry: SearchEntry): number {
  const names = entry.path.map(name => name.toLowerCase())
  if (names.some(name => name === word)) return 5
  if (names.some(name => name.startsWith(word))) return 4
  if (names.some(name => name.split(/[\s/-]+/).some(part => part.startsWith(word)))) return 3
  if (names.some(name => name.includes(word))) return 2
  return entry.about?.toLowerCase().split(/[^\p{L}\p{N}]+/u).some(part => part.startsWith(word)) ? 1 : 0
}

/** Entries that fit every word, best first, by group. `most` limits the groups that can get very long. */
export function search(entries: SearchEntry[], query: string, most = 8): SearchGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = entries.flatMap((entry) => {
    const scores = words.map(word => score(word, entry))
    return words.length > 0 && scores.every(Boolean) ? [{ entry, total: scores.reduce((sum, value) => sum + value, 0) }] : []
  }).sort((a, b) => b.total - a.total)
  const titles = [...new Set(entries.map(entry => entry.group))]
  return titles.map(title => ({
    title,
    entries: found.filter(({ entry }) => entry.group === title).map(({ entry }) => entry).slice(0, title === 'Components' ? undefined : most),
  })).filter(group => group.entries.length > 0)
}
