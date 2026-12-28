// Opens one library item in real Chrome on an isolated page: no docs site, no
// Nuxt, no global styles. Used by `npm run measure` and for trying an item out.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vue from '@vitejs/plugin-vue'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const ROOT = join(import.meta.dirname, '..')
const LIBRARY = join(ROOT, 'library')

// Scoped styles get their id from the source, so the server and the browser agree.
const plugin = () => vue({ features: { componentIdGenerator: (_path, source, _isProduction, hash) => hash(source) } })

const main = (name, hydrate) => `
import { createApp, createSSRApp, h, reactive } from 'vue'
import Demo from '${join(LIBRARY, name, 'demo.vue')}'
const state = reactive({ shown: true, settings: window.__settings })
window.remco = {
  show: value => { state.shown = value },
  set: settings => { state.settings = settings },
}
if (${hydrate}) createSSRApp(Demo).mount('#app')
else createApp({ render: () => [
  h('div', { style: 'height:120vh' }),
  h('main', state.shown ? [h(Demo, { settings: state.settings })] : []),
  h('div', { style: 'height:120vh' }),
] }).mount('#app')
`

/**
 * The page has 120vh of empty space above and below the demo, so scroll to
 * reach it. In the page: `remco.show(false)` unmounts the demo and
 * `remco.set({ speed: 50 })` changes its settings. `errors` collects page
 * errors and console errors/warnings. Always `await close()`.
 * With `hydrate`, the page starts with only the server's HTML of the demo, as in Nuxt.
 */
export async function openItem(name, { settings, width = 1440, height = 900, reducedMotion = false, touch = false, hydrate = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'remco-page-'))
  writeFileSync(join(dir, 'index.html'), `<!doctype html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${name}</title><link rel="icon" href="data:,">
<style>html{color-scheme:dark}body{margin:0;background:#0e0e0e;color:#f1f2ee;font:18px/1.5 system-ui}</style></head>
<div id="app">${hydrate ? await renderOnServer(name) : ''}</div><script>window.__settings = ${JSON.stringify(settings ?? null)} ?? undefined</script>
<script type="module" src="/main.js"></script>`)
  writeFileSync(join(dir, 'main.js'), main(name, hydrate))

  const server = await createServer({
    configFile: false,
    root: dir,
    cacheDir: join(dir, '.vite'),
    logLevel: 'error',
    plugins: [plugin()],
    resolve: { alias: [{ find: /^(vue|gsap|cobe)(\/.*)?$/, replacement: `${join(ROOT, 'node_modules')}/$1$2` }] },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { allow: [ROOT, dir] } },
  })
  await server.listen()
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 2,
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: reducedMotion ? 'reduce' : 'no-preference',
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (['error', 'warning'].includes(message.type())) errors.push(message.text())
  })
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`)
  await page.waitForFunction(() => window.remco)
  await page.waitForTimeout(300)

  return {
    page,
    errors,
    async close() {
      await browser.close()
      await server.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

/** The HTML an item's demo produces on the server, where there is no window. */
export async function renderOnServer(name) {
  const server = await createServer({
    configFile: false, root: ROOT, logLevel: 'error', plugins: [plugin()], appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  try {
    const { default: demo } = await server.ssrLoadModule(join(LIBRARY, name, 'demo.vue'))
    const { createSSRApp } = await import('vue')
    const { renderToString } = await import('vue/server-renderer')
    return await renderToString(createSSRApp(demo))
  } finally {
    await server.close()
  }
}
