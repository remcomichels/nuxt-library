import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

let item
before(async () => {
  item = await openItem('funnel-chart', { width: 760, reducedMotion: true })
  await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
})
after(() => item?.close())

const list = (...values) => values.map((value, i) => ({ label: `Step ${i + 1}`, value }))
async function set(settings, width = 760) {
  await item.page.setViewportSize({ width, height: 900 })
  await item.page.waitForFunction(width => document.querySelector('.plot svg').getAttribute('viewBox').startsWith(`0 0 ${width} `), width)
  await item.page.evaluate(settings => remco.set(settings), settings)
  await item.page.waitForTimeout(60)
  assert.doesNotMatch(await item.page.innerHTML('.remco-chart'), /NaN|undefined|Infinity/)
}
/** Per step: where it begins, and how large it is there and at its end. */
const shapes = (vertical = false) => item.page.$$eval('.step', (paths, vertical) => paths.map((path) => {
  const d = path.getAttribute('d')
  if (!d) return null
  const points = d.match(/-?[\d.]+,-?[\d.]+/g).map(point => point.split(',').map(Number)).map(([x, y]) => vertical ? [y, x] : [x, y])
  const along = points.map(([a]) => a)
  const sizeAt = where => {
    const sides = points.filter(([a]) => a === where).map(([, b]) => b)
    return Math.max(...sides) - Math.min(...sides)
  }
  return { begin: Math.min(...along), end: Math.max(...along), size: sizeAt(Math.min(...along)), out: sizeAt(Math.max(...along)) }
}), vertical)
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.05, `${a} is not ${b}`)

