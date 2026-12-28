import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

// Clockwise from the top: A is the first half, B a quarter, C and the sliver the rest.
const data = {
  label: 'All',
  children: [
    { label: 'A', children: [{ label: 'A1', value: 40 }, { label: 'A2', children: [{ label: 'Deep', value: 6 }, { label: 'Deeper', value: 4 }] }] },
    { label: 'B', value: 25 },
    { label: 'C', children: [{ label: 'C1', value: 24.9 }, { label: 'Sliver', value: 0.1 }] },
  ],
}
const settings = { data, rings: 2, hole: 40, duration: 0 }

async function withChart(options, run) {
  const item = await openItem('sunburst-chart', { settings, ...options })
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await run(item.page)
    assert.deepEqual(item.errors, [])
    assert.doesNotMatch(await item.page.innerHTML('#app'), /NaN|undefined|Infinity/)
  } finally {
    await item.close()
  }
}
/** The place on the screen at `turn` round the clock and `far` from the middle (1 is the edge). */
async function at(page, turn, far) {
  const box = await page.locator('.plot').boundingBox()
  const radius = Math.min(box.width, box.height) / 2 - 6
  const angle = (turn - 0.25) * Math.PI * 2
  return [box.x + box.width / 2 + Math.cos(angle) * radius * far, box.y + box.height / 2 + Math.sin(angle) * radius * far]
}
async function tipAt(page, turn, far) {
  await page.mouse.move(...await at(page, turn, far))
  await page.waitForTimeout(30)
  return page.evaluate(() => document.querySelector('.tip:not(.tip-leave-active)')?.innerText.replace(/€/g, '').replace(/\s+/g, ' ') ?? '')
}
// The demo adds a euro sign.
const middle = async page => (await page.locator('.middle').textContent()).replace('€', '')
const inMiddle = (page, text) => page.waitForFunction(text => document.querySelector('.middle').textContent.replace('€', '') === text, text)
const set = (page, change) => page.evaluate(settings => remco.set(settings), { ...settings, ...change })

test('the server HTML holds the rings, the labels and all numbers', async () => {
  const html = await renderOnServer('sunburst-chart')
  assert.ok(html.match(/class="shape"/g).length > 20)
  assert.match(html, /<text[^>]*>Camera<\/text>/)
  assert.match(html, /On set \/ Camera \/ Drone \/ Pilot<\/th>.{0,40}<td[^>]*>€1,900</)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})

test('angles match the numbers and children stay inside their parent', () => withChart({}, async (page) => {
  assert.equal(await middle(page), 'All100')
  for (const [turn, far, text] of [
    [0.01, 0.5, /^50 A 50% of All/], [0.49, 0.5, /^50 A /], [0.51, 0.5, /^25 B 25%/], [0.74, 0.5, /^25 B /], [0.76, 0.5, /^25 C /],
    [0.39, 0.85, /^A 40 A1 40%/], [0.41, 0.85, /^A 10 A2 10%/], [0.49, 0.85, /^A 10 A2 /],
    [0.6, 0.85, /^$/], [0.3, 0.2, /^$/], [0.3, 1.1, /^$/],
  ]) assert.match(await tipAt(page, turn, far), text, `at ${turn}, ${far}`)
}))

test('a sliver can be pointed at, walked to and seen', () => withChart({}, async (page) => {
  assert.match(await tipAt(page, 0.9985, 0.85), /Sliver 0\.1%/)
  await page.mouse.move(0, 0)
  await page.focus('.plot')
  await page.keyboard.press('End')
  assert.match(await page.textContent('.tip'), /Sliver/)
  const widths = await page.$$eval('.shape', all => all.map(shape => shape.getBBox().width))
  assert.ok(Math.min(...widths) >= 1)
}))

