import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

// Node wants '.ts' behind an import, the library leaves it out.
registerHooks({ resolve: (name, context, next) => next(/^\.\/\w+$/.test(name) && context.parentURL?.includes('/treemap-chart/') ? `${name}.ts` : name, context) })
const { listParts } = await import('../../library/treemap-chart/tree.ts')
const { boxOf, boxPolygon, contains, distance, isCircle, measure, morph, shapePath, within } = await import('../../library/treemap-chart/polygon.ts')
const { squares } = await import('../../library/treemap-chart/squares.ts')
const { cells } = await import('../../library/treemap-chart/cells.ts')
const { bubbles } = await import('../../library/treemap-chart/bubbles.ts')
const { buildScene, sceneAt, startGlide } = await import('../../library/treemap-chart/scene.ts')

const BOX = { x: 0, y: 0, width: 640, height: 420 }
const SIZES = {
  one: [5], two: [9, 1], equal: Array(12).fill(3), mixed: [34, 21, 13, 8, 5, 3, 2, 1, 1], skewed: [1000, 30, 2, 1, 1],
  many: Array.from({ length: 120 }, (_, i) => 1 + (i * 37) % 60),
}
const area = shape => measure(shape).area
/** The area that two convex shapes share. */
const overlap = (a, b) => area(within(a, b))

for (const [name, make] of [['squares', sizes => squares(sizes, BOX).map(boxPolygon)], ['cells', sizes => cells(sizes, boxPolygon(BOX)).cells]]) {
  test(`${name}: areas match the numbers, nothing overlaps, everything stays inside`, () => {
    for (const [kind, sizes] of Object.entries(SIZES)) {
      const shapes = make(sizes)
      const sum = sizes.reduce((a, b) => a + b)
      shapes.forEach((shape, i) => {
        const goal = sizes[i] / sum * 640 * 420
        assert.ok(Math.abs(area(shape) - goal) < goal * 0.02, `${kind} ${i}: ${area(shape)} is not ${goal}`)
        for (const { x, y } of shape) assert.ok(x > -0.01 && x < 640.01 && y > -0.01 && y < 420.01, `${kind} ${i} sticks out`)
        for (const other of shapes.slice(i + 1)) assert.ok(overlap(shape, other) < 0.1, `${kind} ${i} overlaps`)
      })
    }
  })
}

test('squares are close to square', () => {
  const ratios = squares(SIZES.mixed, BOX).map(({ width, height }) => Math.max(width / height, height / width))
  assert.ok(Math.max(...ratios) < 3, `${ratios}`)
})

test('squares keep their order when the numbers change, unless they get thin', () => {
  const ranks = [50, 40, 10]
  assert.equal(squares([40, 50, 10], BOX, ranks)[0].x, 0)
  assert.ok(squares([40, 50, 10], BOX)[0].x > 0)
  for (const box of squares([1, 1, 1000], BOX, [3, 2, 1])) assert.ok(box.width > 0 && box.height > 0)
})

test('cells also work inside another cell, and are the same every time', () => {
  const outer = cells([3, 2, 1], boxPolygon(BOX)).cells[0]
  const inner = cells([5, 4, 3, 2], outer).cells
  assert.ok(Math.abs(inner.reduce((sum, cell) => sum + area(cell), 0) - area(outer)) < 1)
  assert.deepEqual(cells([5, 4, 3, 2], outer).cells, inner)
})

test('cells are fast', () => {
  cells(SIZES.mixed, boxPolygon(BOX))
  const begin = performance.now()
  for (let i = 0; i < 6; i++) cells(SIZES.mixed, boxPolygon(BOX))
  const small = performance.now() - begin
  cells(Array.from({ length: 250 }, (_, i) => i + 1), boxPolygon(BOX))
  const large = performance.now() - begin - small
  assert.ok(small < 150 && large < 1500, `${small} and ${large} ms`)
})

