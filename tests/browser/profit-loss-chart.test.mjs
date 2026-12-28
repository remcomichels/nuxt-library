import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const NAME = 'profit-loss-chart'
const HEIGHT = 320
const list = values => values.map((result, i) => ({ month: `M${i + 1}`, result }))
let item, page

before(async () => {
  item = await openItem(NAME, { width: 900, reducedMotion: true })
  page = item.page
  await page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
})
after(() => item?.close())

const chart = () => page.innerHTML('.remco-chart')
async function set(settings) {
  await page.mouse.move(0, 0)
  await page.evaluate(next => window.remco.set(next), settings)
  await page.waitForTimeout(60)
}
async function pointAt(part) {
  const box = await page.locator('.plot').boundingBox()
  await page.mouse.move(box.x + box.width * part, box.y + 100)
  return page.$$eval('.tip p, .tip strong, .tip .name', parts => parts.filter(part => !part.querySelector('strong')).map(part => part.textContent).join(' '))
}
/** Where the axis puts a value, worked out from the labels. */
const read = () => page.evaluate(() => {
  const half = name => {
    const rect = document.querySelector(`clipPath[id$="-${name}"] rect`)
    return { y: +rect.getAttribute('y'), height: +rect.getAttribute('height') }
  }
  return {
    base: +document.querySelector('.baseline').getAttribute('y1'),
    ticks: [...document.querySelectorAll('.remco-chart-axes text[text-anchor=end]')].map(text => ({ value: Number(text.textContent.replace('−', '-').replace(',', '')), y: +text.getAttribute('y') })).sort((a, b) => a.value - b.value),
    above: half('above'), below: half('below'),
    peaks: [...document.querySelectorAll('.peak')].map(peak => ({ text: peak.textContent.trim(), y: +peak.querySelector('circle').getAttribute('cy') })),
  }
})