test('the server HTML holds the whole funnel', async () => {
  const html = await renderOnServer('funnel-chart')
  assert.equal(html.match(/class="step"[^>]*d="M|d="M[^"]*"[^>]*class="step"|<path class="step[^>]*d="M/g)?.length, 5)
  assert.match(html, /11,960/)
  assert.match(html, /−6,440 \(−35%\)/)
  assert.doesNotMatch(html, /NaN|undefined/)
})
test('the size is in proportion to the value, both ways, also when a step is larger', async () => {
  for (const direction of ['horizontal', 'vertical']) {
    for (const shape of ['centered', 'flat']) {
      await set({ data: list(1000, 400, 1500, 30), direction, shape })
      const all = await shapes(direction === 'vertical')
      const full = all[2].size
      ;[1000, 400, 1500, 30].forEach((value, i) => near(all[i].size, value / 1500 * full))
      near(all[0].out, all[1].size)
      near(all[1].begin - all[0].end, 2)
    }
  }
})
test('turns vertical when the names do not fit, without overflow', async () => {
  const rows = () => item.page.$$eval('.label', labels => new Set(labels.map(label => label.querySelector('.name').getAttribute('x'))).size)
  await set({ data: list(900, 500, 200, 100) })
  assert.equal(await rows(), 4)
  for (const data of [list(900, 500, 200, 100), Array.from({ length: 14 }, (_, i) => ({ label: `A very long name for step number ${i}`, value: 9_000_000 - i * 500_000 }))]) {
    await set({ data }, 320)
    assert.equal(await rows(), 1)
    const overlaps = await item.page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.label text')].map(text => text.getBoundingClientRect())
      const shape = Math.min(...[...document.querySelectorAll('.step')].map(path => path.getBoundingClientRect().left))
      const hit = boxes.some((a, i) => boxes.some((b, j) => i < j && a.left < b.right && b.left < a.right && a.top + 3 < b.bottom - 3 && b.top + 3 < a.bottom - 3))
      return hit || boxes.some(box => box.left < 0 || box.right > shape)
    })
    assert.equal(overlaps, false)
  }
})
test('the tooltip shows the loss or gain since the previous step', async () => {
  await set({ data: list(1000, 400, 500) })
  const box = await item.page.locator('.plot').boundingBox()
  await item.page.mouse.move(box.x + box.width * 0.5, box.y + 200)
  assert.match(await item.page.textContent('.tip'), /Step 2.*400.*40%.*−60%.*600 lost/s)
  await item.page.mouse.move(box.x + box.width * 0.9, box.y + 200)
  assert.match(await item.page.textContent('.tip'), /Step 3.*500.*50%.*\+25%.*100 more/s)
  await set({ data: list(1000) }) // shorter while a step is active
  await item.page.mouse.move(0, 0)
})
test('the step under the mouse grows across, and nothing else lights up', async () => {
  const steps = () => item.page.$$eval('.step', all => all.map((path) => {
    const { width, height } = path.getBoundingClientRect()
    return { width, height }
  }))
  for (const [direction, along, across, x, y] of [['horizontal', 'width', 'height', 0.5, 203], ['vertical', 'height', 'width', 0.7, 160]]) {
    await set({ data: list(1000, 400, 500), direction })
    await item.page.mouse.move(0, 0)
    await item.page.waitForTimeout(600)
    const before = await steps()
    const shapes = await item.page.locator('.plot path').count()
    const box = await item.page.locator('.plot').boundingBox()
    await item.page.mouse.move(box.x + box.width * x, box.y + y)
    await item.page.waitForTimeout(600)
    const after = await steps()
    assert.ok(Math.abs(after[1][across] - before[1][across] - 16) < 0.5, `${direction} ${before[1][across]} ${after[1][across]}`)
    assert.ok(Math.abs(after[1][along] - before[1][along]) < 0.5)
    assert.deepEqual([after[0], after[2]], [before[0], before[2]])
    assert.equal(await item.page.locator('.plot path').count(), shapes)
  }
  await set({ direction: 'horizontal' })
})
test('only the shape itself reacts to the mouse, not the space around it', async () => {
  await set({ data: list(1000, 400, 500) })
  const box = await item.page.locator('.plot').boundingBox()
  const reacts = async (x, y) => {
    await item.page.mouse.move(box.x + box.width * x, box.y + y)
    await item.page.waitForTimeout(250)
    return await item.page.locator('.tip').count() > 0
  }
  assert.equal(await reacts(0.5, 203), true)
  assert.equal(await reacts(0.5, 100), false, 'above the shape')
  assert.equal(await reacts(0.05, 30), false, 'on the name')
  assert.equal(await reacts(0.05, 100), true, 'the first step is taller')
  assert.equal(await reacts(0.5, 310), false, 'below the shape')
})
test('odd data draws only what is there', async () => {
  await set({ data: [] })
  assert.deepEqual(await shapes(), [])
  await set({ data: list(0, 0, 0) })
  assert.deepEqual(await shapes(), [null, null, null])
  await set({ data: list(100, null, 50, -20) })
  const all = await shapes()
  assert.equal(all[1], null)
  near(all[0].out, all[0].size)
  near(all[3]?.size ?? 0, 0)
  await set({ data: list(null, 20) })
  await set({ data: list(4e15, 1) })
  assert.equal((await shapes())[1].size, 1)
  await set({ data: list(...Array.from({ length: 240 }, (_, i) => 1000 - i * 4)) })
  assert.equal((await shapes()).length, 240)
  await set({ data: list(5, 4, 3), flow: 0, gap: 12 })
  await set({ data: list(5, 4, 3), flow: 100, grid: false })
  assert.equal(await item.page.locator('path.grid').count(), 0)
})
test('flows in from the first step to the last, then unmounts cleanly', async () => {
  const moving = await openItem('funnel-chart', { width: 760 })
  try {
    const drawn = () => moving.page.$$eval('.step', paths => paths.filter(path => path.getAttribute('d')).length)
    assert.equal(await drawn(), 0)
    await moving.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await moving.page.waitForFunction(() => {
      const paths = [...document.querySelectorAll('.step')].map(path => Boolean(path.getAttribute('d')))
      return paths[1] && !paths[4]
    })
    await moving.page.waitForFunction(() => [...document.querySelectorAll('.step')].every(path => path.getAttribute('d')?.includes('C')))
    assert.equal(await moving.page.locator('.label[opacity]').count(), 0)
    await moving.page.click('text=Snow week')
    await moving.page.waitForTimeout(100)
    await moving.page.evaluate(() => remco.show(false))
    await moving.page.waitForTimeout(200)
    assert.deepEqual(moving.errors, [])
  } finally {
    await moving.close()
  }
})
test('no errors along the way', () => assert.deepEqual(item.errors, []))
