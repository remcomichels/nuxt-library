import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layoutSankey } from '../../library/sankey-chart/sankeyLayout.ts'
import { bandPath, bandTopAt, runningPath } from '../../library/sankey-chart/sankeyShapes.ts'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const link = (from, to, value) => ({ from, to, value })
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 0.001, `${message ?? ''} ${a} is not ${b}`)
const LINKS = [link('a', 'c', 6), link('a', 'd', 2), link('b', 'c', 1), link('b', 'd', 5), link('c', 'e', 7), link('d', 'e', 3), link('a', 'e', 2)]

/** The rules every layout must follow, whatever the data. */
function checkLayout({ nodes, bands }, height, gap) {
  const scale = nodes[0].size / nodes[0].value
  for (const { id, value, size, top } of nodes) {
    near(size, value * scale, id)
    assert.ok(top >= -0.001 && top + size <= height + 0.001, `${id} is inside the chart`)
  }
  for (const a of nodes) {
    for (const b of nodes) if (a !== b && a.column === b.column && a.top <= b.top) assert.ok(a.top + a.size + gap <= b.top + 0.001, `${a.id} and ${b.id}`)
    // Bands fill the edge of a node from the top, without holes or overlap.
    for (const [side, at] of [['from', 0], ['to', -1]]) {
      let top = a.top
      for (const band of bands.filter(band => band[side] === a.id).sort((p, q) => p.stops.at(at).top - q.stops.at(at).top)) {
        near(band.stops.at(at).top, top, `${band.from} → ${band.to}`)
        near(band.size, band.value * scale)
        top += band.size
      }
      assert.ok(top <= a.top + a.size + 0.001)
    }
  }
}

test('columns follow the longest path, and sizes follow the numbers', () => {
  const layout = layoutSankey(LINKS, { height: 300, gap: 10 })
  assert.deepEqual(layout.nodes.map(node => [node.id, node.column, node.value]), [['a', 0, 10], ['c', 1, 7], ['d', 1, 7], ['b', 0, 6], ['e', 2, 12]])
  checkLayout(layout, 300, 10)
  assert.equal(layout.bands.at(-1).stops.length, 3, 'a band that skips a column gets a lane')
  const lane = layout.bands.at(-1)
  for (const node of layout.nodes.filter(node => node.column === 1)) {
    assert.ok(lane.stops[1].top + lane.size <= node.top || lane.stops[1].top >= node.top + node.size, 'and never runs behind a node')
  }
})
test('sorts the nodes so that bands do not cross', () => {
  const { nodes } = layoutSankey([link('a', 'z', 1), link('b', 'y', 1), link('c', 'x', 1), link('x', '1', 1), link('y', '2', 1), link('z', '3', 1)], { height: 300 })
  const order = column => nodes.filter(node => node.column === column).sort((a, b) => a.top - b.top).map(node => node.id).join('')
  assert.ok(['abc zyx 321', 'cba xyz 123'].includes([0, 1, 2].map(order).join(' ')))
})
test('last steps go to the edge or stay close', () => {
  const links = [link('a', 'b', 1), link('b', 'c', 1), link('a', 'out', 1)]
  const column = align => layoutSankey(links, { height: 100, align }).nodes.find(node => node.id === 'out').column
  assert.deepEqual([column('edges'), column('start')], [2, 1])
})
test('leaves out loops and flows without a value', () => {
  const { loops, bands, nodes } = layoutSankey([
    link('a', 'b', 5), link('b', 'c', 5), link('c', 'a', 5), link('b', 'b', 5), link('a', 'd', null), link('a', 'd', 0), link('a', 'd', -3), link('a', 'd', NaN),
  ], { height: 100 })
  assert.deepEqual(loops, [2, 3])
  assert.deepEqual(bands.map(band => band.index), [0, 1])
  assert.deepEqual(nodes.map(node => node.id), ['a', 'b', 'c'])
  assert.deepEqual(layoutSankey([], { height: 100 }), { columns: 0, nodes: [], bands: [], loops: [] })
})
test('600 flows between 90 steps still follow the rules, quickly', () => {
  // Fixed "random" numbers, with loops in between.
  let seed = 7
  const random = max => (seed = seed * 48271 % 2147483647) % max
  const links = Array.from({ length: 600 }, () => link(`n${random(90)}`, `n${random(90)}`, 1 + random(1e9)))
  const started = performance.now()
  const layout = layoutSankey(links, { height: 400, gap: 16 })
  const took = performance.now() - started
  assert.ok(layout.loops.length > 0)
  checkLayout(layout, 400, 0)
  assert.ok(took < 1500, `${took} ms`)
})
test('a band is found where it is drawn', () => {
  const pieces = [{ x0: 0, y0: 0, x1: 100, y1: 50 }, { x0: 110, y0: 50, x1: 200, y1: 10 }]
  near(bandTopAt(pieces, 0.5, 0), 0)
  assert.ok(Math.abs(bandTopAt(pieces, 0.5, 50) - 25) < 0.01)
  near(bandTopAt(pieces, 0.5, 105), 50)
  assert.equal(bandTopAt(pieces, 0.5, 201), null)
  assert.equal(runningPath(pieces, 10, 0.5, 0), '')
  assert.doesNotMatch(runningPath(pieces, 10, 0.5, 1.2), /NaN/)
  assert.equal(runningPath(pieces, 10, 0.5, 3), bandPath(pieces, 10, 0.5))
})

