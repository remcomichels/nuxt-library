#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { filesToCopy, listItems, SHARED } from '../scripts/items.mjs'

const USAGE = `remco list                   show everything in the library
remco add <name…>            copy one or more items into this website
remco add <name…> --force    replace the copy that is already there`

function npmInstall(cwd, packages) {
  const { status } = spawnSync('npm', ['install', ...packages], { cwd, stdio: 'inherit' })
  if (status !== 0) throw new Error(`npm install failed. Run it yourself: npm install ${packages.join(' ')}`)
}

function list(root, log) {
  const items = listItems(root)
  const width = Math.max(0, ...items.map(item => item.name.length))
  for (const { name, meta } of items) log(`${name.padEnd(width)}  ${meta.description}`)
  return 0
}

function add(name, force, { cwd, root, install, log }) {
  const items = listItems(root)
  const item = items.find(candidate => candidate.name === name)
  if (!item) {
    log(`"${name}" is not in the library. Available: ${items.map(({ name }) => name).join(', ')}`)
    return 1
  }
  const manifest = join(cwd, 'package.json')
  if (!existsSync(manifest)) {
    log('No package.json here. Go to the root of your website first.')
    return 1
  }

  const files = filesToCopy(root, name).map(file => ({ ...file, target: join(cwd, file.to) }))
  const isShared = file => file.to.includes(`/${SHARED}/`)
  const edited = files.filter(({ from, target }) => existsSync(target) && !readFileSync(from).equals(readFileSync(target)))
  const editedOwn = edited.filter(file => !isShared(file))
  if (editedOwn.length > 0 && !force) {
    log(`${name} is already here and differs from the library:`)
    for (const { to } of editedOwn) log(`  ${to}`)
    log(`Nothing changed. To replace it: remco add ${name} --force`)
    return 1
  }

  for (const file of files) {
    if (edited.includes(file) && !force) {
      log(`kept your version of ${file.to}`)
      continue
    }
    mkdirSync(dirname(file.target), { recursive: true })
    copyFileSync(file.from, file.target)
  }
  log(`✓ added app/components/remco/${name}`)

  const { dependencies = {}, devDependencies = {} } = JSON.parse(readFileSync(manifest, 'utf8'))
  const missing = Object.entries(item.meta.dependencies ?? {})
    .filter(([pkg]) => !dependencies[pkg] && !devDependencies[pkg])
    .map(([pkg, range]) => `${pkg}@${range}`)
  if (missing.length > 0) install(cwd, missing)
  return 0
}

export function run(argv, { cwd, root, install = npmInstall, log = console.log }) {
  const force = argv.includes('--force')
  const [command, ...names] = argv.filter(arg => !arg.startsWith('--'))
  if (command === 'list') return list(root, log)
  if (command === 'add' && names.length > 0) {
    const results = names.map(name => add(name, force, { cwd, root, install, log }))
    return Math.max(...results)
  }
  log(USAGE)
  return 1
}

// realpath: `npm link` runs this through a symlink.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = run(process.argv.slice(2), {
      cwd: process.cwd(),
      root: join(import.meta.dirname, '../library'),
    })
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
