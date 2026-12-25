import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import vue from '@vitejs/plugin-vue'
import { createServer } from 'vite'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

/** Opens the demo, always closes it, and fails on any page error or warning. */
async function withDemo(options, run) {
  const { page, errors, close } = await openItem('intro', options)
  try {
    await run(page)
    assert.deepEqual(errors, [])
  } finally {
    await close()
  }
}

const gone = page => page.waitForFunction(() => !document.querySelector('.remco-intro'))
const offset = page => page.evaluate(() => {
  const { e, f } = new DOMMatrix(getComputedStyle(document.querySelector('.remco-intro__panel')).transform)
  return { x: e, y: f }
})

test('the cover and its content are in the server HTML', async () => {
  const html = await renderOnServer('intro')
  assert.match(html, /remco-intro__panel/)
  assert.match(html, /Halden/)
})

test('once per session: the server HTML carries the script that prevents a flash', async () => {
  const server = await createServer({
    configFile: false, logLevel: 'error', plugins: [vue()], appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  try {
    const { default: Intro } = await server.ssrLoadModule(join(import.meta.dirname, '../../library/intro/Intro.vue'))
    assert.match(await renderToString(createSSRApp(Intro, { once: 'session' })), /<script[^>]*>try\{if\(sessionStorage/)
    assert.doesNotMatch(await renderToString(createSSRApp(Intro)), /<script/)
  } finally {
    await server.close()
  }
})

test('it holds, slides up, disappears and reports done', () => withDemo({ settings: { delay: 1, duration: 0.8 } }, async (page) => {
  await page.evaluate(() => document.querySelector('.replay').click())
  await page.waitForFunction(() => document.querySelector('.remco-intro__panel')?.getAnimations()[0]?.currentTime > 100)
  assert.equal((await offset(page)).y, 0)
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector('.remco-intro__panel')).transform).f < -20)
  await gone(page)
  await page.waitForSelector('.stage.is-open')
}))

test('changing the direction plays it again, that way', () => withDemo({}, async (page) => {
  await gone(page)
  await page.evaluate(() => window.remco.set({ direction: 'right', delay: 0, duration: 1 }))
  await page.waitForFunction(() => {
    const panel = document.querySelector('.remco-intro__panel')
    return panel && new DOMMatrix(getComputedStyle(panel).transform).e > 20
  })
  assert.equal((await offset(page)).y, 0)
  await gone(page)
}))

test('without JavaScript the cover still leaves and stops catching clicks', () => withDemo({ settings: { delay: 5 } }, async (page) => {
  // A plain copy of the markup: Vue knows nothing about it.
  await page.evaluate(() => {
    const copy = document.querySelector('.stage').cloneNode(true)
    copy.querySelector('.remco-intro__panel').style.animationDelay = '0.4s'
    window.remco.show(false)
    document.body.prepend(copy)
    scrollTo(0, 0)
  })
  const hit = () => page.evaluate(() => {
    const box = document.querySelector('.stage').getBoundingClientRect()
    return Boolean(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2).closest('.remco-intro'))
  })
  assert.equal(await hit(), true)
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.remco-intro__panel')).visibility === 'hidden')
  assert.equal(await hit(), false)
}))

test('once per session: a reload skips the cover, replay still works', () => withDemo({ settings: { once: 'session' } }, async (page) => {
  await page.waitForSelector('.remco-intro__panel')
  // Record whether the cover is ever displayed during the reload.
  await page.addInitScript(() => {
    window.wasShown = false
    requestAnimationFrame(function look() {
      const cover = document.querySelector('.remco-intro')
      if (cover && getComputedStyle(cover).display !== 'none') window.wasShown = true
      requestAnimationFrame(look)
    })
  })
  await page.reload()
  await page.waitForSelector('.stage.is-open')
  assert.equal(await page.evaluate(() => window.wasShown), false)
  await page.evaluate(() => document.querySelector('.replay').click())
  await page.waitForFunction(() => window.wasShown)
}))

test('reduced motion: no cover at all, also when the preference changes halfway', async () => {
  await withDemo({ reducedMotion: true, settings: { delay: 5 } }, async (page) => {
    assert.equal(await page.locator('.remco-intro').count(), 0)
    assert.equal(await page.locator('.stage.is-open').count(), 1)
  })
  await withDemo({ settings: { delay: 5 } }, async (page) => {
    assert.equal(await page.locator('.remco-intro').count(), 1)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await gone(page)
  })
})

test('unmounting halfway leaves nothing behind', () => withDemo({ settings: { delay: 5 } }, async (page) => {
  assert.equal(await page.evaluate(() => document.getAnimations().length > 0), true)
  await page.evaluate(() => window.remco.show(false))
  await page.waitForFunction(() => document.getAnimations().length === 0 && !document.querySelector('.remco-intro'))
}))
