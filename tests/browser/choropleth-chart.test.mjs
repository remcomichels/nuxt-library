import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

// Websites import '../_shared/world' without .ts, which Node itself doesn't understand.
registerHooks({ resolve: (specifier, context, next) => next(specifier.endsWith('/world') ? `${specifier}.ts` : specifier, context) })
const { countryAt, drawMap, ratioOf } = await import('../../library/choropleth-chart/map.ts')
const { BORDERS, COUNTRIES } = await import('../../library/_shared/world.ts')

const NAME = 'choropleth-chart'
const REGIONS = ['world', 'europe', 'asia', 'africa', 'north-america', 'south-america', 'oceania']
const areaOf = ring => ring.reduce((sum, [x, y], i) => sum + ring.at(i - 1)[0] * y - x * ring.at(i - 1)[1], 0) / 2
const areaOfCountry = shape => shape.rings.reduce((sum, ring) => sum + areaOf(ring), 0)

test('the map data is small, complete and has unique codes', () => {
  assert.ok(statSync(join(import.meta.dirname, '../../library/_shared/world.ts')).size < 60_000)
  assert.equal(new Set(COUNTRIES.map(country => country.code)).size, COUNTRIES.length)
  assert.ok(COUNTRIES.length > 170 && !COUNTRIES.some(country => country.code === 'ATA'))
  for (const { code, regions, rings } of COUNTRIES) {
    assert.match(code, /^[A-Z]{3}$/)
    assert.match(regions, /^[EAFNSO]+$/)
    for (const ring of rings) {
      // Every border begins where the one before it ends.
      const ends = ring.map(n => n < 0 ? [...BORDERS[~n]].reverse() : BORDERS[n]).map(line => [line[0], line.at(-1)])
      ends.forEach(([start], i) => assert.deepEqual(start, ends.at(i - 1)[1], code))
    }
  }
})

test('places and sizes match the real world', () => {
  const shapes = drawMap('world', 1000, 1000 / ratioOf('world'), 0)
  const get = code => shapes.find(shape => shape.code === code)
  // Real areas in millions of km²: Brazil 8.5, Australia 7.7, DR Congo 2.34, Greenland 2.17.
  for (const [a, b, ratio] of [['BRA', 'AUS', 1.106], ['BRA', 'COD', 3.63], ['AUS', 'GRL', 3.55]]) {
    const found = areaOfCountry(get(a)) / areaOfCountry(get(b))
    assert.ok(Math.abs(found / ratio - 1) < 0.05, `${a}/${b}: ${found}`)
  }
  assert.ok(get('USA').x < get('NLD').x && get('NLD').x < get('JPN').x)
  assert.ok(get('NOR').y < get('ITA').y && get('ITA').y < get('ZAF').y)
})

test('every region fits its picture and points at its own countries', () => {
  for (const region of REGIONS) {
    for (const [width, height] of [[700, 700 / ratioOf(region)], [1200, 300], [280, 280 / ratioOf(region)]]) {
      const shapes = drawMap(region, width, height, 1)
      for (const shape of shapes) {
        assert.doesNotMatch(shape.d, /NaN|undefined|Infinity|e-/)
        if (region !== 'world') assert.ok(shape.box[0] > -3 && shape.box[2] < width + 3 && shape.box[1] > -3 && shape.box[3] < height + 3, `${region} ${shape.code}`)
      }
      assert.ok(shapes.filter(shape => shape.inside).length > 5, region)
    }
  }
})

test('there is real empty space between neighbours', () => {
  const [tight, loose] = [0, 3].map(gap => drawMap('europe', 700, 600, gap).find(shape => shape.code === 'DEU'))
  assert.ok(Math.abs((tight.box[2] - tight.box[0]) - (loose.box[2] - loose.box[0]) - 3) < 1.6)
  assert.ok(areaOfCountry(loose) < areaOfCountry(tight))
})

test('the hole in South Africa is Lesotho', () => {
  const shapes = drawMap('africa', 700, 700, 1)
  const lesotho = shapes.find(shape => shape.code === 'LSO')
  assert.equal(countryAt(shapes, lesotho.x, lesotho.y).code, 'LSO')
})

