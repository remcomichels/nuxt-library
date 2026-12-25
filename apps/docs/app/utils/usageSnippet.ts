import type { LibraryMeta, LibraryValues } from '../types/library'

const pascalCase = (name: string) => name.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('')
const kebabCase = (name: string) => name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)
const escapeText = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;')

/** The template code for an item: settings that differ from their default, or that it can't do without. */
export function usageSnippet(name: string, meta: Pick<LibraryMeta, 'settings' | 'slot'>, values: LibraryValues): string {
  const attributes: string[] = []
  for (const setting of meta.settings) {
    let value = values[setting.name]
    if (value === undefined || value === null || value === '' || value === setting.default) value = setting.example
    if (setting.type === 'advanced' || value === undefined) continue
    const attribute = kebabCase(setting.name)
    if (value === true) attributes.push(attribute)
    else if (typeof value === 'string') attributes.push(`${attribute}="${escapeText(value)}"`)
    else attributes.push(`:${attribute}="${value}"`)
  }

  const tag = `Remco${pascalCase(name)}`
  const multiline = attributes.length > 3
  const open = multiline ? `<${tag}\n  ${attributes.join('\n  ')}\n` : `<${[tag, ...attributes].join(' ')}`
  if (!meta.slot) return multiline ? `${open}/>` : `${open} />`
  if (!multiline && !meta.slot.includes('\n')) return `${open}>${meta.slot}</${tag}>`
  return `${open}>\n  ${meta.slot.replaceAll('\n', '\n  ')}\n</${tag}>`
}
