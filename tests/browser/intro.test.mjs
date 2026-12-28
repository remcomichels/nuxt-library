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

/** Freezes the whole intro at this many seconds. */
const freeze = (page, seconds) => page.evaluate(async (ms) => {
  for (const animation of document.getAnimations()) { animation.pause(); animation.currentTime = ms }
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
}, seconds * 1000)

/** The colours of the stage, as 'r,g,b' with how often each occurs. */
async function colours(page) {
  const image = (await page.locator('.stage').screenshot()).toString('base64')
  return new Map(await page.evaluate(async (data) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const context = new OffscreenCanvas(picture.width, picture.height).getContext('2d')
    context.drawImage(picture, 0, 0)
    const { data: pixels } = context.getImageData(20, 20, picture.width - 40, picture.height - 40)
    const counts = new Map()
    for (let i = 0; i < pixels.length; i += 4) {
      const key = `${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return [...counts]
  }, image))
}
const COVER = '233,228,216'

for (const variant of ['curve', 'columns', 'curtain', 'zoom', 'iris', 'blocks']) {
  test(`${variant}: covers everything at first, and leaves nothing behind`, () => withDemo({ settings: { variant, delay: 5, duration: 0.5 } }, async (page) => {
    await page.waitForSelector('.remco-intro__panel')
    await freeze(page, 1)
    const found = await colours(page)
    const total = [...found.values()].reduce((sum, count) => sum + count, 0)
    assert.ok(found.get(COVER) / total > 0.75, `${found.get(COVER)} of ${total}`)
    await page.evaluate(() => { for (const animation of document.getAnimations()) { animation.currentTime = 4900; animation.play() } })
    await gone(page)
    await page.waitForSelector('.stage.is-open')
    assert.equal((await colours(page)).get(COVER) ?? 0, 0)
  }))
}

test('zoom shows the page through the logo, not a flat colour', () => withDemo({ settings: { variant: 'zoom', delay: 5 } }, async (page) => {
  await page.waitForSelector('.remco-intro__panel')
  await freeze(page, 1)
  const inside = [...await colours(page)].filter(([colour, count]) => colour !== COVER && count > 20)
  assert.ok(inside.length > 20, `${inside.length} colours`)
}))

test('columns: one strip each, also after a change', () => withDemo({ settings: { variant: 'columns', delay: 5 } }, async (page) => {
  assert.equal(await page.locator('.remco-intro__strip').count(), 5)
  await page.evaluate(() => window.remco.set({ variant: 'columns', delay: 5, columns: 8 }))
  await page.waitForFunction(() => document.querySelectorAll('.remco-intro__strip').length === 8)
}))

test('count runs from 0 to 100 before the cover leaves', () => withDemo({ settings: { count: true, delay: 5 } }, async (page) => {
  await page.waitForSelector('.remco-intro__count')
  const number = async (seconds) => {
    await freeze(page, seconds)
    return page.evaluate(() => Number(getComputedStyle(document.querySelector('.remco-intro__count')).getPropertyValue('--remco-intro-number')))
  }
  assert.equal(await number(0), 0)
  const halfway = await number(2)
  assert.ok(halfway > 0 && halfway < 100, `${halfway}`)
  assert.equal(await number(4.9), 100)
}))

test('words take turns, and the logo comes last and stays', () => withDemo({ settings: { words: 'Houses, Light,, ', delay: 3 } }, async (page) => {
  await page.waitForSelector('.remco-intro__word')
  const seen = async (seconds) => {
    await freeze(page, seconds)
    return page.evaluate(() => [...document.querySelectorAll('.remco-intro__word')].filter(word => getComputedStyle(word).opacity === '1').map(word => word.textContent.trim()))
  }
  assert.deepEqual(await seen(0.5), ['Houses'])
  assert.deepEqual(await seen(1.5), ['Light'])
  assert.deepEqual(await seen(2.5), ['Halden'])
  assert.deepEqual(await seen(3.3), ['Halden'])
}))

test('iris: halfway, the page shows in the middle and the cover is still in the corners', () => withDemo({ settings: { variant: 'iris', delay: 5, duration: 1 } }, async (page) => {
  await page.waitForSelector('.remco-intro__panel')
  await freeze(page, 5.5)
  const found = await colours(page)
  const total = [...found.values()].reduce((sum, count) => sum + count, 0)
  const part = (found.get(COVER) ?? 0) / total
  assert.ok(part > 0.2 && part < 0.8, `${part} is covered`)
  const seen = await page.evaluate(() => {
    const hole = parseFloat(getComputedStyle(document.querySelector('.remco-intro__panel')).getPropertyValue('--remco-intro-hole'))
    return hole > 40 && hole < 60
  })
  assert.ok(seen, 'it opens gradually')
}))

test('blocks: they leave one by one, in the same order on the server and in the browser', () => withDemo({ settings: { variant: 'blocks', columns: 8, delay: 5, duration: 1 } }, async (page) => {
  assert.equal(await page.locator('.remco-intro__strip').count(), 40)
  const left = async (seconds) => {
    await freeze(page, seconds)
    return page.evaluate(() => [...document.querySelectorAll('.remco-intro__strip')].map(block => getComputedStyle(block).visibility === 'visible'))
  }
  assert.equal((await left(5)).filter(Boolean).length, 40)
  const halfway = await left(5.5)
  assert.ok(halfway.filter(Boolean).length > 10 && halfway.filter(Boolean).length < 30)
  assert.ok(halfway.slice(0, 20).includes(true) && halfway.slice(20).includes(true) && halfway.slice(0, 20).includes(false), 'spread over the screen')
  assert.equal((await left(5.999)).filter(Boolean).length <= 2, true)
  // Playing it again gives the same order, so nothing depends on chance.
  await page.evaluate(() => window.remco.show(false))
  await page.evaluate(() => window.remco.show(true))
  await page.waitForSelector('.remco-intro__strip')
  assert.deepEqual(await left(5.5), halfway)
}))
