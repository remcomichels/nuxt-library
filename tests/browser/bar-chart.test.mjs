import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const A = [{ key: 'a', label: 'A' }]
const AB = [...A, { key: 'b', label: 'B' }]
const DATA = [{ month: 'One', a: 100, b: 50 }, { month: 'Two', a: 50, b: -100 }, { month: 'Three', a: null, b: 25 }, { month: 'Four', a: 0, b: 75 }]
const NAMES = ['Lantern makers of the old harbour', 'Night bakery', 'Rooftop observatory and garden', 'Tidal swimming school']
const LONG = NAMES.map((month, i) => ({ month, a: [1234567890, 9, -400000000, 0][i] }))

async function withChart(options, run) {
  const item = await openItem('bar-chart', options)
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const still = settings => ({ reducedMotion: true, settings: { data: DATA, series: AB, stack: false, format: undefined, ...settings } })
const set = async (page, settings) => {
  await page.evaluate(value => remco.set({ format: undefined, stack: false, ...value }), settings)
  await page.waitForTimeout(80)
}
/** The box of every bar in pixels of the chart; null when nothing is drawn. */
const boxes = page => page.$$eval('.bar', bars => bars.map((bar) => {
  if (!bar.getAttribute('d')) return null
  const { x, y, width, height } = bar.getBBox()
  return { x, y, width, height, right: x + width, bottom: y + height }
}))
const zero = page => page.$eval('.zero', line => ({ x: line.x1.baseVal.value, y: line.y1.baseVal.value }))
const near = (a, b, message, slack = 0.1) => assert.ok(Math.abs(a - b) <= slack, `${message ?? ''} ${a} is not ${b}`)

test('the server HTML holds every bar, its name and its number', async () => {
  const html = await renderOnServer('bar-chart')
  assert.ok(html.match(/<path[^>]+d="M/g).length >= 20)
  assert.match(html, />Oct<\/text>/)
  assert.match(html, /<td[^>]*>−78<\/td>/)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})

test('bars stand on zero and are as long as their numbers', () => withChart(still(), async (page) => {
  const { y } = await zero(page)
  const [a1, b1, a2, b2, a3, b3, a4] = await boxes(page)
  for (const bar of [a1, b1, a2, b3]) near(bar.bottom, y, 'base')
  near(b2.y, y, 'a negative bar hangs from zero')
  near(a1.height, 2 * b1.height, 'half the number')
  near(a1.height, b2.height, 'the same size below zero')
  assert.equal(a3, null)
  assert.equal(a4, null)
  near(a1.width, 24, 'never thicker than 24')
  near(b1.x - a1.right, 2, 'space between neighbours')

  await set(page, { data: DATA, series: AB, direction: 'horizontal' })
  const { x } = await zero(page)
  const [ha, hb, , left] = await boxes(page)
  near(ha.x, x, 'base')
  near(left.right, x, 'a negative bar goes left')
  near(ha.width, 2 * hb.width, 'half the number')
  assert.ok(hb.y > ha.bottom)
}))

test('a stack adds up, with space between its parts', () => withChart(still({ stack: true, data: [{ month: 'One', a: 60, b: 40 }, { month: 'Two', a: 100, b: 0 }, { month: 'Three', a: 50, b: -50 }] }), async (page) => {
  const { y } = await zero(page)
  const [a1, b1, a2, , a3, b3] = await boxes(page)
  near(b1.y, a2.y, '60 + 40 reaches as far as 100')
  near(a1.y - b1.bottom, 2, 'space')
  near(b1.x, a1.x, 'the same column')
  assert.ok(a3.bottom < y && b3.y > y, 'both sides of zero')
  const [inside, outside] = await page.$$eval('.bar', bars => bars.map(bar => bar.getAttribute('d').includes('Q')))
  assert.deepEqual([inside, outside], [false, true], 'only the outer end is round')
}))

test('during a glide, a zero grows from its own side and the scale stays in the plot', () => withChart({ settings: { duration: 0 } }, async (page) => {
  const wrong = await page.evaluate(async () => {
    const found = []
    document.querySelectorAll('.years button')[2].click()
    for (let i = 0; i < 40; i++) {
      await new Promise(requestAnimationFrame)
      const zero = document.querySelector('.zero').y1.baseVal.value
      const names = document.querySelector('text.name').y.baseVal[0].value
      document.querySelectorAll('.bar').forEach((bar, n) => {
        const { y, height } = bar.getBBox()
        if (n % 2 === 1 && height > 0 && y < zero - 0.1) found.push(`bar ${n} is above zero`)
      })
      for (const line of document.querySelectorAll('.grid')) if (line.y1.baseVal.value > names - 8) found.push('a grid line runs through the names')
    }
    return found
  })
  assert.deepEqual(wrong, [])
}))

test('values stand at the ends, only with one series', () => withChart(still({ values: true }), async (page) => {
  assert.equal(await page.locator('.end').count(), 0)
  for (const direction of ['vertical', 'horizontal']) {
    await set(page, { data: DATA, series: [{ key: 'b' }], values: true, direction })
    assert.deepEqual(await page.locator('.end').allTextContents(), ['50', '−100', '25', '75'])
    assert.equal(await page.locator('.remco-chart-axes text').count(), 0)
  }
}))

test('no text is cut off or overlaps, also on a phone', () => withChart({ ...still(), width: 320, height: 740 }, async (page) => {
  for (const direction of ['vertical', 'horizontal']) {
    for (const values of [false, true]) {
      for (const data of [LONG, DATA, LONG.slice(0, 1), Array.from({ length: 30 }, (_, i) => ({ month: `WEEK ${i}`, a: i * 1000 }))]) {
        await set(page, { data, series: A, direction, values })
        const problems = await page.evaluate(() => {
          const plot = document.querySelector('.plot').getBoundingClientRect()
          const texts = [...document.querySelectorAll('.plot text')].map(text => ({ text: text.textContent, box: text.getBoundingClientRect() }))
          const out = texts.filter(({ box }) => box.left < plot.left - 1 || box.right > plot.right + 1).map(({ text }) => `${text} sticks out`)
          texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
            const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left)
            const high = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)
            if (wide > 0.5 && high > 4) out.push(`${a.text} on ${b.text}`)
          }))
          return out
        })
        assert.deepEqual(problems, [], `${direction}, values ${values}, ${data.length} rows`)
      }
    }
  }
  // Horizontal bars have room for the whole name.
  await set(page, { data: LONG, series: A, direction: 'horizontal' })
  assert.equal((await page.locator('text.name').allTextContents()).join(' '), NAMES.join(' '))
}))

