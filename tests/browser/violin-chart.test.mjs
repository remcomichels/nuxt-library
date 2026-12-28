import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bandwidthOf, densityAt, quantile, STEPS, summarise, violinPath, widthAt } from '../../library/violin-chart/violins.ts'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

// --- The maths ---------------------------------------------------------------
const near = (a, b, message = '', slack = 0.1) => assert.ok(Math.abs(a - b) <= slack, `${message} ${a} is not ${b}`)
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

test('quartiles lie between the values', () => {
  assert.equal(quantile([1, 2, 3, 4, 5], 0.5), 3)
  assert.equal(quantile([1, 2, 3, 4], 0.25), 1.75)
  assert.equal(quantile([7], 0.9), 7)
  assert.ok(Number.isNaN(quantile([], 0.5)))
})

test('the density is one Gaussian per value and adds up to 1', () => {
  near(densityAt([0], 0, 1), 0.39894, 'top', 1e-4)
  near(densityAt([0], 1, 1), 0.24197, 'one step away', 1e-4)
  const values = [1, 2, 2, 3, 9]
  near(range(-100, 200).reduce((sum, i) => sum + densityAt(values, i / 10, 0.8) * 0.1, 0), 1, 'surface', 1e-3)
})

test('the automatic smoothness follows the spread and survives equal values', () => {
  const values = range(1, 100)
  near(bandwidthOf(values.map(value => value * 10)), 10 * bandwidthOf(values), 'ten times the spread', 1e-6)
  assert.ok(bandwidthOf(range(1, 1000).map(value => value / 10)) < bandwidthOf(values))
  assert.equal(bandwidthOf([4, 4, 4]), 0)
  assert.ok(bandwidthOf([4, 4, 4, 4, 4, 4, 9]) > 0, 'also when the middle half is one value')
})

test('a summary is widest where the most values are', () => {
  const { positions, widths, median, low, high, count } = summarise([1, 5, 5.2, 5.4, 5.5, 9], { bandwidth: 0.5, cut: false, span: 8 })
  assert.equal(positions.length, STEPS)
  assert.ok(positions.every((position, i) => i === 0 || position >= positions[i - 1]))
  near(Math.max(...widths), 1, 'the widest place', 1e-9)
  near(positions[widths.indexOf(1)], 5.3, 'its place', 0.3)
  assert.ok(positions[0] < low && positions.at(-1) > high, 'tapers beyond the values')
  assert.ok(widths[0] < 0.05 && widths.at(-1) < 0.05)
  assert.deepEqual([low, high, count], [1, 9, 6])
  near(median, 5.3, 'median', 1e-9)
})

test('the shape stops at the values, and never passes zero when no value does', () => {
  const cut = summarise([1, 2, 3], { bandwidth: 1, cut: true, span: 2 })
  assert.deepEqual([cut.positions[0], cut.positions.at(-1)], [1, 3])
  assert.equal(summarise([0, 1, 2, 3], { bandwidth: 1, cut: false, span: 3 }).positions[0], 0)
  assert.equal(summarise([0, -1, -2], { bandwidth: 1, cut: false, span: 2 }).positions.at(-1), 0)
})

test('odd lists of values give a line or nothing, never NaN', () => {
  for (const values of [null, undefined, 'x', [], [null, 'a', Number.NaN, Infinity]]) assert.equal(summarise(values, { bandwidth: 0, cut: false, span: 0 }), null)
  for (const values of [[5], [5, 5, 5], [1e15, -1e15, 3], [0, 0], range(1, 5000)]) {
    const shape = summarise(values, { bandwidth: 0, cut: false, span: 1 })
    assert.ok([...shape.positions, ...shape.widths].every(Number.isFinite), `${values.slice(0, 3)}`)
  }
  const flat = summarise([5, 5], { bandwidth: 0, cut: false, span: 0 })
  assert.deepEqual([flat.positions[0], flat.positions.at(-1), widthAt(5, flat.positions, flat.widths)], [5, 5, 1])
})

