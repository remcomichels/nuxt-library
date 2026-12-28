import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const SHAPES = ['line', 'area', 'bar', 'step', 'dots', 'winloss']
const DATA = [2, 5, -3, 4, 8]
const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

async function withLines(options, run) {
  const item = await openItem('sparkline', options)
  try {
    await item.page.evaluate(() => document.querySelector('main').scrollIntoView({ block: 'center' }))
    await item.page.waitForTimeout(100)
    await run(item.page, item)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const plain = settings => ({ data: DATA, names: NAMES, base: undefined, format: undefined, label: 'Test', ...settings })
const still = settings => ({ reducedMotion: true, settings: plain(settings) })
const set = async (page, settings) => {
  // `undefined` doesn't survive the trip to the page, so the demo's own values are cleared there.
  await page.evaluate(value => remco.set({ base: undefined, format: undefined, ...value }), plain(settings))
  await page.waitForTimeout(80)
}
const first = page => page.locator('.remco-sparkline').first()
const pointAt = async (page, part, line = first(page)) => {
  const box = await line.boundingBox()
  await page.mouse.move(box.x + box.width * part, box.y + box.height / 2)
  await page.waitForTimeout(500)
}
const near = (a, b, slack = 0.6, message = '') => assert.ok(Math.abs(a - b) <= slack, `${message} ${a} is not ${b}`)

test('the server HTML holds the line and its numbers as text, and fits inside a sentence', async () => {
  const html = await renderOnServer('sparkline')
  assert.match(html, /<path[^>]+d="M/)
  assert.match(html, /aria-label="[^"]*first [^"]*last [^"]*lowest [^"]*highest /)
  assert.doesNotMatch(html, /NaN|undefined|Infinity|is-waiting/)
  // Only elements that are allowed inside <p>.
  for (const [, inside] of html.matchAll(/<p(?:\s[^>]*)?>(.*?)<\/p>/gs)) assert.doesNotMatch(inside, /<(div|figure|table|p)[\s>]/)
})

test('screen readers hear the first, last, lowest and highest value', () => withLines(still(), async (page) => {
  const text = () => first(page).locator('.plot').getAttribute('aria-label')
  await set(page)
  assert.equal(await text(), 'Test: first 2 (Mon), last 8 (Fri), lowest −3 (Wed), highest 8 (Fri)')
  await set(page, { names: [], forecast: 2, words: { first: 'eerste', expected: 'verwacht' } })
  assert.equal(await text(), 'Test: eerste 2, last −3, lowest −3, highest 5, verwacht 8')
  await set(page, { data: [] })
  assert.equal(await text(), 'Test: no data')
}))

test('every shape draws, and odd data gives no errors', () => withLines(still(), async (page) => {
  const odd = [[], [4], [null], [null, null, 3], [0, 0, 0], [5, 5, 5], [-4, -2, -9], [3, null, 5, null, null, 6], [1e300, -1e300, 0], [1.7e308, -1.7e308], [1e-9, 2e-9], [Number.NaN, 'x', 4], Array.from({ length: 2000 }, (_, i) => Math.sin(i / 50))]
  for (const shape of SHAPES) {
    for (const data of odd) {
      for (const more of [{}, { base: 0, forecast: 2, marks: 'extremes', width: 0 }, { base: 3, marks: 'ends', fill: 'flat', interactive: true }]) {
        await page.evaluate(value => remco.set({ base: undefined, format: undefined, ...value }), plain({ shape, data, names: [], ...more }))
        await page.waitForTimeout(20)
        const html = await page.locator('main').innerHTML()
        assert.doesNotMatch(html, /NaN|undefined|Infinity/, `${shape} ${JSON.stringify(data).slice(0, 60)}`)
      }
    }
    await set(page, { shape })
    assert.ok(await first(page).locator('svg path').count() >= 1, shape)
  }
}))

test('bars and blocks stand on the base', () => withLines(still(), async (page) => {
  const tops = async () => (await first(page).locator('.mark').first().getAttribute('d')).split('M').slice(1).map((part) => {
    const ys = [...part.matchAll(/(?:,|V)(-?[\d.]+)/g)].map(match => Number(match[1]))
    return { top: Math.min(...ys), bottom: Math.max(...ys) }
  })
  await set(page, { shape: 'bar', height: 110, data: [10, -1, 5] })
  let bars = await tops()
  near(bars[0].bottom, 100); near(bars[0].top, 0); near(bars[1].top, 100); near(bars[1].bottom, 110); near(bars[2].top, 50)
  await set(page, { shape: 'winloss', height: 40, base: 4, data: [100, 5, 1, 4] })
  bars = await tops()
  near(bars[0].top, bars[1].top, 0.01, 'every win is as high')
  near(bars[0].bottom, 20); near(bars[2].top, 20); near(bars[2].bottom, 40)
  assert.ok(bars[3].bottom - bars[3].top <= 1.01, 'neither')
}))

test('width 0 fills its place, also after a change of size, and otherwise it is exact', () => withLines(still(), async (page) => {
  await set(page, { width: 90, height: 20 })
  let box = await first(page).boundingBox()
  assert.deepEqual([box.width, box.height], [90, 20])
  await set(page, { width: 0 })
  for (const wide of [260, 700]) {
    await page.evaluate((size) => { document.querySelector('.remco-sparkline').parentElement.style.cssText = `display:block;width:${size}px;padding:0` }, wide)
    await page.waitForTimeout(150)
    box = await first(page).boundingBox()
    near(box.width, wide)
    assert.match(await first(page).locator('svg').getAttribute('viewBox'), new RegExp(`^0 0 ${wide} `))
  }
}))

test('without interactive there is no tab stop and no tooltip', () => withLines(still(), async (page) => {
  await set(page)
  assert.equal(await page.locator('main [tabindex]').count(), 0)
  await pointAt(page, 0.5)
  assert.equal(await page.locator('.tip').count(), 0)
}))

test('mouse, keyboard and touch show the value', async () => {
  await withLines(still(), async (page) => {
    await set(page, { interactive: true })
    await pointAt(page, 0.98)
    assert.equal(await page.locator('.tip').innerText(), '8 Fri')
    // Data gets shorter while pointing.
    await set(page, { interactive: true, data: [1, 2] })
    await page.waitForTimeout(250)
    assert.equal(await page.locator('.tip').count(), 0)
    await page.mouse.move(2, 2)
    await set(page, { interactive: true })
    const plot = first(page).locator('.plot')
    await plot.focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    assert.equal(await first(page).locator('[aria-live]').innerText(), 'Tue 5')
    await page.keyboard.press('End')
    assert.equal(await page.locator('.tip').innerText(), '8 Fri')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(250)
    assert.equal(await page.locator('.tip').count(), 0)
  })
  await withLines({ ...still(), touch: true, width: 390 }, async (page) => {
    await set(page, { interactive: true })
    const box = await first(page).boundingBox()
    await page.touchscreen.tap(box.x + 2, box.y + 10)
    await page.waitForTimeout(250)
    assert.equal(await page.locator('.tip').innerText(), '2 Mon', 'stays after lifting')
    await page.touchscreen.tap(5, 5)
    await page.waitForTimeout(250)
    assert.equal(await page.locator('.tip').count(), 0)
  })
})

test('a missing value says so, and the tooltip stays on the screen', () => withLines({ ...still(), width: 320 }, async (page) => {
  await set(page, { interactive: true, data: [1, null, 3], names: ['a', 'b', 'c'] })
  await pointAt(page, 0.5)
  assert.equal(await page.locator('.tip').innerText(), '– b')
  assert.equal(await page.locator('.at').count(), 0)
  await set(page, { interactive: true, names: NAMES.map(name => `${name}, a rather long name`) })
  for (const line of await page.locator('.remco-sparkline').all()) {
    for (const part of [0.02, 0.98]) {
      await pointAt(page, part, line)
      const box = await page.locator('.tip').boundingBox()
      assert.ok(box.x >= 0 && box.x + box.width <= 320, `${box.x} to ${box.x + box.width}`)
    }
  }
  // At the top of the screen there is no room above it.
  await first(page).evaluate(line => scrollTo(0, line.getBoundingClientRect().top + scrollY - 4))
  await pointAt(page, 0.6)
  assert.ok((await page.locator('.tip').boundingBox()).y > 20)
}))

test('sync moves all with the same name, by their own length, and lets go', () => withLines(still(), async (page) => {
  await set(page, { interactive: true, sync: 'a' })
  const count = await page.locator('.remco-sparkline').count()
  await pointAt(page, 0.98)
  assert.equal(await page.locator('.tip').count(), count)
  await page.mouse.move(2, 2)
  await page.waitForTimeout(250)
  assert.equal(await page.locator('.tip').count(), 0)

  // Another app on the same page, with half as many points, and one with another name.
  const file = join(import.meta.dirname, '../../library/sparkline/Sparkline.vue')
  await page.evaluate(async (path) => {
    const source = await (await fetch(`/@fs${path}`)).text()
    const { createApp, h } = await import(source.match(/from "([^"]*vue[^"]*\.js[^"]*)"/)[1])
    const { default: Sparkline } = await import(`/@fs${path}`)
    window.apps = [['a', 'other'], ['b', 'stranger']].map(([sync, id]) => {
      const place = document.body.appendChild(Object.assign(document.createElement('div'), { id }))
      const app = createApp({ render: () => h(Sparkline, { data: [10, 20, 30], label: 'Other', sync }) })
      app.mount(place)
      return app
    })
  }, file)
  await pointAt(page, 0.5)
  assert.equal(await page.locator('#other .tip').innerText(), '20')
  assert.equal(await page.locator('#stranger .tip').count(), 0)
  // What is pointed at disappears: the others let go too.
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.tip').count(), 0)
}))

test('sync leaves no listeners behind', () => withLines(still(), async (page) => {
  const left = await page.evaluate(async () => {
    // Only its own: Vue and the page itself listen too.
    const { addEventListener: add, removeEventListener: remove } = Document.prototype
    const mine = name => Number(String(name).startsWith('remco-'))
    Document.prototype.addEventListener = function (name, ...rest) { window.added += mine(name); return add.call(this, name, ...rest) }
    Document.prototype.removeEventListener = function (name, ...rest) { window.removed += mine(name); return remove.call(this, name, ...rest) }
    const wait = () => new Promise(resolve => setTimeout(resolve, 60))
    remco.show(false); await wait()
    window.added = window.removed = 0
    remco.set({ sync: 'one', interactive: true }); remco.show(true); await wait()
    remco.set({ sync: 'two', interactive: true }); await wait()
    remco.show(false); await wait()
    return [window.added, window.removed]
  })
  assert.ok(left[0] > 0)
  assert.equal(left[0], left[1])
}))

test('marks, end dot and forecast', () => withLines(still(), async (page) => {
  const line = first(page)
  await set(page)
  assert.equal(await line.locator('.end').count(), 1)
  assert.equal(await line.locator('.point').count(), 0)
  await set(page, { endDot: false, marks: 'extremes' })
  assert.equal(await line.locator('.end').count(), 0)
  assert.equal(await line.locator('.point').count(), 2)
  await set(page, { marks: 'ends' })
  assert.equal(await line.locator('.point').count(), 1, 'the last one is the end dot')
  await set(page, { shape: 'bar', marks: 'extremes' })
  assert.equal((await line.locator('.marked').getAttribute('d')).split('M').length - 1, 2)
  await set(page, { forecast: 2 })
  assert.equal(await line.locator('.is-later').count(), 1)
}))

test('the pulse rests off screen and with reduced motion', async () => {
  await withLines(still(), async page => assert.equal(await page.locator('.pulse').count(), 0))
  await withLines({ settings: plain({ duration: 0 }) }, async (page) => {
    await page.waitForTimeout(200)
    assert.ok(await page.locator('.pulse').count() > 0)
    await page.evaluate(() => scrollTo(0, 0))
    await page.waitForTimeout(300)
    assert.equal(await page.locator('.pulse').count(), 0)
    await page.evaluate(() => document.querySelector('main').scrollIntoView())
    await set(page, { endDot: false })
    assert.equal(await page.locator('.pulse').count(), 0)
  })
})

test('it waits for the screen, draws itself, and new data glides', () => withLines({ settings: plain({ duration: 1 }) }, async (page) => {
  await page.evaluate(() => scrollTo(0, 0))
  await page.evaluate(() => remco.show(false))
  await page.evaluate(() => remco.show(true))
  await page.waitForTimeout(150)
  assert.equal(await page.locator('.is-waiting').count(), await page.locator('.remco-sparkline').count())
  await page.evaluate(() => document.querySelector('main').scrollIntoView())
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.is-waiting').count(), 0)
  assert.notEqual(await first(page).locator('svg').evaluate(svg => getComputedStyle(svg).clipPath), 'none')
  await page.waitForTimeout(1200)
  assert.equal(await first(page).locator('svg').evaluate(svg => getComputedStyle(svg).clipPath), 'none')
  const seen = await page.evaluate(async (settings) => {
    const shapes = new Set()
    remco.set(settings)
    for (let i = 0; i < 30; i++) {
      await new Promise(requestAnimationFrame)
      shapes.add(document.querySelector('svg .line').getAttribute('d'))
    }
    return shapes.size
  }, plain({ duration: 1, data: [8, 1, 6, 2, 3] }))
  assert.ok(seen > 5, `${seen} shapes`)
}))

test('loading shows a grey shape and no numbers', () => withLines(still(), async (page) => {
  await set(page, { loading: true, interactive: true })
  assert.equal(await first(page).locator('.plot').getAttribute('aria-busy'), 'true')
  assert.equal(await first(page).locator('.plot').getAttribute('aria-label'), 'Test')
  assert.equal(await first(page).locator('.is-loading').count(), 1)
  await pointAt(page, 0.5)
  assert.equal(await page.locator('.tip').count(), 0)
  await set(page)
  assert.equal(await page.locator('.is-loading, [aria-busy]').count(), 0)
}))
