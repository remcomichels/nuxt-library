import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

/** Files that belong to the library itself and never end up in a website. */
const LIBRARY_ONLY = ['meta.json', 'demo.vue']
export const SHARED = '_shared'

/** Every item in the library: `{ name, dir, meta }`. */
export function listItems(root) {
  return readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(join(root, entry.name, 'meta.json')))
    .map(({ name }) => {
      const dir = join(root, name)
      return { name, dir, meta: JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')) }
    })
}

/** `useRaf` → `_shared/useRaf.ts`, `ChartFrame` → `_shared/ChartFrame.vue`. */
export function sharedFile(root, helper) {
  const component = join(SHARED, `${helper}.vue`)
  return existsSync(join(root, component)) ? component : join(SHARED, `${helper}.ts`)
}

/** The files `remco add` copies; `to` is relative to the website. */
export function filesToCopy(root, name) {
  const { dir, meta } = listItems(root).find(item => item.name === name)
  const own = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && !entry.name.startsWith('.') && !LIBRARY_ONLY.includes(entry.name))
    .map(entry => relative(root, join(entry.parentPath, entry.name)))
  const shared = (meta.shared ?? []).map(helper => sharedFile(root, helper))
  return [...own, ...shared].map(path => ({ from: join(root, path), to: join('app/components/remco', path) }))
}

/** `tilt-card` → `TiltCard`, the name of its component file. */
export function pascalCase(name) {
  return name.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('')
}