test('bubbles: areas match, circles never overlap and stay in their parent', () => {
  const leaf = size => ({ size, inside: [] })
  const flat = bubbles(SIZES.many.map(leaf), BOX, 3)
  const group = sizes => ({ size: 0, inside: sizes.map(leaf) })
  const nested = bubbles([group([34, 21, 13]), group([8, 5, 3, 2]), leaf(20), group([4])], BOX, 3)
  const leaves = (list, sizes) => list.flatMap((bubble, i) => bubble.inside.length > 0 ? leaves(bubble.inside, sizes[i]) : [bubble.r ** 2 / sizes[i]])
  for (const ratios of [leaves(flat, SIZES.many), leaves(nested, [[34, 21, 13], [8, 5, 3, 2], 20, [4]])]) {
    assert.ok(Math.max(...ratios) / Math.min(...ratios) < 1.001, 'one scale everywhere')
  }
  const check = (list, parent) => list.forEach((circle, i) => {
    if (parent) assert.ok(distance(circle, parent) + circle.r < parent.r - 1)
    else assert.ok(circle.x - circle.r > -0.01 && circle.x + circle.r < 640.01 && circle.y - circle.r > -0.01 && circle.y + circle.r < 420.01)
    for (const other of list.slice(i + 1)) assert.ok(distance(circle, other) > circle.r + other.r + 1.5)
    check(circle.inside, circle)
  })
  check(flat)
  check(nested)
  const filled = flat.reduce((sum, { r }) => sum + Math.PI * r * r, 0) / (640 * 420)
  assert.ok(filled > 0.6, `only ${filled} is filled`)
})

test('halfway between two shapes is a convex shape in between', () => {
  const [square, wide] = [boxPolygon({ x: 0, y: 0, width: 10, height: 10 }), boxPolygon({ x: 20, y: 0, width: 30, height: 10 })]
  assert.deepEqual(boxOf(morph(square, wide, 0.5)), { x: 10, y: 0, width: 20, height: 10 })
  assert.equal(morph(square, wide, 0.5).length, 4)
  const mixed = morph({ x: 5, y: 5, r: 5 }, square, 0.5)
  assert.ok(area(mixed) > 78 && area(mixed) < 100)
  assert.ok(contains(mixed, measure(mixed).centre))
  assert.match(shapePath(square, 2), /^M2,0L8,0A2,2 0 0 1 10,2L10,8A/)
  assert.equal(shapePath([], 3), '')
})

const tree = (a, b, c) => ({ label: 'All', children: [
  { label: 'A', children: a.map(([label, value]) => ({ label, value })) }, { label: 'B', children: b.map(([label, value]) => ({ label, value })) }, { label: 'C', value: c },
] })
const before = tree([['A1', 30], ['A2', 20]], [['B1', 15], ['B2', 10], ['B3', 5]], 20)
const after = tree([['A1', 10], ['A3', 20]], [['B1', 35], ['B2', 10], ['B3', 9]], 5)
const sceneOf = (data, layout, at = 0, levels = 2) => buildScene({ view: listParts(data)[at], levels, layout, width: 640, height: 420, gap: 4 })

test('while cells glide to new numbers they never overlap or leave holes', () => {
  const glide = startGlide(sceneOf(before, 'cells'), sceneOf(after, 'cells'))
  for (const t of [0.05, 0.3, 0.6, 0.9]) {
    const tiles = [...sceneAt(glide, t).places.values()].filter(place => place.alpha > 0 && place.shape.length > 2)
    const total = tiles.reduce((sum, tile) => sum + area(tile.shape), 0)
    assert.ok(Math.abs(total - 648 * 428) < 30, `${total} at ${t}`)
    for (const [i, tile] of tiles.entries()) for (const other of tiles.slice(i + 1)) assert.ok(overlap(tile.shape, other.shape) < 0.1)
  }
})

test('every layout can turn into every other one, and zoom, also halfway', () => {
  const scenes = ['squares', 'cells', 'bubbles'].flatMap(layout => [[before, 0], [after, 0], [before, 1], [before, 0, 1]].map(([data, at, levels]) => sceneOf(data, layout, at, levels)))
  for (const from of scenes) {
    for (const to of scenes) {
      const halfway = sceneAt(startGlide(from, to), 0.4)
      for (const scene of [halfway, sceneAt(startGlide(halfway, from), 0.7)]) {
        for (const { shape, alpha } of scene.places.values()) {
          const numbers = isCircle(shape) ? [shape.x, shape.y, shape.r, alpha] : [alpha, ...shape.flatMap(({ x, y }) => [x, y])]
          assert.ok(numbers.every(Number.isFinite))
        }
      }
    }
  }
})

test('a parent that is larger than its children keeps the rest empty', () => {
  const parts = listParts({ label: 'All', value: 100, children: [{ label: 'A', value: 25 }, { label: 'B', children: [{ label: 'B1', value: 25 }] }] })
  assert.deepEqual(parts.map(part => part.value), [100, 25, 25, 25])
  const { places } = buildScene({ view: parts[0], levels: 1, layout: 'squares', width: 100, height: 100, gap: 0 })
  const drawn = [...places.values()].filter(place => place.isTile)
  assert.equal(drawn.length, 2)
  assert.ok(Math.abs(area(drawn[0].shape) - 2500) < 1)
})