test('deeper rings get lighter steps of the colour of their parent', () => withChart({}, async (page) => {
  const colors = await page.$$eval('.part', all => all.map(part => part.style.getPropertyValue('--part')))
  assert.match(colors[0], /^var\(--remco-chart-1/)
  assert.match(colors[1], /^color-mix\(in oklab, var\(--remco-chart-1.* 80%, currentcolor\)$/)
  assert.ok(colors.some(color => color.startsWith('var(--remco-chart-3')))
}))

test('a click zooms in smoothly, the middle goes back', () => withChart({}, async (page) => {
  await page.mouse.click(...await at(page, 0.6, 0.5))
  assert.equal(await middle(page), 'All100', 'B has no children')
  const before = await page.locator('.shape').first().getAttribute('d')
  await page.mouse.click(...await at(page, 0.25, 0.5))
  await page.waitForTimeout(250)
  const during = await page.locator('.shape').first().getAttribute('d')
  await inMiddle(page, 'A50')
  await page.waitForTimeout(900)
  const after = await page.locator('.shape').first().getAttribute('d')
  assert.equal(new Set([before, during, after]).size, 3)
  assert.match(await tipAt(page, 0.79, 0.5), /^40 A1 80% of A/)
  assert.match(await tipAt(page, 0.81, 0.5), /^10 A2 20% of A/)
  assert.match(await tipAt(page, 0.9, 0.85), /^A2 6 Deep 12% of A/)
  assert.deepEqual(await page.locator('.path button').allTextContents(), ['All', 'A'])
  await page.mouse.click(...await at(page, 0, 0.1))
  await inMiddle(page, 'All100')
}))

test('Enter, Escape and the path work with the keyboard', () => withChart({}, async (page) => {
  await page.focus('.plot')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await inMiddle(page, 'A50')
  assert.match(await page.textContent('.spoken'), /A, €50/)
  assert.match(await page.textContent('.tip'), /A1/)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await inMiddle(page, 'A210')
  assert.deepEqual(await page.locator('.path button').allTextContents(), ['All', 'A', 'A2'])
  await page.keyboard.press('Escape')
  await inMiddle(page, 'A50')
  assert.match(await page.textContent('.tip'), /A2/, 'goes on from where it was')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-current')), 'location')
  await page.keyboard.press('Escape')
  await inMiddle(page, 'All100')
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'All', 'the focus is not lost')
}))

test('on a phone: a tap zooms in, labels fit and nothing sticks out', () => withChart({ width: 320, height: 700, touch: true }, async (page) => {
  const box = await page.locator('.plot').boundingBox()
  assert.ok(Math.abs(box.height - box.width) < 1)
  await page.touchscreen.tap(...await at(page, 0.6, 0.5))
  await page.waitForFunction(() => /B/.test(document.querySelector('.tip')?.textContent))
  await page.touchscreen.tap(...await at(page, 0.25, 0.5))
  await inMiddle(page, 'A50')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
}))

test('labels never overlap', () => withChart({ settings: { duration: 0 } }, async (page) => {
  const boxes = await page.$$eval('.label', all => all.map((label) => {
    const { left, right, top, bottom } = label.getBoundingClientRect()
    return { text: label.textContent, left, right, top: top + 3, bottom: bottom - 3, turned: label.getAttribute('transform').includes('rotate') }
  }))
  assert.ok(boxes.length > 8)
  const flat = boxes.filter(box => !box.turned)
  for (const [i, a] of flat.entries()) {
    for (const b of flat.slice(i + 1)) assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${a.text} and ${b.text}`)
  }
}))

test('empty, zero, missing, negative, huge and many values', () => withChart({}, async (page) => {
  const leaves = values => ({ label: 'All', children: values.map((value, i) => ({ label: `Part ${i}`, value })) })
  const count = () => page.locator('.part').count()
  for (const [name, value, parts, text] of [
    ['empty', { label: '', children: [] }, 0, null], ['zeros', leaves([0, 0]), 0, 'All0'],
    ['negative and missing', leaves([5, -3, null, 5]), 2, 'All10'], ['one', leaves([7]), 1, 'All7'],
    ['huge', leaves([4e14, 6e14]), 2, null], ['too huge', leaves([1.7e308, 1.7e308]), null, null], ['many', leaves(Array.from({ length: 250 }, (_, i) => i + 1)), 250, 'All31,375'],
    ['long names', { label: 'A very long name for the middle of a chart', children: [{ label: 'Another name that never fits anywhere at all', value: 3 }] }, 1, null],
    ['same names', { label: 'All', children: [{ label: 'X', value: 1 }, { label: 'X', value: 2 }] }, 2, 'All3'],
  ]) {
    await set(page, { data: value })
    await page.waitForTimeout(950)
    if (parts !== null) assert.equal(await count(), parts, name)
    if (text) assert.equal(await middle(page), text, name)
    assert.doesNotMatch(await page.innerHTML('#app'), /NaN|undefined|Infinity/, name)
    const inside = await page.locator('.middle').boundingBox()
    assert.ok(inside.width < 2 * 0.7 * 234, `${name}: the middle fits, ${inside.width}`)
  }
}))

test('new data while zoomed in and active: goes to the closest part that is left', () => withChart({}, async (page) => {
  await page.focus('.plot')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await page.keyboard.press('End')
  await page.waitForTimeout(100)
  await set(page, { data: { label: 'All', children: [{ label: 'A', children: [{ label: 'New', value: 8 }] }, { label: 'B', value: 2 }] } })
  await inMiddle(page, 'A8')
  await set(page, { data: { label: 'All', children: [{ label: 'B', value: 2 }] } })
  await inMiddle(page, 'All2')
  assert.deepEqual(await page.locator('.path button').allTextContents(), ['All'])
}))

test('settings respond, and only as many rings as asked', () => withChart({}, async (page) => {
  assert.equal(await page.locator('.part').count(), 7)
  await set(page, { rings: 1, labels: false, legend: false })
  await page.waitForTimeout(950)
  assert.equal(await page.locator('.part').count(), 3)
  assert.equal(await page.locator('.label').count(), 0)
  assert.equal(await page.locator('.legend').count(), 0)
}))

test('the rings open from the inside out', () => withChart({ settings: { ...settings, duration: 3 } }, async (page) => {
  await page.waitForTimeout(700)
  const early = await page.locator('.part').count()
  const [inner, deep] = await page.$$eval('.shape', all => [all[0], all[1]].map(shape => shape?.getTotalLength() ?? 0))
  assert.ok(early > 0 && inner > deep)
}))

test('with reduced motion zooming is immediate, and unmounting halfway is fine', async () => {
  await withChart({ reducedMotion: true, settings: { ...settings, duration: 2 } }, async (page) => {
    await page.mouse.click(...await at(page, 0.25, 0.5))
    await page.waitForTimeout(60)
    assert.equal(await middle(page), 'A50')
    assert.match(await tipAt(page, 0.79, 0.5), /A1/)
  })
  await withChart({}, async (page) => {
    await page.mouse.click(...await at(page, 0.25, 0.5))
    await page.waitForTimeout(100)
    await page.evaluate(() => remco.show(false))
    await page.waitForTimeout(200)
  })
})