test('the server HTML holds the drawn chart, its words and its numbers', async () => {
  const html = await renderOnServer(NAME)
  assert.match(html, /class="line" d="M/)
  assert.match(html, /<td[^>]*>−€5,600<\/td>/)
  assert.match(html, /▲.*\+€7,200.*Profit/s)
  assert.match(html, /▼.*−€5,600.*Loss/s)
  assert.doesNotMatch(html, /NaN|undefined|Infinity|-drawn/)
})
test('the colours meet exactly on the base, for every curve', async () => {
  for (const curve of ['smooth', 'straight', 'step']) {
    for (const base of [0, 37]) {
      await set({ data: list([-40, 80, 20, -10, 60]), base, curve })
      const { base: y, ticks, above, below } = await read()
      const [low, high] = [ticks[0], ticks.at(-1)]
      assert.ok(Math.abs(y - (low.y + (base - low.value) / (high.value - low.value) * (high.y - low.y))) < 0.01)
      assert.ok(ticks.some(tick => tick.value === base && tick.y === y), 'the base has its number')
      assert.deepEqual([above.y, above.height, below.y, below.y + below.height], [0, y, y, HEIGHT])
      const paths = await page.$$eval('.above .line, .below .line', lines => lines.map(line => line.getAttribute('d')))
      assert.equal(paths[0], paths[1])
    }
  }
})
test('the pixels above and below the base have different colours', async () => {
  await set({ data: list([-50, 50]), curve: 'straight', grid: false, peaks: false, area: false })
  const png = (await page.locator('.plot').screenshot()).toString('base64')
  const found = await page.evaluate(async (source) => {
    const image = new Image()
    image.src = `data:image/png;base64,${source}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, image.width, image.height)
    const rows = { blue: [], orange: [] }
    for (let i = 0; i < data.length; i += 4) {
      const [r, , b] = data.slice(i, i + 3)
      const y = Math.floor(i / 4 / image.width) / image.height * 320
      if (b - r > 90) rows.blue.push(y)
      if (r - b > 90) rows.orange.push(y)
    }
    return { blueUntil: rows.blue.reduce((a, b) => Math.max(a, b)), orangeFrom: rows.orange.reduce((a, b) => Math.min(a, b)) }
  }, png)
  const { base } = await read()
  assert.ok(Math.abs(found.blueUntil - base) < 2 && Math.abs(found.orangeFrom - base) < 2, JSON.stringify({ ...found, base }))
  assert.ok(found.blueUntil <= found.orangeFrom + 1)
})
test('the highest and lowest point carry their sign and word', async () => {
  await set({ data: list([-40, 80, 20]), above: 'Up', below: 'Down' })
  const { peaks, ticks } = await read()
  assert.deepEqual(peaks.map(peak => peak.text), ['▲+€80Up', '▼−€40Down'])
  const [low, high] = [ticks[0], ticks.at(-1)]
  assert.ok(Math.abs(peaks[0].y - (low.y + (80 - low.value) / (high.value - low.value) * (high.y - low.y))) < 0.01)
  await set({ data: list([10, 30, 20]) })
  assert.deepEqual((await read()).peaks.map(peak => peak.text), ['▲+€30Profit'])
  await set({ data: list([10, -30]), peaks: false })
  assert.equal((await read()).peaks.length, 0)
})
test('the tooltip has a sign, and with another base also the distance', async () => {
  await set({ data: list([-40, 80, null]) })
  assert.equal(await pointAt(0.1), 'M1 −€40 Loss')
  assert.equal(await pointAt(0.5), 'M2 +€80 Profit')
  assert.equal(await pointAt(0.98), 'M3 –')
  await set({ data: list([88, 112.1, 100]), base: 100 })
  assert.equal(await pointAt(0.1), 'M1 €88 −€12 Loss')
  assert.equal(await pointAt(0.5), 'M2 €112.1 +€12.1 Profit')
  assert.equal(await pointAt(0.98), 'M3 €100 €0')
})
test('what lies on the base is neither profit nor loss', async () => {
  await set({ data: list([0, 0, 0]) })
  assert.equal(await page.locator('.flat').count(), 1)
  assert.equal((await read()).peaks.length, 0)
  await set({ data: list([-5, 0, 5]) })
  assert.equal(await page.locator('.flat').count(), 0)
})
test('odd data draws no nonsense', async () => {
  for (const values of [[], [5], [-5], [null], [null, null], [0], [3, null, -4, 6, null, 2], [-4e12, 9e12], Array.from({ length: 260 }, (_, i) => Math.sin(i / 9) * 100)]) {
    for (const curve of ['smooth', 'step']) {
      await set({ data: list(values), curve })
      assert.doesNotMatch(await chart(), /NaN|undefined|Infinity/, JSON.stringify(values).slice(0, 60))
    }
  }
})
test('no label is cut off or overlaps on a small screen', async () => {
  await page.setViewportSize({ width: 320, height: 800 })
  try {
    for (const data of [
      list([1234567, -2345678, 3456789]),
      ['A very long name for a month', 'Another very long name', 'And one more of those names'].map((month, i) => ({ month, result: [-900, 20, 700][i] })),
      list(Array.from({ length: 30 }, (_, i) => 30 - i * 2)),
    ]) {
      await set({ data, above: 'More than we expected', below: 'Less than expected' })
      const boxes = await page.$$eval('.plot text', texts => texts.map((text) => {
        const { left, right, top, bottom } = text.getBoundingClientRect()
        return { left, right, top, bottom, text: text.textContent.trim() }
      }))
      const plot = await page.locator('.plot').boundingBox()
      for (const [i, a] of boxes.entries()) {
        assert.ok(a.left >= plot.x - 1 && a.right <= plot.x + plot.width + 1, `${a.text} is cut off`)
        for (const b of boxes.slice(i + 1)) assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top + 2 || b.bottom <= a.top + 2, `${a.text} × ${b.text}`)
      }
    }
  } finally {
    await page.setViewportSize({ width: 900, height: 900 })
  }
})
test('shorter data while active, and unmounting, give no errors', async () => {
  await set({ data: list([1, -2, 3, -4]) })
  await pointAt(0.98)
  await page.evaluate(next => window.remco.set({ data: next }), list([4]))
  await page.waitForTimeout(100)
  assert.doesNotMatch(await chart(), /NaN|undefined/)
  await page.evaluate(() => window.remco.show(false))
  await page.waitForTimeout(100)
  assert.deepEqual(item.errors, [])
})
test('the line draws first, the fill rises behind it, new data glides', async () => {
  const moving = await openItem(NAME, { width: 900, settings: { duration: 1.5 } })
  try {
    const { page } = moving
    const look = () => page.evaluate(() => ({
      drawn: Number(document.querySelector('clipPath[id$="-drawn"] rect')?.getAttribute('width') ?? -1),
      line: document.querySelector('.above .line').getAttribute('d'),
      fill: document.querySelector('.above .fill').getAttribute('d'),
      hidden: document.querySelectorAll('.peak.is-hidden').length,
    }))
    const waiting = await look()
    assert.equal(waiting.drawn, 0)
    assert.equal(waiting.hidden, 2)
    await page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await page.waitForFunction(() => Number(document.querySelector('clipPath[id$="-drawn"] rect')?.getAttribute('width')) > 300)
    const halfway = await look()
    assert.equal(halfway.line, waiting.line)
    assert.ok(!halfway.fill.startsWith(halfway.line))
    await page.waitForFunction(() => !document.querySelector('clipPath[id$="-drawn"]'))
    const done = await look()
    assert.ok(done.fill.startsWith(done.line))
    assert.equal(done.hidden, 0)
    await page.click('button:last-child')
    await page.waitForTimeout(150)
    const gliding = await look()
    assert.notEqual(gliding.line, done.line)
    assert.equal(gliding.hidden, 2)
    await page.waitForFunction(() => !document.querySelector('.peak.is-hidden'))
    assert.notEqual((await look()).line, gliding.line)
    await page.evaluate(() => window.remco.show(false))
    await page.waitForTimeout(100)
    assert.deepEqual(moving.errors, [])
  } finally {
    await moving.close()
  }
})