const settings = { data: before, duration: 0, gap: 0, zoom: true, format: undefined }
async function withChart(options, run) {
  const item = await openItem('treemap-chart', { width: 800, settings, ...options })
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await run(item.page)
    assert.deepEqual(item.errors, [])
    assert.doesNotMatch(await item.page.innerHTML('#app'), /NaN|undefined|Infinity/)
  } finally {
    await item.close()
  }
}
const set = async (page, change, wait = 950) => {
  await page.evaluate(next => remco.set(next), { ...settings, ...change })
  await page.waitForTimeout(wait)
}
/** The middle of the tile with this name, on the screen. */
async function middleOf(page, name) {
  const box = await page.locator('.is-tile', { hasText: name }).first().locator('.shape').boundingBox()
  return [box.x + box.width / 2, box.y + box.height / 2]
}
const tip = page => page.evaluate(() => document.querySelector('.tip:not(.tip-leave-active)')?.innerText.replace(/\s+/g, ' ') ?? '')
const crumbs = page => page.locator('.path button').allTextContents()
const tiles = page => page.locator('.is-tile .shape').count()

test('the server HTML holds the tiles, the names and all numbers', async () => {
  const html = await renderOnServer('treemap-chart')
  assert.ok(html.match(/class="shape"/g).length >= 14)
  assert.match(html, /<tspan[^>]*>Sleep<\/tspan>/)
  assert.match(html, /Lamp \/ Night watch \/ First watch<\/th>.{0,40}<td[^>]*>210 h</)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})

test('drawn areas match the numbers, and pointing shows them', () => withChart({}, async (page) => {
  const sizes = await page.$$eval('.is-tile .shape', all => all.map((path) => {
    const { width, height } = path.getBBox()
    return width * height
  }))
  const total = sizes.reduce((a, b) => a + b)
  assert.deepEqual(sizes.map(one => Math.round(one / total * 100)), [30, 20, 15, 10, 5, 20])
  await page.mouse.move(...await middleOf(page, 'B1'))
  await page.waitForTimeout(80)
  assert.match(await tip(page), /^B 15 h B1 15% of All/)
  assert.equal(await page.locator('.is-near').count(), 2)
  assert.equal(await page.locator('.is-dimmed').count(), 3)
}))

for (const layout of ['squares', 'cells', 'bubbles']) {
  test(`${layout}: a click opens a part, the path goes back`, () => withChart({ settings: { ...settings, layout } }, async (page) => {
    const at = await middleOf(page, 'A1')
    await page.mouse.click(...at)
    await page.waitForTimeout(950)
    assert.deepEqual(await crumbs(page), ['All', 'A'])
    assert.equal(await page.textContent('.total'), '50 h')
    assert.equal(await tiles(page), 2)
    await page.mouse.click(...await middleOf(page, 'A2'))
    assert.deepEqual(await crumbs(page), ['All', 'A'], 'A2 has nothing inside')
    await page.click('.path button')
    await page.waitForTimeout(950)
    assert.equal(await tiles(page), 6)
    await page.mouse.click(...await middleOf(page, 'C'))
    assert.deepEqual(await crumbs(page), ['All'])
  }))

  test(`${layout}: names stay inside their part and never overlap`, () => withChart({ width: 340, settings: { layout, duration: 0, levels: 3 } }, async (page) => {
    const inside = await page.$$eval('.is-tile', all => all.filter(tile => tile.querySelector('text')).map((tile) => {
      const [shape, text] = [tile.querySelector('.shape').getBoundingClientRect(), tile.querySelector('text').getBoundingClientRect()]
      return text.left >= shape.left && text.right <= shape.right && text.top >= shape.top - 1 && text.bottom <= shape.bottom + 1
    }))
    assert.ok(inside.length >= 1 && inside.every(Boolean), `${inside}`)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 340)
  }))
}

test('Enter, Escape and the path work with the keyboard', () => withChart({ settings: { ...settings, levels: 1 } }, async (page) => {
  await page.focus('.plot')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(950)
  assert.deepEqual(await crumbs(page), ['All', 'A'])
  assert.match(await page.textContent('.spoken'), /A, 50/)
  assert.match(await tip(page), /A1/)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)
  assert.deepEqual(await crumbs(page), ['All'])
  assert.match(await tip(page), /^50 h A/, 'goes on from where it was')
  await page.keyboard.press('Enter')
  await page.focus('.path li:last-child button')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'All', 'the focus is not lost')
}))

