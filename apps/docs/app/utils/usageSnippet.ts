import type { LibraryMeta, LibraryValues } from '../types/library'

const pascalCase = (name: string) => name.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('')
const kebabCase = (name: string) => name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)
const escapeText = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;')

const indent = (code: string) => code.replaceAll(/^(?=.)/gm, '  ')

/** The code to paste: the tag, with a script around it when the item needs one. */
export function usageSnippet(name: string, meta: Pick<LibraryMeta, 'settings' | 'slot' | 'usage'>, values: LibraryValues): string {
  const tag = tagSnippet(name, meta, values)
  if (!meta.usage) return tag
  const { script, after } = meta.usage
  const template = after ? `${tag}\n${after}` : tag
  return `<script setup lang="ts">\n${script}\n</script>\n\n<template>\n${indent(template)}\n</template>`
}

/** Letters on one line that fit in a code block of the full width. */
const MOST = 76

/** Only the tag, with the settings that differ from their default, or that the item can't do without. */
export function tagSnippet(name: string, meta: Pick<LibraryMeta, 'settings' | 'slot'>, values: LibraryValues, most = MOST): string {
  const attributes: string[] = []
  for (const setting of meta.settings) {
    if (setting.bind) {
      attributes.push(`:${kebabCase(setting.name)}="${setting.bind}"`)
      continue
    }
    let value = values[setting.name]
    if (value === undefined || value === null || value === '' || value === setting.default) value = setting.example
    if (value === undefined || (setting.type === 'advanced' && value !== setting.example)) continue
    const attribute = kebabCase(setting.name)
    if (value === true) attributes.push(attribute)
    else if (typeof value === 'string') attributes.push(`${attribute}="${escapeText(value)}"`)
    else attributes.push(`:${attribute}="${value}"`)
  }

  const tag = `Remco${pascalCase(name)}`
  const line = `<${[tag, ...attributes].join(' ')}`
  const multiline = attributes.length > 3 || line.length > most
  const open = multiline ? `<${tag}\n  ${attributes.join('\n  ')}\n` : line
  if (!meta.slot) return multiline ? `${open}/>` : `${open} />`
  const short = `${open}>${meta.slot}</${tag}>`
  if (!multiline && !meta.slot.includes('\n') && short.length <= most) return short
  return `${open}>\n  ${meta.slot.replaceAll('\n', '\n  ')}\n</${tag}>`
}
