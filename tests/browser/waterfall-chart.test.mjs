import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const DATA = [{ step: 'Start', change: 100, total: true }, { step: 'In', change: 60 }, { step: 'Out', change: -40 }, { step: 'Half', total: true }, { step: 'Lost', change: -20 }]
const NAMES = ['Lantern makers of the old harbour', 'Night bakery', 'Rooftop observatory and garden', 'Tidal swimming school', 'Unforgettable', 'Boat', 'Sale of the winter stock', 'Repairs']
const LONG = NAMES.map((step, i) => ({ step, change: [420, -80, -300, 12, 95, -210, 60, 33][i] }))

async function withChart(options, run) {
  const item = await openItem('waterfall-chart', options)
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const base = { data: DATA, x: 'step', y: 'change', totalLabel: 'Total', upLabel: 'Increase', downLabel: 'Decrease', format: undefined }
const still = settings => ({ reducedMotion: true, settings: { ...base, ...settings } })
const set = async (page, settings, wait = 80) => {
  await page.evaluate(value => remco.set({ format: undefined, ...value }), { ...base, ...settings })
  await page.waitForTimeout(wait)
}
/** The box of every bar in pixels of the chart, with its kind. */
const boxes = page => page.$$eval('.bar', bars => bars.map((bar) => {
  const { x, y, width, height } = bar.getBBox()
  return { x, y, width, height, right: x + width, bottom: y + height, kind: bar.dataset.kind }
}))
const lines = page => page.$$eval('.connector', all => all.map(line => Object.fromEntries(['x1', 'x2', 'y1', 'y2'].map(key => [key, line[key].baseVal.value]))))
const zero = page => page.$eval('.zero', line => ({ x: line.x1.baseVal.value, y: line.y1.baseVal.value }))
const near = (a, b, message, slack = 0.1) => assert.ok(Math.abs(a - b) <= slack, `${message ?? ''} ${a} is not ${b}`)

test('the server HTML holds every step, its change and the total after it', async () => {
  const html = (await renderOnServer('waterfall-chart')).replace(/<!--.*?-->/gs, '')
  assert.ok(html.match(/class="bar[^>]+d="M|d="M[^>]+class="bar/g).length >= 8)
  assert.match(html, /<td[^>]*>\+\d+<\/td><td[^>]*>[\d,]+<\/td>/)
  assert.match(html, /<td[^>]*>−\d+<\/td>/)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})

test('every bar starts where the previous one ended, and totals stand on zero', () => withChart(still(), async (page) => {
  const { y } = await zero(page)
  let [start, up, down, half, lost, end] = await boxes(page)
  assert.deepEqual([start, up, down, half, lost, end].map(bar => bar.kind), ['total', 'up', 'down', 'total', 'down', 'total'])
  for (const total of [start, half, end]) near(total.bottom, y, 'a total stands on zero')
  near(up.bottom, start.y, 'up starts at the start amount')
  near(down.y, up.y, 'down hangs from the top of up')
  near(half.y, down.bottom, 'the total is as high as where down ended')
  near(lost.y, half.y)
  near(end.y, lost.bottom)
  near(start.height, 100 / 60 * up.height, 'sizes match the numbers')
  const connectors = await lines(page)
  assert.equal(connectors.length, 5)
  near(connectors[0].y1, start.y, 'connector', 0.6)
  near(connectors[0].x1, start.right)
  near(connectors[0].x2, up.x)
  near(connectors[2].y1, down.bottom, 'connector after a minus', 0.6)

  await set(page, { direction: 'horizontal' })
  const { x } = await zero(page);
  [start, up, down, half, lost, end] = await boxes(page)
  near(start.x, x)
  near(up.x, start.right)
  near(down.right, up.right)
  near(half.right, down.x)
  assert.ok(up.y > start.bottom)
  await set(page, { total: false, connectors: 'none' })
  assert.equal((await boxes(page)).length, 5)
  assert.equal((await lines(page)).length, 0)
  // A list that already ends with a total doesn't get a second one.
  await set(page, { data: DATA.slice(0, 4) })
  assert.equal((await boxes(page)).length, 4)
}))

test('running totals go below zero, and a missing step leaves its place empty', () => withChart(still({ data: [{ step: 'A', change: 30 }, { step: 'B', change: -80 }, { step: 'C', change: null }, { step: 'D', change: 20 }] }), async (page) => {
  const { y } = await zero(page)
  const [a, b, d, end] = await boxes(page)
  near(a.bottom, y)
  assert.ok(b.y < y && b.bottom > y, 'runs through zero')
  near(d.bottom, b.bottom, 'goes on from the last known total')
  near(end.y, y, 'a negative total hangs from zero')
  near(end.bottom, d.y)
  const [, across] = await lines(page)
  near(across.x2, d.x, 'the connector runs across the empty place')
  const rows = await page.$$eval('tbody tr', all => all.map(row => [...row.children].map(cell => cell.textContent)))
  assert.deepEqual(rows, [['A', '+30', '30'], ['B', '−80', '−50'], ['C', '–', '−50'], ['D', '+20', '−30'], ['Total', '', '−30']])
}))

test('a total with its own number counts, and the tooltip tells the difference', () => withChart(still({ data: [{ step: 'A', change: 0.1 }, { step: 'B', change: 0.2 }, { step: 'Same', change: 0.3, total: true }, { step: 'Counted', change: 0.5, total: true }, { step: 'C', change: 1 }] }), async (page) => {
  await page.focus('.plot')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  assert.doesNotMatch(await page.textContent('.tip'), /Unexplained/)
  await page.keyboard.press('ArrowRight')
  assert.match(await page.textContent('.tip'), /0\.5.*Total.*\+0\.2.*Unexplained/s)
  await page.keyboard.press('ArrowRight')
  assert.match(await page.textContent('.tip'), /\+1.*1\.5.*Total/s)
  assert.match(await page.textContent('[aria-live]'), /C, Increase \+1, Total 1\.5/)
}))

test('values have a sign, and replace the scale only when they fit', () => withChart(still({ values: true }), async (page) => {
  for (const direction of ['vertical', 'horizontal']) {
    await set(page, { values: true, direction })
    assert.deepEqual(await page.locator('.value').allTextContents(), ['100', '+60', '−40', '120', '−20', '100'])
    assert.equal(await page.locator('.remco-chart-axes text').count(), 0)
  }
  await set(page, { values: true, data: Array.from({ length: 60 }, (_, i) => ({ step: `Week ${i}`, change: 1e6 })) })
  assert.equal(await page.locator('.value').count(), 0)
  assert.ok(await page.locator('.remco-chart-axes text').count() > 2)
}))

test('no text is cut off or overlaps, also on a phone', () => withChart({ ...still(), width: 340, height: 740 }, async (page) => {
  const many = Array.from({ length: 30 }, (_, i) => ({ step: `WEEK ${i}`, change: i % 3 ? 1000 : -900 }))
  const below = LONG.map(row => ({ ...row, change: -row.change }))
  for (const direction of ['vertical', 'horizontal']) {
    for (const values of [false, true]) {
      for (const data of [LONG, below, DATA, LONG.slice(0, 1), many]) {
        await set(page, { data, direction, values, height: 360 })
        const problems = await page.evaluate(() => {
          const plot = document.querySelector('.plot').getBoundingClientRect()
          const texts = [...document.querySelectorAll('.plot text')].map(text => ({ text: text.textContent, slanted: text.classList.contains('is-slanted'), box: text.getBoundingClientRect() }))
          const out = texts.filter(({ box }) => box.left < plot.left - 1 || box.right > plot.right + 1 || box.top < plot.top - 6 || box.bottom > plot.bottom + 2).map(({ text }) => `${text} sticks out`)
          texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
            // The boxes of slanted texts overlap while the texts don't. Those need 14px between their ends.
            if (a.slanted && b.slanted) {
              if (Math.abs(a.box.right - b.box.right) < 14 * Math.SQRT2) out.push(`${a.text} too close to ${b.text}`)
              return
            }
            const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left)
            const high = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)
            if (wide > 0.5 && high > 4) out.push(`${a.text} on ${b.text}`)
          }))
          return out
        })
        assert.deepEqual(problems, [], `${direction}, values ${values}, ${data.length} rows, first ${data[0].change}`)
      }
    }
  }
}))

