import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const SERIES = [{ key: 'a', label: 'Anna' }, { key: 'b', label: 'Ben' }]
const rows = (...values) => values.map(([a, b], i) => ({ skill: `S${i}`, a, b }))
const BASE = { x: 'skill', series: SERIES, label: 'Skills', duration: 0, max: 100, height: 380 }

// One page for everything about shapes; every test sets its own data.
let item
before(async () => {
  item = await openItem('radar-chart', { width: 720, settings: { ...BASE, data: rows([1, 1], [1, 1], [1, 1]) } })
  await center(item.page)
})
after(() => item?.close())

const center = page => page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
async function show(settings, page = item.page) {
  await page.evaluate(next => remco.set(next), { ...BASE, ...settings })
  await page.waitForTimeout(850)
  await center(page)
  assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/)
}
/** The middle of the grid, its radius, and the dots of each shape as parts of that radius. */
const read = (page = item.page) => page.evaluate(() => {
  const spokes = [...document.querySelectorAll('.rings .spoke')].map(line => ['x1', 'y1', 'x2', 'y2'].map(key => Number(line.getAttribute(key))))
  const [cx, cy, ex, ey] = spokes[0]
  const radius = Math.hypot(ex - cx, ey - cy)
  const shapes = [...document.querySelectorAll('.shape')].map(shape => [...shape.querySelectorAll('.dot')].map(dot =>
    Math.hypot(Number(dot.getAttribute('cx')) - cx, Number(dot.getAttribute('cy')) - cy) / radius)).filter(dots => dots.length)
  return { cx, cy, radius, spokes, shapes }
})
const close = (actual, expected) => {
  assert.equal(actual.length, expected.length)
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 0.01, `${actual} is not ${expected}`))
}
/** Every name inside the chart, not over the grid, and not over another name. */
const checkNames = (page = item.page) => page.evaluate(() => {
  const plot = document.querySelector('.plot').getBoundingClientRect()
  const names = [...document.querySelectorAll('.name')].filter(name => name.textContent.trim())
  // Each line on its own: a box around three lines is wider than the text.
  const boxes = names.flatMap((name, i) => [...name.querySelectorAll('tspan')].map((line) => {
    const { left, right, top, bottom } = line.getBoundingClientRect()
    return { i, text: line.textContent, left, right, top: top + 2, bottom: bottom - 2 }
  }))
  const spoke = document.querySelector('.rings .spoke')
  const [cx, cy, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map(key => Number(spoke.getAttribute(key)))
  const radius = Math.hypot(x2 - cx, y2 - cy)
  const wrong = []
  for (const box of boxes) {
    if (box.left < plot.left - 0.5 || box.right > plot.right + 0.5 || box.top < plot.top - 1 || box.bottom > plot.bottom + 1) wrong.push(`${box.text} is outside`)
    const dx = Math.max(box.left - plot.left - cx, 0, cx - (box.right - plot.left))
    const dy = Math.max(box.top - plot.top - cy, 0, cy - (box.bottom - plot.top))
    if (Math.hypot(dx, dy) < radius) wrong.push(`${box.text} is over the grid`)
    for (const other of boxes) {
      if (other.i > box.i && box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom) wrong.push(`${box.text} touches ${other.text}`)
    }
  }
  return { wrong, radius, count: names.length }
})

test('the server HTML holds the whole chart', async () => {
  const html = await renderOnServer('radar-chart')
  assert.match(html, /<path[^>]+class="line"[^>]+d="M[^"]+Z"/)
  assert.match(html, />Aftertaste<\/tspan>/)
  assert.match(html, /<td[^>]*>88<\/td>/)
  assert.doesNotMatch(html, /NaN|undefined/)
})

test('the distance from the centre is the score, clockwise from the top', async () => {
  await show({ data: rows([100, 50], [25, 0], [80, 75], [60, 10]) })
  const { cx, cy, radius, spokes, shapes } = await read()
  close(shapes[0], [1, 0.25, 0.8, 0.6])
  close(shapes[1], [0.5, 0, 0.75, 0.1])
  close(spokes[1].slice(2), [cx + radius, cy])
  close(spokes[2].slice(2), [cx, cy + radius])
})

test('max sets the outer edge, unless a value is higher', async () => {
  const outer = () => item.page.textContent('.numbers text')
  await show({ max: 5, data: rows([5, 1], [2, 3], [4, 4]) })
  assert.equal(await outer(), '5')
  close((await read()).shapes[0], [1, 0.4, 0.8])
  await show({ max: 100, data: rows([130, 1], [2, 3], [4, 4]) })
  assert.equal(await outer(), '150')
  await show({ max: 0, data: rows([34, 1], [2, 3], [4, 4]) })
  assert.equal(await outer(), '40')
  await show({ max: 0, data: rows([3.4e9, 1], [2, 3], [4, 4]) })
  assert.equal(await outer(), '4B')
})

test('the grid is polygons or circles, and can be left out', async () => {
  const data = rows([10, 20], [30, 40], [50, 60], [50, 60], [50, 60])
  await show({ data, rings: 5 })
  assert.equal(await item.page.locator('polygon.ring').count(), 5)
  await show({ data, rings: 2, shape: 'circle' })
  assert.equal(await item.page.locator('circle.ring').count(), 2)
  await show({ data, grid: false, dots: false, fill: 0 })
  assert.equal(await item.page.locator('.ring, .spoke, .dot').count(), 0)
  assert.equal(await item.page.getAttribute('.area', 'fill-opacity'), '0')
})

test('a missing value leaves a gap, also where the list begins', async () => {
  await show({ dots: false, data: rows([null, 1], [50, null], [60, 80], [70, null], [80, 5]) })
  const [first, second] = await item.page.$$eval('.line', all => all.map(line => line.getAttribute('d')))
  assert.equal(first.match(/M/g).length, 1)
  assert.doesNotMatch(first, /Z/)
  assert.equal(second.match(/M/g).length, 2)
  // The lone point of Ben has no line, so it does get a dot.
  assert.equal(await item.page.locator('.dot').count(), 1)
  await item.page.focus('.plot')
  await item.page.keyboard.press('ArrowRight')
  assert.match(await item.page.textContent('.tip'), /S0\s*–\s*Anna\s*1\s*Ben/)
  await item.page.keyboard.press('Escape')
})

test('negative scores: the lowest is nearest to the centre and zero has its own ring', async () => {
  await show({ max: 0, data: rows([-50, 0], [0, 25], [50, 50]) })
  close((await read()).shapes[0], [0, 0.5, 1])
  assert.equal(await item.page.locator('.ring.is-zero').count(), 1)
})

test('empty, all zeros, and one or two axes', async () => {
  await show({ data: [] })
  assert.ok(await item.page.locator('circle.ring').count() > 0)
  assert.equal(await item.page.locator('.numbers text').count(), 0)
  await show({ max: 0, data: rows([0, 0], [0, 0], [0, 0]) })
  close((await read()).shapes[0], [0, 0, 0])
  for (const data of [rows([60, 40]), rows([60, 40], [30, 90])]) {
    await show({ data })
    assert.equal(await item.page.locator('.area').count(), 0)
    assert.equal(await item.page.locator('.dot').count(), data.length * 2)
    assert.ok(await item.page.evaluate(() => document.querySelector('.line').getTotalLength()) > 50)
    assert.deepEqual((await checkNames()).wrong, [])
  }
})

test('pointing picks the nearest axis by angle and shows every shape', async () => {
  await show({ data: rows([10, 20], [30, 40], [50, 60], [70, 80], [90, 95]) })
  const { cx, cy, radius } = await read()
  const plot = await item.page.locator('.plot').boundingBox()
  for (const [turn, distance, expected] of [[0.02, 0.9, 0], [0.98, 0.9, 0], [0.22, 0.2, 1], [0.42, 0.95, 2], [0.58, 0.5, 3], [0.79, 0.8, 4]]) {
    const angle = (turn - 0.25) * Math.PI * 2
    const y = cy + Math.sin(angle) * radius * distance
    assert.ok(y > 0 && y < plot.height, `${y} is outside the chart of ${plot.height}px`)
    await item.page.mouse.move(plot.x + cx + Math.cos(angle) * radius * distance, plot.y + y)
    await item.page.waitForFunction(name => document.querySelector('.tip .title')?.textContent === name, `S${expected}`, { timeout: 2000 })
    assert.equal(await item.page.textContent('.name.is-active'), `S${expected}`)
  }
  assert.match(await item.page.textContent('.tip'), /90\s*Anna\s*95\s*Ben/)
  // Beside the chart, not on top of the shapes.
  await item.page.waitForTimeout(900) // it glides there
  const tip = await item.page.locator('.tip').boundingBox()
  assert.ok(tip.x >= plot.x && tip.x + tip.width < plot.x + cx - radius * 0.8, JSON.stringify(tip))
  // Fewer axes while the last one is active.
  await show({ data: rows([10, 20], [30, 40], [50, 60]) })
  await item.page.mouse.move(5, 5)
  await item.page.waitForFunction(() => !document.querySelector('.tip'))
  assert.deepEqual(item.errors, [])
})

test('names stay inside the chart and off the grid, however long they are', async () => {
  const names = ['Communication with customers', 'Responsibility', 'Long-distance endurance', 'Self-reflection', 'Internationalisation', 'Teamwork', 'Problem solving under pressure', 'Creativity', 'Donaudampfschifffahrtsgesellschaft', 'WWWWWW MMMMMM']
  try {
    for (const width of [320, 390, 720]) {
      await item.page.setViewportSize({ width, height: 900 })
      for (let count = 3; count <= names.length; count++) {
        for (const shape of ['polygon', 'circle']) {
          const data = names.slice(-count).map(skill => ({ skill, a: 50, b: 70 }))
          await item.page.evaluate(next => remco.set(next), { ...BASE, data, shape })
          await item.page.waitForFunction(({ width, count }) => document.querySelector('.plot svg').viewBox.baseVal.width === width && document.querySelectorAll('.name').length === count, { width, count })
          const result = await checkNames()
          assert.deepEqual(result.wrong, [], `${count} names at ${width}px, ${shape}`)
          assert.equal(result.count, count)
          assert.ok(result.radius >= 60, `${count} names at ${width}px leave a radius of ${result.radius}`)
        }
      }
    }
  } finally {
    await item.page.setViewportSize({ width: 720, height: 900 })
  }
})

test('the shapes unfold axis by axis, and unmounting halfway gives no errors', async () => {
  const own = await openItem('radar-chart', { width: 720, settings: { ...BASE, duration: 3, data: rows([80, 80], [80, 80], [80, 80], [80, 80], [80, 80]) } })
  try {
    assert.ok((await read(own.page)).shapes[0].every(part => part < 0.001))
    await center(own.page)
    await own.page.waitForFunction(() => Number(document.querySelector('.dot').getAttribute('r')) >= 5)
    const [first] = (await read(own.page)).shapes
    assert.ok(first[0] > first[2] && first[2] >= first[4] && first[4] < 0.8, String(first))
    await own.page.evaluate(() => remco.show(false))
    await own.page.waitForTimeout(200)
    assert.deepEqual(own.errors, [])
  } finally {
    await own.close()
  }
})

test('with reduced motion everything is simply there, also new data', async () => {
  const own = await openItem('radar-chart', { width: 720, reducedMotion: true })
  try {
    close((await read(own.page)).shapes[0], [0.74, 0.88, 0.92, 0.7, 0.34, 0.22, 0.63])
    await own.page.getByRole('button', { name: 'Old Harbour' }).click()
    close((await read(own.page)).shapes[0], [0.46, 0.24, 0.18, 0.12, 0.92, 0.88, 0.8])
    assert.deepEqual(own.errors, [])
  } finally {
    await own.close()
  }
})