// ---- In the browser
async function withChart(options, run) {
  const item = await openItem('sankey-chart', { settings: { duration: 0 }, width: 760, ...options })
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await run(item.page, item.errors)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
/** Names that overlap each other or stick out of the chart. */
const badNames = page => page.evaluate(() => {
  const plot = document.querySelector('.plot').getBoundingClientRect()
  const boxes = [...document.querySelectorAll('.name')].map(name => ({ text: name.textContent, box: name.getBoundingClientRect() }))
  return boxes.filter(({ box }, i) => box.right > plot.right + 1 || box.top < plot.top - 3 || box.bottom > plot.bottom + 3
    || boxes.some((other, j) => j > i && box.left < other.box.right && box.right > other.box.left && box.top + 3 < other.box.bottom && box.bottom - 3 > other.box.top))
    .map(({ text }) => text)
})

test('the server HTML holds every band, name and number', async () => {
  const html = await renderOnServer('sankey-chart')
  assert.equal(html.match(/class="band"/g).length, 15)
  assert.match(html, /Oolong/)
  assert.match(html, /<td[^>]*>Spring<\/td>(<!--.*?-->)*<td[^>]*>420<\/td>/)
  assert.doesNotMatch(html, /NaN|undefined| d=""/)
})
test('pointing at a node or a band lights up what is connected', () => withChart({}, async (page) => {
  const heights = await page.$$eval('.node', nodes => nodes.map(node => Number(node.getAttribute('height'))))
  near(heights[0] / heights[1], 680 / 730, 'heights')
  const plot = await page.locator('.plot').boundingBox()
  const nodes = await page.$$eval('.node', all => all.map(node => ({ x: Number(node.getAttribute('x')), y: Number(node.getAttribute('y')), h: Number(node.getAttribute('height')) })))
  const last = Math.max(...nodes.map(node => node.x))
  const top = nodes.filter(node => node.x === last).sort((a, b) => a.y - b.y)
  const tea = top.find(node => Math.abs(node.h / heights[0] - 210 / 680) < 0.001)
  await page.mouse.move(plot.x + tea.x + 5, plot.y + tea.y + tea.h / 2)
  assert.match(await page.textContent('.tip'), /White tea\s*210/)
  // White tea ← Spring ← Mist Terrace and River Garden.
  assert.equal(await page.locator('.band.is-lit').count(), 3)
  assert.equal(await page.locator('.band.is-dimmed').count(), 12)
  assert.equal(await page.locator('.node.is-dimmed').count(), 6)
  await page.mouse.move(plot.x + tea.x - 60, plot.y + tea.y + tea.h / 2)
  assert.match(await page.textContent('.tip'), /Spring → White tea\s*210/)
  assert.equal(await page.locator('.band.is-lit').count(), 3)
  await page.mouse.move(plot.x + 50, plot.y - 80)
  assert.equal(await page.locator('.is-dimmed').count(), 0)
}))
test('the arrow keys go from a step to its flows', () => withChart({}, async (page) => {
  await page.focus('.plot')
  await page.keyboard.press('Home')
  const first = await page.textContent('[aria-live]')
  await page.keyboard.press('ArrowRight')
  assert.match(await page.textContent('[aria-live]'), new RegExp(`^${first.split(',')[0]} → .+, \\d+`))
}))
test('the flows run from left to right', () => withChart({ settings: { duration: 1.5 } }, async (page) => {
  const reach = () => page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.band')].map(band => band.getBBox()).map(box => box.x + box.width)))
  const seen = []
  for (let i = 0; i < 6; i++) {
    seen.push(await reach())
    await page.waitForTimeout(200)
  }
  assert.ok(seen.every((x, i) => i === 0 || x >= seen[i - 1]) && seen[0] < 400, `${seen}`)
  await page.waitForFunction(() => [...document.querySelectorAll('.band')].every(band => band.getAttribute('d').includes('C')))
}))
test('with reduced motion everything is simply there', () => withChart({ reducedMotion: true, settings: { duration: 3 } }, async (page) => {
  assert.equal(await page.locator('.band[d*="C"]').count(), 15)
  await page.click('button:nth-child(2)')
  await page.waitForTimeout(50)
  near(await page.$eval('.node', node => Number(node.getAttribute('height'))) / await page.$eval('.node:nth-of-type(2)', node => Number(node.getAttribute('height'))), 870 / 1210)
}))
test('glides to other data, also while a part is active', () => withChart({}, async (page) => {
  const d = () => page.getAttribute('.band', 'd')
  const before = await d()
  await page.click('button:nth-child(3)')
  await page.waitForTimeout(150)
  const between = await d()
  await page.waitForTimeout(1000)
  const after = await d()
  assert.ok(before !== between && between !== after)
  await page.focus('.plot')
  await page.keyboard.press('End')
  for (const links of [
    [link('mist', 'new', 3)], [], [link('a', 'b', 0)], [link('a', 'b', null)], [link('a', 'b', -4)],
    [link('a', 'b', 4e14), link('a', 'c', 1)], [link('a', 'b', 1), link('a', 'b', 2)],
  ]) {
    await page.evaluate(links => remco.set({ duration: 0, links }), links)
    await page.waitForTimeout(100)
    assert.doesNotMatch(await page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/)
  }
  assert.equal(await page.locator('.band').count(), 2)
  await page.evaluate(() => remco.show(false))
  await page.waitForTimeout(100)
}))
test('a loop gives a warning, not a crash', () => withChart({}, async (page, errors) => {
  await page.evaluate(() => remco.set({ duration: 0, links: [{ from: 'a', to: 'b', value: 1 }, { from: 'b', to: 'a', value: 1 }] }))
  await page.waitForTimeout(100)
  assert.equal(await page.locator('.band').count(), 1)
  assert.equal(errors.length, 1)
  assert.match(errors.pop(), /loops.*b → a/)
}))
test('names never overlap or stick out, also on a phone', () => withChart({ width: 320, height: 740, touch: true }, async (page) => {
  assert.deepEqual(await badNames(page), [])
  assert.equal(await page.locator('.name').count(), 10)
  const long = 'A very long name for one of the many steps'
  const many = Array.from({ length: 40 }, (_, i) => link(`${long} ${i}`, `Step ${i % 7}`, 1 + i * i))
  const deep = Array.from({ length: 7 }, (_, i) => link(`Phase ${i}`, `Phase ${i + 1}`, 10 - i))
  for (const links of [many, deep, [...many, ...Array.from({ length: 7 }, (_, i) => link(`Step ${i}`, 'Everything', 900))]]) {
    await page.evaluate(links => remco.set({ duration: 0, links }), links)
    await page.waitForTimeout(900)
    assert.deepEqual(await badNames(page), [])
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
}))