test('the steps come in one by one, and the connector leads to the next', () => withChart({ settings: { ...base, duration: 4 } }, async (page) => {
  await page.waitForFunction(() => document.querySelector('.bar')?.getAttribute('d'))
  const seen = await page.evaluate(async () => {
    const order = []
    const wrong = []
    const from = performance.now()
    while (performance.now() - from < 4600) {
      await new Promise(requestAnimationFrame)
      document.querySelectorAll('.bar').forEach((bar, i) => { if (bar.getAttribute('d') && !order.includes(i)) order.push(i) })
      // A plus starts at the moving end of the bar before it.
      const [first, second] = [...document.querySelectorAll('.bar')].map(bar => bar.getBBox())
      if (second.height > 1 && Math.abs(second.y + second.height - first.y) > 0.1) wrong.push(second.y + second.height - first.y)
    }
    return { order, wrong }
  })
  assert.deepEqual(seen, { order: [0, 1, 2, 3, 4, 5], wrong: [] })
}))

test('the shared options', () => withChart(still({ duration: 0 }), async (page) => {
  const count = selector => page.locator(selector).count()
  for (const part of ['.behind .background', '.behind .band', '.front .note', '.front .goal', '.loading']) assert.equal(await count(part), 0, part)
  const all = { target: 150, targetLabel: 'Goal', background: 'dots', gridLines: 'faded', notes: [{ at: 'In', text: 'Here' }], bands: [{ axis: 'x', from: 'In', to: 'Out', label: 'Busy' }], forecast: 1 }
  await set(page, all)
  for (const part of ['.behind .background', '.behind .band', '.front .note', '.front .goal']) assert.equal(await count(part), 1, part)
  assert.deepEqual(await page.$$eval('.bar', bars => bars.map(bar => bar.classList.contains('is-forecast'))), [false, false, false, false, true, true])
  // The name of a band is not behind a bar, and a note is not on a number.
  for (const direction of ['vertical', 'horizontal']) {
    await set(page, { direction, values: true, notes: [{ at: 'Lost', text: 'Look here' }], bands: [{ from: 20, to: 60, label: 'Low' }] })
    const hits = await page.evaluate(() => {
      const box = one => one.getBoundingClientRect()
      const touch = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
      const name = box(document.querySelector('.band-name'))
      const note = document.querySelector('.note text')
      return [...document.querySelectorAll('.bar')].filter(bar => touch(box(bar), name)).length
        + (note ? [...document.querySelectorAll('.value')].filter(value => touch(box(value), box(note))).length : 0)
    })
    assert.equal(hits, 0, direction)
  }
  for (const fill of ['pattern', 'dither']) {
    await set(page, { fill })
    const fills = await page.$$eval('.bar', bars => bars.map(bar => bar.getAttribute('fill')))
    assert.match(fills[1], /^url/)
    assert.notEqual(fills[1], fills[2])
  }
  assert.deepEqual((await page.locator('.legend li').allTextContents()).map(text => text.trim()), ['Increase', 'Decrease', 'Total'])
  await page.locator('.legend li').first().hover()
  await page.waitForTimeout(50)
  assert.equal(await count('.bar:not(.is-dimmed)'), 1)
  await set(page, { legend: false, loading: true })
  assert.equal(await count('.legend') + await count('.bar[data-kind]'), 0)
  assert.equal(await count('.loading'), 1)
}))