test('the tooltip shows the group under the mouse and keeps it visible', () => withChart(still({ direction: 'horizontal' }), async (page) => {
  const plot = await page.locator('.plot').boundingBox()
  for (const [i, words] of [[0, /One.*100.*A.*50.*B/s], [2, /Three.*–.*A.*25.*B/s], [3, /Four.*0.*A.*75.*B/s]]) {
    const bar = (await boxes(page))[i * 2 + 1]
    await page.mouse.move(plot.x + bar.x + 4, plot.y + bar.y + 2)
    await page.waitForTimeout(250)
    assert.match(await page.textContent('.tip'), words)
    assert.equal(await page.locator('.bar:not(.is-dimmed)').count(), 2)
    const tip = await page.locator('.tip').boundingBox()
    assert.ok(tip.y >= plot.y + bar.bottom || tip.y + tip.height <= plot.y + bar.y, `group ${i} is covered`)
  }
}))

test('the bars grow from zero one after another', () => withChart({ settings: { data: DATA, series: [{ key: 'b' }], format: undefined, duration: 3 } }, async (page) => {
  await page.waitForFunction(() => document.querySelector('.bar').getAttribute('d'))
  await page.waitForTimeout(400)
  const early = await boxes(page)
  assert.ok(early[0].height > 5)
  assert.equal(early[3], null)
  near(early[0].bottom, (await zero(page)).y, 'base')
  await page.waitForTimeout(3200)
  const [first, , , last] = await boxes(page)
  near(last.height, 1.5 * first.height, 'final size')
}))

test('odd data and changes while active give no errors', () => withChart({ settings: { data: DATA, series: AB, format: undefined } }, async (page) => {
  await page.waitForTimeout(1500)
  await page.focus('.plot')
  await page.keyboard.press('End')
  const many = Array.from({ length: 240 }, (_, i) => ({ month: `Day ${i}`, a: i * 1e12, b: -i }))
  for (const change of [
    { data: DATA.slice(0, 2), series: AB }, { data: [], series: AB }, { data: many, series: AB, stack: true }, { data: DATA, series: A, values: true },
    { data: DATA.map(row => ({ ...row, a: 0, b: 0 })), series: AB, direction: 'horizontal' }, { data: DATA.map(({ month }) => ({ month })), series: AB, values: true },
    { data: DATA, series: [] }, { data: DATA, series: AB, thickness: 8, radius: 0 },
  ]) {
    await page.evaluate(value => remco.set({ format: undefined, ...value }), change)
    for (const wait of [60, 250, 600]) {
      await page.waitForTimeout(wait)
      assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/)
    }
  }
  near((await boxes(page))[0].width, 8, 'thickness')
  await page.evaluate(() => remco.set({ format: undefined, data: [] }))
  await page.waitForTimeout(50)
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(200)
}))