test('the path mirrors, or stays on one side', () => {
  const at = side => violinPath({ along: [0, 10, 20], widths: [0, 1, 0], centre: 50, before: side === 'end' ? 0 : 30, after: side === 'start' ? 0 : 30, horizontal: false })
  const xs = path => [...path.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(match => Number(match[1]))
  assert.ok(Math.min(...xs(at('both'))) < 50 && Math.max(...xs(at('both'))) > 50)
  assert.equal(Math.max(...xs(at('start'))), 50)
  assert.equal(Math.min(...xs(at('end'))), 50)
})

// --- In the browser ----------------------------------------------------------
const A = [{ key: 'a', label: 'A' }]
const AB = [...A, { key: 'b', label: 'B' }]
const bell = (middle, wide) => [-2.2, -1.5, -1.1, -0.8, -0.6, -0.4, -0.25, -0.1, 0, 0.1, 0.25, 0.4, 0.6, 0.8, 1.1, 1.5, 2.2].map(step => middle + step * wide)
const DATA = [{ room: 'One', a: bell(50, 10), b: bell(30, 5) }, { room: 'Two', a: bell(70, 4), b: bell(60, 12).slice(3, 12) }, { room: 'Three', a: null, b: bell(40, 8) }]

async function withChart(options, run) {
  const item = await openItem('violin-chart', options)
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const still = settings => ({ reducedMotion: true, settings: { data: DATA, x: 'room', series: A, format: undefined, ...settings } })
const set = async (page, settings) => {
  await page.evaluate(value => remco.set({ x: 'room', format: undefined, ...value }), settings)
  await page.waitForTimeout(80)
}
const boxes = (page, selector = '.violin') => page.$$eval(selector, marks => marks.map((mark) => {
  if (!mark.getAttribute('d')) return null
  const { x, y, width, height } = mark.getBBox()
  return { x, y, width, height, right: x + width, bottom: y + height, middle: x + width / 2 }
}))

test('the server HTML holds every violin and its numbers', async () => {
  const html = await renderOnServer('violin-chart')
  assert.ok(html.match(/<path[^>]+class="violin[^>]*d="M|<path[^>]+d="M[^>]+class="violin/g)?.length >= 4)
  assert.match(html, /<th[^>]*>Median<\/th>/)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})

test('every side puts the shape where it belongs', () => withChart(still({ inside: 'none' }), async (page) => {
  const [both] = await boxes(page)
  const [name] = await page.$$eval('text.name', names => names.map(one => one.x.baseVal[0].value))
  near(both.middle, name, 'centred', 0.5)

  await set(page, { data: DATA, series: AB, side: 'split', inside: 'none' })
  const [a, b, , , none] = await boxes(page)
  near((a.x + b.right) / 2, name, 'back to back', 0.5)
  assert.ok(b.x > a.right && b.x - a.right < 4, 'a small gap')
  assert.equal(none, null)

  await set(page, { data: DATA, series: A, side: 'start', points: 'spread' })
  const [start] = await boxes(page)
  const [dots] = await boxes(page, '.points')
  const [box] = await boxes(page, '.box')
  assert.ok(start.right < box.x && box.right < dots.x, 'cloud, box, rain')
  await set(page, { data: DATA, series: A, side: 'end', points: 'spread' })
  assert.ok((await boxes(page, '.points'))[0].right < (await boxes(page, '.box'))[0].x)
  assert.ok((await boxes(page, '.box'))[0].right < (await boxes(page))[0].x)
}))

test('the box, the scale and the shape agree about the numbers', () => withChart(still(), async (page) => {
  const scale = async () => {
    const labels = await page.$$eval('.remco-chart-axes text', texts => texts.map(text => ({ value: Number(text.textContent), y: text.y.baseVal[0].value })))
    const [one, two] = [labels[0], labels.at(-1)]
    return value => one.y + (value - one.value) / (two.value - one.value) * (two.y - one.y)
  }
  let toY = await scale()
  const [box] = await boxes(page, '.box')
  near(box.y, toY(56), 'upper quartile', 0.5)
  near(box.bottom, toY(44), 'lower quartile', 0.5)
  await set(page, { data: DATA, series: A, cut: true })
  const [cut] = await boxes(page)
  toY = await scale()
  near(cut.y, toY(72), 'highest value', 0.5)
  near(cut.bottom, toY(28), 'lowest value', 0.5)
  await set(page, { data: DATA, series: A, inside: 'quartiles' })
  assert.equal(await page.locator('.box').count(), 0)
  assert.equal(await page.locator('.quartile').count(), 4)
  await set(page, { data: DATA, series: A, inside: 'median' })
  assert.equal(await page.locator('.quartile').count(), 0)
  assert.equal(await page.locator('path.median').count(), 2)
}))

test('widths can follow the number of values', () => withChart(still({ data: [{ room: 'One', a: [...bell(5, 1), ...bell(5, 1)] }, { room: 'Two', a: bell(5, 1) }] }), async (page) => {
  const [a, b] = await boxes(page)
  near(a.width, b.width, 'equal', 1)
  await page.evaluate(() => remco.set({ data: [{ room: 'One', a: [1, 2, 3, 3, 3, 4, 5, 3] }, { room: 'Two', a: [1, 3, 3, 5] }], x: 'room', series: [{ key: 'a' }], widths: 'count' }))
  await page.waitForTimeout(80)
  const [c, d] = await boxes(page)
  near(d.width / c.width, 0.5, 'half the values', 0.03)
}))

test('a line follows the pointer over the violin, the tooltip tells about all of it', () => withChart(still(), async (page) => {
  await set(page, { data: DATA, series: AB })
  const plot = await page.locator('.plot').boundingBox()
  const shapes = await boxes(page)
  for (const [i, words] of [[0, /One · A.*56.*Upper quartile.*50.*Median.*44.*Lower quartile.*17.*Values/s], [3, /Two · B.*9.*Values/s], [5, /Three · B.*40.*Median/s]]) {
    const shape = shapes[i]
    const y = shape.y + shape.height * 0.4
    await page.mouse.move(plot.x + shape.middle, plot.y + y)
    await page.waitForTimeout(500)
    assert.match(await page.textContent('.tip'), words)
    const line = await page.$eval('.pointer .across', mark => ({ from: mark.x1.baseVal.value, to: mark.x2.baseVal.value, y: mark.y1.baseVal.value }))
    near(line.y, y, 'the line is at the pointer', 1)
    assert.ok(line.from <= shape.x + 1 && line.to >= shape.right - 1)
    assert.equal(await page.locator('.mark:not(.is-dimmed)').count(), 1)
    const tip = await page.locator('.tip').boundingBox()
    assert.ok(tip.x >= plot.x + shape.right - 1 || tip.x + tip.width <= plot.x + shape.x + 1, `violin ${i} is covered`)
  }
  // Without values there is no line.
  await page.mouse.move(plot.x + shapes[5].x - 30, plot.y + 100)
  await page.waitForTimeout(400)
  assert.match(await page.textContent('.tip'), /Three · A.*No values/s)
  assert.equal(await page.locator('.pointer').count(), 0)
}))

test('the arrow keys walk through the violins, with the line at the median', () => withChart(still(), async (page) => {
  await set(page, { data: DATA, series: AB, side: 'split', direction: 'horizontal' })
  await page.focus('.plot')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(100)
  assert.match(await page.textContent('[aria-live]'), /One · B, Upper quartile 33, Median 30, Lower quartile 27, Values 17/)
  assert.equal(await page.textContent('.pointer text'), '30')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  assert.equal(await page.locator('.tip').count(), 0)
}))

test('a finger shows it too', () => withChart({ ...still(), touch: true, width: 390, height: 800 }, async (page) => {
  const plot = await page.locator('.plot').boundingBox()
  const [shape] = await boxes(page)
  await page.touchscreen.tap(plot.x + shape.middle, plot.y + 100)
  await page.waitForTimeout(300)
  assert.match(await page.textContent('.tip'), /One/)
}))

test('no text is cut off or overlaps, also on a phone', () => withChart({ ...still(), width: 320, height: 740 }, async (page) => {
  const LONG = ['Lantern makers of the old harbour', 'Night bakery', 'Rooftop observatory and garden', 'Tidal swimming school'].map((room, i) => ({ room, a: bell(i * 1e6, 4e5), b: bell(3e6, 1e6) }))
  for (const direction of ['vertical', 'horizontal']) {
    for (const side of ['both', 'split', 'start']) {
      for (const data of [LONG, DATA, LONG.slice(0, 1), Array.from({ length: 30 }, (_, i) => ({ room: `WEEK ${i}`, a: bell(i, 3) }))]) {
        await set(page, { data, series: AB, direction, side, points: 'spread' })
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
        assert.deepEqual(problems, [], `${direction}, ${side}, ${data.length} rows`)
      }
    }
  }
}))

test('each violin swells open from its centre line', () => withChart({ settings: { data: DATA.slice(0, 2), x: 'room', series: A, format: undefined, duration: 3 } }, async (page) => {
  await page.waitForFunction(() => document.querySelector('.violin').getAttribute('d'))
  await page.waitForTimeout(250)
  const [early, later] = await boxes(page)
  assert.equal(later, null)
  await page.waitForTimeout(3300)
  const [first] = await boxes(page)
  assert.ok(early.width < first.width * 0.7, 'narrow at first')
  near(early.middle, first.middle, 'from the centre', 0.5)
}))

test('new data glides', () => withChart({ settings: { data: DATA, x: 'room', series: A, format: undefined, duration: 0, points: 'spread' } }, async (page) => {
  const places = await page.evaluate(async (data) => {
    const top = () => document.querySelector('.violin').getBBox().y
    const out = [top()]
    remco.set({ data, x: 'room', series: [{ key: 'a' }], format: undefined, duration: 0, points: 'spread' })
    for (let i = 0; i < 70; i++) {
      await new Promise(requestAnimationFrame)
      out.push(top())
    }
    return out
  }, [{ room: 'One', a: bell(50, 10).map(value => value - 20) }, ...DATA.slice(1)])
  const [from, to] = [places[0], places.at(-1)]
  assert.ok(Math.abs(to - from) > 10)
  assert.ok(places.filter(place => Math.abs(place - from) > 1 && Math.abs(place - to) > 1).length > 5, 'on its way')
}))

test('loading shows a placeholder and then the entrance', () => withChart({ settings: { loading: true } }, async (page) => {
  assert.equal(await page.locator('.violin').count(), 0)
  await page.evaluate(() => remco.set({ duration: 0.3 }))
  await page.waitForTimeout(700)
  assert.ok((await boxes(page)).every(Boolean))
}))

test('odd data and changes while active give no errors', () => withChart({ settings: { data: DATA, x: 'room', series: AB, format: undefined } }, async (page) => {
  await page.waitForTimeout(1500)
  await page.focus('.plot')
  await page.keyboard.press('End')
  const rows = lists => lists.map((a, i) => ({ room: `R${i}`, a, b: a }))
  for (const change of [
    { data: DATA.slice(0, 1), series: AB }, { data: [], series: AB }, { data: rows([[], [5], [5, 5, 5], null, [0, 0], [-3, 3], ['x', null, 4]]), series: AB, side: 'split', points: 'strip' },
    { data: rows([[5, 5]]), series: A }, { data: rows([[1e14, -1e14, 3], [1, 2]]), series: A, direction: 'horizontal', points: 'spread' }, { data: rows([[1e300, 1]]), series: A },
    { data: rows([Array.from({ length: 6000 }, (_, i) => i % 91)]), series: AB, points: 'spread', side: 'start' }, { data: DATA, series: [] }, { data: [{ room: 'x' }, {}], series: AB, inside: 'quartiles' },
    { data: Array.from({ length: 60 }, (_, i) => ({ room: `Day ${i}`, a: [i, i + 1, i + 4] })), series: A }, { data: DATA, series: AB, bandwidth: 1000, widths: 'count', outline: true },
    { data: DATA, series: AB, bandwidth: 0.0001, fill: 'dither' }, { data: DATA, series: [...AB, { key: 'a' }], side: 'split', fill: 'pattern', bands: [{ from: 20, to: 40, label: 'Usual' }], background: 'dots' },
  ]) {
    await page.evaluate(value => remco.set({ x: 'room', format: undefined, ...value }), change)
    for (const wait of [60, 250, 600]) {
      await page.waitForTimeout(wait)
      assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/)
    }
    await page.keyboard.press('ArrowRight')
  }
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(200)
}))