test('tiny countries can be pointed at, and the open sea is nothing', () => {
  // Even on the smallest phone there is a place to point at for every country.
  const small = drawMap('world', 320, 320 / ratioOf('world'), 1)
  const found = new Set()
  for (let x = 0; x < 320; x += 0.5) for (let y = 0; y < 150; y += 0.5) found.add(countryAt(small, x, y)?.code)
  assert.deepEqual(COUNTRIES.map(country => country.code).filter(code => !found.has(code)), [])
  const shapes = drawMap('world', 700, 700 / ratioOf('world'), 1)
  // The tooltip points at the middle, which is inside the country, also for a crescent.
  const large = drawMap('world', 1400, 1400 / ratioOf('world'), 1)
  for (const code of ['LUX', 'FJI', 'TTO', 'BRN', 'NLD', 'USA', 'VNM', 'HRV']) {
    const { x, y } = large.find(shape => shape.code === code)
    assert.equal(countryAt(large, x, y)?.code, code)
  }
  const fiji = shapes.find(shape => shape.code === 'FJI')
  assert.equal(countryAt(shapes, fiji.x - 9, fiji.y + 4).code, 'FJI')
  assert.equal(countryAt(shapes, 270, 250), null) // the south of the Atlantic
})

test('the server HTML holds the whole map and its numbers', async () => {
  const html = await renderOnServer(NAME)
  assert.ok(html.length < 130_000, `${html.length}`)
  assert.match(html, /data-country="NLD"/)
  assert.match(html, /<th[^>]*>Netherlands<\/th>(?:<!--.*?-->)*<td[^>]*>960<\/td>/)
  assert.match(html, /class="[^"]*is-done/)
  assert.doesNotMatch(html, /NaN|undefined|Infinity/)
})

let item
before(async () => {
  item = await openItem(NAME, { width: 720, settings: { duration: 0 } })
  await item.page.evaluate(() => document.querySelector('main').scrollIntoView({ block: 'center' }))
})
after(() => item?.close())
const set = async (settings) => {
  await item.page.evaluate(value => remco.set({ duration: 0, ...value }), settings)
  await item.page.waitForTimeout(60)
}
const fills = () => item.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.country')].map(path => [path.dataset.country, path.style.fill])))
const labels = () => item.page.evaluate(() => [...document.querySelectorAll('.scale text')].map(text => text.textContent))
const steps = () => item.page.locator('.step').count()
const clean = async () => assert.doesNotMatch(await item.page.innerHTML('main'), /NaN|undefined|Infinity/)

test('a colour per step, and no data is different', async () => {
  await set({ data: [{ country: 'NLD', value: 0 }, { country: 'bel', value: 19 }, { country: 'FRA', value: 21 }, { country: 'DEU', value: 100 }, { country: 'ESP', value: null }] })
  const fill = await fills()
  assert.deepEqual(await labels(), ['0', '20', '40', '60', '80', '100', 'No data'])
  assert.equal(fill.NLD, fill.BEL)
  assert.notEqual(fill.BEL, fill.FRA)
  assert.notEqual(fill.FRA, fill.DEU)
  assert.equal(fill.ESP, fill.PRT)
  assert.notEqual(fill.ESP, fill.NLD)
})

test('strange data never breaks the map', async () => {
  const cases = [
    [[], 0], [[['NLD', null]], 0], [[['NLD', 5]], 5], [[['NLD', 0], ['BEL', 0]], 5],
    [[['NLD', -80], ['BEL', 40]], 5], [[['NLD', -8], ['BEL', -3]], 5], [[['NLD', 3e15], ['BEL', 1]], 5], [[['NLD', 0.0001], ['BEL', 0.0004]], 5],
  ]
  for (const split of ['even', 'count']) {
    for (const [rows, expected] of cases) {
      await set({ split, data: rows.map(([country, value]) => ({ country, value })) })
      if (split === 'even') assert.equal(await steps(), expected, JSON.stringify(rows))
      await clean()
    }
  }
  await set({ data: [{ country: 'SGP', value: 9, label: 'Singapore' }, { country: 'NLD', value: 3, label: 'Nederland' }] })
  assert.match(await item.page.textContent('table'), /Nederland3.*Singapore9/)
})

test('count puts about as many countries in every step', async () => {
  const data = COUNTRIES.slice(0, 100).map(({ code }, i) => ({ country: code, value: Math.round(1.1 ** i) }))
  await set({ data, steps: 4, split: 'count' })
  const fill = await fills()
  const perStep = Object.values(Object.groupBy(data, row => fill[row.country])).map(list => list.length)
  assert.equal(perStep.length, 4)
  assert.ok(Math.min(...perStep) >= 20, perStep.join())
})