test('mouse and touch show the change and the total after it', () => withChart(still(), async (page) => {
  const plot = await page.locator('.plot').boundingBox()
  for (const direction of ['vertical', 'horizontal']) {
    await set(page, { direction })
    const bar = (await boxes(page))[2]
    await page.mouse.move(plot.x + bar.x + bar.width / 2, plot.y + bar.y + bar.height / 2)
    await page.waitForTimeout(300)
    assert.match(await page.textContent('.tip'), /Out.*−40.*Decrease.*120.*Total/s)
    const tip = await page.locator('.tip').boundingBox()
    const apart = tip.x >= plot.x + bar.right - 1 || tip.x + tip.width <= plot.x + bar.x + 1 || tip.y >= plot.y + bar.bottom || tip.y + tip.height <= plot.y + bar.y
    assert.ok(apart, `${direction}: the bar is covered`)
    assert.equal(await page.locator('.bar:not(.is-dimmed)').count(), 1)
  }
}))

test('odd data and changes while active give no errors', () => withChart({ settings: { ...base, duration: 0.2 } }, async (page) => {
  await page.waitForTimeout(600)
  await page.focus('.plot')
  await page.keyboard.press('End')
  const many = Array.from({ length: 240 }, (_, i) => ({ step: `Day ${i}`, change: (i % 2 ? -1 : 1.2) * 1e12 }))
  for (const change of [
    { data: DATA.slice(0, 2) }, { data: [] }, { data: many }, { data: DATA, values: true }, { data: DATA.map(({ step }) => ({ step, change: 0 })) },
    { data: DATA.map(({ step }) => ({ step })), values: true, direction: 'horizontal' }, { data: [{}], total: false }, { data: [{ step: 'Only', total: true }], fill: 'dither' },
    { data: [{ step: 'Big', change: 1e300 }, { step: 'Small', change: 1e-9 }] }, { data: DATA, forecast: 99, height: 160, thickness: 8, radius: 0 },
  ]) {
    await page.evaluate(value => remco.set({ format: undefined, ...value }), { ...base, ...change })
    for (const wait of [60, 250, 600]) {
      await page.waitForTimeout(wait)
      assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/)
    }
  }
  near((await boxes(page))[0].width, 8, 'thickness')
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(100)
}))