test('without zoom nothing opens and there is no path', () => withChart({ settings: { ...settings, zoom: false } }, async (page) => {
  await page.mouse.click(...await middleOf(page, 'A1'))
  await page.waitForTimeout(100)
  assert.equal(await page.locator('.path').isVisible(), false)
  assert.equal(await tiles(page), 6)
}))

test('on a phone a tap shows the number or opens the part', () => withChart({ width: 340, height: 700, touch: true }, async (page) => {
  await page.touchscreen.tap(...await middleOf(page, 'C'))
  await page.waitForFunction(() => /C/.test(document.querySelector('.tip')?.textContent))
  await page.touchscreen.tap(...await middleOf(page, 'A1'))
  await page.waitForTimeout(950)
  assert.deepEqual(await crumbs(page), ['All', 'A'])
}))

for (const reducedMotion of [true, false]) test(`odd data gives no errors in any layout, ${reducedMotion ? 'at once' : 'also while gliding'}`, () => withChart({ reducedMotion }, async (page) => {
  const leaves = values => ({ label: 'All', children: values.map((value, i) => ({ label: `Part ${i}`, value })) })
  for (const layout of ['squares', 'cells', 'bubbles']) {
    for (const [name, data, count] of [
      ['empty', { label: '', children: [] }, 0], ['zeros', leaves([0, 0]), 0], ['negative and missing', leaves([5, -3, null, 5]), 2], ['one', leaves([7]), 1],
      ['one part without children', { label: 'All', value: 3 }, 1], ['equal', leaves([4, 4, 4, 4]), 4], ['huge', leaves([4e14, 6e14, 1]), 3], ['too huge', leaves([1.7e308, 1.7e308]), 2],
      ['many', leaves(Array.from({ length: 200 }, (_, i) => i + 1)), 200], ['same names', { label: 'All', children: [{ label: 'X', value: 1 }, { label: 'X', value: 2 }] }, 2],
    ]) {
      await set(page, { data, layout, colorBy: count === 4 ? 'value' : 'branch' }, 90)
      assert.doesNotMatch(await page.innerHTML('#app'), /NaN|undefined|Infinity/, name)
      if (!reducedMotion) continue
      assert.equal(await tiles(page), count, `${layout}: ${name}`)
      assert.equal(await page.locator('.empty').count(), count === 0 ? 1 : 0)
    }
  }
}))

test('new data while zoomed in and active: goes to the closest part that is left', () => withChart({}, async (page) => {
  await page.focus('.plot')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await page.keyboard.press('End')
  await page.waitForTimeout(100)
  await set(page, { data: after })
  assert.deepEqual(await crumbs(page), ['All', 'A'])
  await set(page, { data: { label: 'All', children: [{ label: 'B', value: 2 }] } })
  assert.deepEqual(await crumbs(page), ['All'])
}))

test('settings respond', () => withChart({}, async (page) => {
  await set(page, { colorBy: 'value' })
  assert.equal((await page.locator('.key').innerText()).replace(/[h\s]+/g, ' ').trim(), '5 30')
  await set(page, { legend: false, labels: false, outline: true, levels: 1 })
  assert.equal(await tiles(page), 3)
  for (const part of ['.legend', '.label', '.key']) assert.equal(await page.locator(part).count(), 0)
  assert.equal(await page.locator('.is-outline').count(), 1)
  await set(page, { loading: true })
  assert.equal(await page.locator('.loading').count(), 1)
}))

test('branches come in one after another, then their parts', () => withChart({ settings: { ...settings, duration: 4 } }, async (page) => {
  await page.waitForFunction(() => document.querySelectorAll('.part').length > 0)
  const early = await tiles(page)
  await page.waitForTimeout(4300)
  assert.ok(early < 6)
  assert.equal(await tiles(page), 6)
}))

test('with reduced motion zooming is immediate, and unmounting halfway is fine', async () => {
  await withChart({ reducedMotion: true, settings: { ...settings, duration: 2 } }, async (page) => {
    await page.mouse.click(...await middleOf(page, 'A1'))
    await page.waitForTimeout(60)
    assert.equal(await tiles(page), 2)
  })
  await withChart({}, async (page) => {
    await page.mouse.click(...await middleOf(page, 'A1'))
    await page.waitForTimeout(100)
    await page.evaluate(() => remco.show(false))
    await page.waitForTimeout(200)
  })
})

test('takes over the server HTML without differences', async () => {
  const { errors, close } = await openItem('treemap-chart', { hydrate: true })
  await close()
  assert.deepEqual(errors, [])
})