test('the tooltip shows the country under the mouse, and the scale points at its value', async () => {
  await set({ data: [{ country: 'BRA', value: 50 }, { country: 'AUS', value: 100 }, { country: 'ARG', value: 0 }] })
  const { page } = item
  const over = async (code) => {
    const box = await page.locator(`[data-country=${code}]`).boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.waitForTimeout(60)
    return page.textContent('.tip')
  }
  assert.match(await over('BRA'), /Brazil.*50/s)
  assert.equal(await page.evaluate(() => document.querySelector('.pointer').style.transform), 'translateX(150px)')
  assert.match(await over('MNG'), /Mongolia.*No data/s)
  // Another order and a shorter list: still the same country.
  await over('BRA')
  await set({ data: [{ country: 'BRA', value: 7 }] })
  assert.match(await page.textContent('.tip'), /Brazil.*7/s)
  await page.mouse.move(5, 5)
})

test('the arrow keys go from high to low', async () => {
  await set({ data: [{ country: 'BRA', value: 50 }, { country: 'AUS', value: 100 }, { country: 'ARG', value: 0 }] })
  const { page } = item
  await page.focus('.plot')
  await page.keyboard.press('ArrowRight')
  assert.match(await page.textContent('[aria-live]'), /Australia, 100/)
  await page.keyboard.press('End')
  assert.match(await page.textContent('[aria-live]'), /Argentina, 0/)
  await page.keyboard.press('Escape')
})

test('pointing at the scale shows the countries with that colour', async () => {
  const { page } = item
  await page.locator('.step').last().hover()
  assert.equal(await page.locator('[data-country=AUS].is-dimmed').count(), 0)
  assert.equal(await page.locator('[data-country=ARG].is-dimmed').count(), 1)
  await page.mouse.move(5, 5)
  await page.waitForFunction(() => !document.querySelector('.is-dimmed'))
})

test('a region zooms in, keeps its colours and is as high as it needs', async () => {
  const data = [{ country: 'NLD', value: 40 }, { country: 'USA', value: 100 }]
  await set({ data })
  const world = await item.page.locator('.plot').boundingBox()
  const { NLD } = await fills()
  await set({ data, region: 'europe', height: 600 })
  assert.equal((await fills()).NLD, NLD)
  assert.equal(await item.page.locator('[data-country=USA]').count(), 0)
  assert.equal(await item.page.locator('[data-country=DZA].is-around').count(), 1)
  const europe = await item.page.locator('.plot').boundingBox()
  assert.equal(Math.round(world.height), Math.round(720 / ratioOf('world') + 48))
  assert.ok(europe.height > world.height && europe.height <= 600 && europe.width === 720)
  assert.deepEqual(item.errors, [])
})

test('the scale fits on a small phone', async () => {
  await item.page.setViewportSize({ width: 320, height: 700 })
  await set({ data: [{ country: 'NLD', value: 120_000 }, { country: 'USA', value: 990_000 }], steps: 6 })
  await item.page.waitForTimeout(200)
  const boxes = await item.page.evaluate(() => [...document.querySelectorAll('.scale text')].map((text) => { const { left, right } = text.getBoundingClientRect(); return [left, right] }))
  boxes.forEach(([left, right], i) => assert.ok(left >= -0.5 && right <= 320.5 && (i === 0 || left > boxes[i - 1][1]), JSON.stringify(boxes)))
  assert.deepEqual(item.errors, [])
})

test('the ripple starts at the highest value; unmounting halfway is clean', async () => {
  const { page, errors, close } = await openItem(NAME, { settings: { duration: 3 } })
  try {
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.country')).opacity), '0')
    await page.evaluate(() => document.querySelector('main').scrollIntoView({ block: 'center' }))
    await page.waitForFunction(() => document.querySelector('.map.is-playing'))
    await page.waitForTimeout(700)
    const [first, last] = await page.evaluate(() => ['NLD', 'NZL'].map(code => Number(getComputedStyle(document.querySelector(`[data-country=${code}]`)).opacity)))
    assert.ok(first > 0.5 && last === 0, `${first} ${last}`)
    await page.evaluate(() => remco.show(false))
    await page.waitForTimeout(200)
    assert.deepEqual(errors, [])
  } finally {
    await close()
  }
})

test('with reduced motion the map is simply there', async () => {
  const { page, errors, close } = await openItem(NAME, { reducedMotion: true })
  try {
    assert.equal(await page.getAttribute('.map', 'class'), 'map is-done')
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.country')).transitionDuration), '0s')
    assert.deepEqual(errors, [])
  } finally {
    await close()
  }
})
