export interface ComponentNavGroup {
  title: string
  links: Array<{ label: string, to: string, isNew?: true }>
  /** Ideas that aren't built yet, shown as "Soon". */
  planned: string[]
}

const slug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Groups the library by category. A planned idea disappears once an item with its name or title exists. */
export function componentNav(
  items: Array<{ name: string, title: string, category: string, isNew?: boolean }>,
  planned: Array<{ category: string, labels: string[] }>,
): ComponentNavGroup[] {
  const names = new Set(items.flatMap(item => [item.name, slug(item.title)]))
  const categories = [...new Set([...items.map(item => item.category), ...planned.map(group => group.category)])]
  return categories.map(title => ({
    title,
    links: items
      .filter(item => item.category === title)
      .map(item => ({ label: item.title, to: `/docs/components/${item.name}`, ...(item.isNew && { isNew: true as const }) })),
    planned: planned
      .filter(group => group.category === title)
      .flatMap(group => group.labels)
      .filter(label => !names.has(slug(label))),
  })).filter(group => group.links.length > 0 || group.planned.length > 0)
}
