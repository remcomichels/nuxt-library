// npm run check [name] — is every library item complete and self-contained?
import { existsSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { compileScript, parse } from 'vue/compiler-sfc'
import { filesToCopy, listItems, pascalCase, SHARED, sharedFile } from './items.mjs'

const TEXTS = ['title', 'category', 'description', 'howItWorks', 'useWhen']
const TYPES = ['number', 'boolean', 'choice', 'color', 'text', 'advanced']
const UI_LIBRARIES = /^(reka-ui|radix-vue|shadcn-vue|@headlessui\/|@nuxt\/ui|vuetify)/

const withoutComments = code => code.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(^|\s)\/\/.*$/gm, '$1')
// Not the text 'from' between quotes.
const importsOf = code => [...code.matchAll(/(?<!['"`])(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g)].map(match => match[1])
const packageOf = specifier => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')

/** Can the playground show this value for this setting? */
function fits(setting, value) {
  if (setting.type === 'number') return typeof value === 'number' && value >= setting.min && value <= setting.max
  if (setting.type === 'choice') return setting.options.includes(value)
  if (setting.type === 'boolean') return typeof value === 'boolean'
  return setting.type !== 'advanced' && typeof value === 'string'
}

/** Everything wrong with one item, as readable sentences. Empty when it is fine. */
export function validateItem(root, name) {
  const { dir, meta } = listItems(root).find(item => item.name === name)
  const problems = []
  const settings = meta.settings ?? []
  const dependencies = Object.keys(meta.dependencies ?? {})
  const shared = meta.shared ?? []
  const documented = (meta.cssVariables ?? []).map(variable => variable.name)

  for (const key of TEXTS) if (!meta[key]?.trim()) problems.push(`"${key}" is empty`)
  for (const pkg of dependencies) if (UI_LIBRARIES.test(pkg)) problems.push(`${pkg}: items don't use a UI library`)
  for (const helper of shared) {
    if (!existsSync(join(root, sharedFile(root, helper)))) problems.push(`shared helper ${helper} does not exist`)
  }
  if (!existsSync(join(dir, 'demo.vue'))) problems.push('demo.vue is missing')
  else if (meta.variants?.length && !readFileSync(join(dir, 'demo.vue'), 'utf8').includes('title?: string')) problems.push('demo.vue does not show the title of a variant')

  for (const setting of settings) {
    if (!setting.description?.trim()) problems.push(`the description of setting ${setting.name} is empty`)
    if (!TYPES.includes(setting.type)) problems.push(`setting ${setting.name} has unknown type "${setting.type}"`)
    if (setting.type === 'choice' && !setting.options?.length) problems.push(`setting ${setting.name} needs options`)
    if (setting.type === 'number') {
      for (const key of ['min', 'max']) if (typeof setting[key] !== 'number') problems.push(`setting ${setting.name} needs a ${key}`)
    }
  }

  const titles = new Set()
  for (const variant of meta.variants ?? []) {
    if (!variant.name?.trim()) problems.push('there is a variant without a name')
    if (!variant.title?.trim() || titles.has(variant.title)) problems.push(`variant ${variant.name} needs a title of its own`)
    titles.add(variant.title)
    for (const [key, value] of Object.entries(variant.settings ?? {})) {
      const setting = settings.find(({ name: known }) => known === key)
      if (!setting) problems.push(`variant ${variant.name} uses ${key}, which is not a setting`)
      else if (!fits(setting, value)) problems.push(`variant ${variant.name}: ${value} is not possible for ${key}`)
      else if (value === setting.default) problems.push(`variant ${variant.name}: ${key} is already ${value} by default`)
    }
  }

  const component = `${pascalCase(name)}.vue`
  if (!existsSync(join(dir, component))) {
    problems.push(`the component must be called ${component}`)
  } else {
    const { descriptor } = parse(readFileSync(join(dir, component), 'utf8'))
    const { bindings = {}, content = '' } = descriptor.scriptSetup ? compileScript(descriptor, { id: name }) : {}
    const props = Object.keys(bindings).filter(key => bindings[key] === 'props')
    const names = settings.map(setting => setting.name)
    for (const prop of props) if (!names.includes(prop)) problems.push(`prop ${prop} is not described in settings`)
    for (const { name: setting, example, bind } of settings) {
      const required = new RegExp(`\\b${setting}: \\{[^}]*required: true`).test(content)
      if (required && example === undefined && !bind) problems.push(`${setting} is required, so it needs an "example" or a "bind"`)
    }
    for (const setting of names) if (!props.includes(setting)) problems.push(`setting ${setting} is not a prop of the component`)
  }

  for (const { from } of filesToCopy(root, name)) {
    if (!existsSync(from)) continue
    const file = relative(root, from)
    const source = readFileSync(from, 'utf8')
    const code = withoutComments(source)
    // Only the script: in a template, `from="…"` is an ordinary attribute.
    const { script, scriptSetup } = file.endsWith('.vue') ? parse(source).descriptor : { script: { content: source } }
    const scripts = withoutComments(`${script?.content ?? ''}\n${scriptSetup?.content ?? ''}`)
    for (const specifier of importsOf(scripts)) {
      const helper = specifier.match(file.startsWith(SHARED) ? /^\.\/(\w+)(?:\.vue)?$/ : /^\.\.\/_shared\/(\w+)(?:\.vue)?$/)?.[1]
      if (helper) {
        if (!shared.includes(helper)) problems.push(`${file} uses ${helper}, which is not listed in "shared"`)
      } else if (!specifier.startsWith('./') && specifier !== 'vue' && !dependencies.includes(packageOf(specifier))) {
        problems.push(`${file} imports ${specifier}, which is not a declared dependency`)
      }
    }
    for (const [, variable, comma] of code.matchAll(/var\(\s*(--remco-[\w-]+)\s*(,)?/g)) {
      if (!comma) problems.push(`${file}: ${variable} has no fallback value`)
      if (!documented.includes(variable)) problems.push(`${file}: ${variable} is not described in cssVariables`)
    }
  }
  return [...new Set(problems)]
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '../library')
  const only = process.argv[2]
  const items = listItems(root).filter(({ name }) => !only || name === only)
  for (const { name } of items) {
    const problems = validateItem(root, name)
    if (problems.length > 0) process.exitCode = 1
    console.log(problems.length > 0 ? `✗ ${name}\n${problems.map(problem => `    ${problem}`).join('\n')}` : `✓ ${name}`)
  }
  if (only && items.length === 0) process.exitCode = 1
  console.log(`${items.length} item(s) checked`)
}
