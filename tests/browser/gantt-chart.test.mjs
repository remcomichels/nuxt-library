import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

// The files import each other without .ts, as in a website.
registerHooks({ resolve: (name, context, next) => next(/library\/gantt-chart\/\w+\.ts$/.test(context.parentURL ?? '') && /^\.\/\w+$/.test(name) ? `${name}.ts` : name, context) })
const { dayOf, dateOf, startOf, addTo, isoOf } = await import('../../library/gantt-chart/dates.ts')
const { readTasks, waitsFor, pickScale, frameOf, ticksOf } = await import('../../library/gantt-chart/plan.ts')
const { routeOf, roundPath } = await import('../../library/gantt-chart/routes.ts')

// --- Dates -------------------------------------------------------------------
test('a date text becomes a day number and back, also around leap years', () => {
  for (const text of ['1970-01-01', '2024-02-29', '2027-12-31', '2000-02-29', '1899-03-01', '0050-06-01']) assert.equal(isoOf(dayOf(text)), text)
  assert.equal(dayOf('2028-03-01') - dayOf('2028-02-01'), 29)
  assert.equal(dayOf('2027-03-01') - dayOf('2027-02-01'), 28)
  assert.equal(dayOf('2100-03-01') - dayOf('2100-02-01'), 28, '2100 is not a leap year')
  assert.equal(dayOf('2027-03-29') - dayOf('2027-03-27'), 2, 'summer time changes nothing')
  assert.equal(dayOf('2027-03-01T23:30:00+02:00'), dayOf('2027-03-01'), 'the time does not count')
  for (const wrong of ['2027-02-29', '2027-13-01', '2027-00-10', 'soon', '', null, undefined, 20270301]) assert.ok(Number.isNaN(dayOf(wrong)), String(wrong))
})
test('weeks start on Monday, months and years on their first day', () => {
  assert.equal(dateOf(dayOf('2027-03-01')).weekday, 0, 'a Monday')
  assert.equal(dateOf(dayOf('1969-12-28')).weekday, 6, 'a Sunday before 1970')
  assert.equal(isoOf(startOf(dayOf('2027-03-07'), 'week')), '2027-03-01')
  assert.equal(isoOf(startOf(dayOf('2027-01-01'), 'week')), '2026-12-28')
  assert.equal(isoOf(startOf(dayOf('2028-02-29'), 'month')), '2028-02-01')
  assert.equal(isoOf(addTo(dayOf('2027-11-01'), 'month', 3)), '2028-02-01')
  assert.equal(isoOf(addTo(dayOf('2027-01-01'), 'month', -1)), '2026-12-01')
  assert.equal(isoOf(addTo(dayOf('2027-12-27'), 'week', 1)), '2028-01-03')
})

// --- The plan ----------------------------------------------------------------
test('tasks: the last day counts, names and ids both work, and odd rows survive', () => {
  const [a, b, c, d, e, f] = readTasks([
    { name: 'A', id: 'first', from: '2027-03-01', to: '2027-03-05', progress: 140, deadline: '2027-03-04' },
    { name: 'B', from: '2027-03-10', to: '2027-03-06', after: ['first', 'B', 'nobody'] },
    { name: 'C', from: '2027-03-12', milestone: true, after: 'B' },
    { name: 'D', from: null, to: null, progress: null },
    { name: 'E', from: '2027-03-02' },
    { from: 'later' },
  ])
  assert.equal(a.end - a.start, 5)
  assert.equal(a.progress, 100)
  assert.equal(a.late, 1)
  assert.equal(b.end - b.start, 5, 'turned around')
  assert.deepEqual(b.after, [0], 'not itself, and nobody unknown')
  assert.equal(c.start, c.end)
  assert.deepEqual(c.after, [1])
  assert.ok(Number.isNaN(d.start) && Number.isNaN(d.progress))
  assert.equal(e.end - e.start, 1)
  assert.equal(f.name, '')
  assert.deepEqual(readTasks([]), [])
})
test('a task lights up everything it waits for, also in a circle', () => {
  const rows = [{ after: [2] }, { after: [0] }, { after: [1] }, { after: [] }]
  assert.deepEqual([...waitsFor(rows, 1)].sort(), [0, 1, 2])
  assert.deepEqual([...waitsFor(rows, 3)], [3])
})
test('the scale fits the length of the plan and never gets absurdly wide', () => {
  assert.equal(pickScale('auto', 14), 'day')
  assert.equal(pickScale('auto', 100), 'week')
  assert.equal(pickScale('auto', 500), 'month')
  assert.equal(pickScale('day', 100), 'day')
  assert.equal(pickScale('day', 90_000), 'month')
  assert.equal(isoOf(frameOf(dayOf('2027-03-10'), dayOf('2027-05-03'), 'month').from), '2027-03-01')
  assert.equal(isoOf(frameOf(dayOf('2027-03-10'), dayOf('2027-05-03'), 'month').to), '2027-06-01')
})
test('ticks: weeks with their months, months with their years, and few enough', () => {
  const ticks = (from, to, scale, perDay) => ticksOf({ from: dayOf(from), to: dayOf(to) }, scale, perDay)
  const week = ticks('2027-03-01', '2027-04-12', 'week', 10)
  assert.deepEqual(week.small.map(tick => tick.label), ['1', '8', '15', '22', '29', '5'])
  assert.deepEqual(week.big.map(cell => cell.labels[0]), ['March 2027', 'April 2027'])
  const month = ticks('2027-11-01', '2028-03-01', 'month', 2)
  assert.deepEqual(month.small.map(tick => tick.label), ['Nov', 'Dec', 'Jan', 'Feb'])
  assert.deepEqual(month.big.map(cell => cell.labels[0]), ['2027', '2028'])
  const quarters = ticks('2027-02-01', '2028-02-01', 'month', 0.6)
  assert.deepEqual(quarters.small.map(tick => tick.label), ['Apr', 'Jul', 'Oct', 'Jan'])
  assert.ok(ticks('0001-01-01', '9999-01-01', 'month', 0.004).small.length < 400)
})

// --- Lines between tasks -----------------------------------------------------
const crosses = (points, row, [from, to], rowHeight = 40) => points.slice(1).some((b, i) => {
  const a = points[i]
  return Math.min(a.x, b.x) < to && Math.max(a.x, b.x) > from && Math.min(a.y, b.y) < (row + 0.75) * rowHeight && Math.max(a.y, b.y) > (row + 0.25) * rowHeight
})
test('a line leaves at the end, arrives at the start and goes around everything between', () => {
  const blocks = [[], [{ from: 80, to: 400, cost: 1000 }], [{ from: 20, to: 130, cost: 1000 }], []]
  const options = { blocks, rowHeight: 40, top: 0, gap: 12, right: 600 }
  for (const [from, to] of [[{ x: 100, row: 0 }, { x: 300, row: 3 }], [{ x: 100, row: 3 }, { x: 300, row: 0 }], [{ x: 100, row: 0 }, { x: 100, row: 3 }], [{ x: 500, row: 0 }, { x: 40, row: 3 }]]) {
    const points = routeOf(from, to, options)
    assert.deepEqual(points[0], { x: from.x, y: (from.row + 0.5) * 40 })
    assert.deepEqual(points.at(-1), { x: to.x, y: (to.row + 0.5) * 40 })
    assert.ok(points[1].x > from.x && points.at(-2).x < to.x)
    for (const [i, b] of points.slice(1).entries()) assert.ok(points[i].x === b.x || points[i].y === b.y, 'only straight parts')
    assert.ok(!crosses(points, 1, [80, 400]) && !crosses(points, 2, [20, 130]), JSON.stringify(points))
  }
  const simple = routeOf({ x: 50, row: 0 }, { x: 200, row: 1 }, { ...options, blocks: [[], []] })
  assert.equal(simple.length, 4, 'one bend down and one to the right')
  assert.match(roundPath(simple, 6), /^M50,20H\d+(\.\d+)?Q/)
})

// --- In the browser ----------------------------------------------------------
const PLAN = [
  { name: 'Dig', from: '2027-03-01', to: '2027-03-14', group: 'Ground', progress: 50 },
  { name: 'Pour', from: '2027-03-15', to: '2027-03-28', group: 'Ground', after: 'Dig', deadline: '2027-03-21' },
  { name: 'Build the walls of the pump house', from: '2027-03-22', to: '2027-05-02', group: 'Walls', after: ['Pour'] },
  { name: 'Order pumps', from: '2027-03-08', to: '2027-04-04', group: 'Walls', deadline: '2027-04-11' },
  { name: 'Water flows', from: '2027-05-05', milestone: true, group: 'Ground', after: ['Build the walls of the pump house', 'Order pumps'] },
]
async function withChart(options, run) {
  const item = await openItem('gantt-chart', options)
  try {
    await item.page.evaluate(() => document.querySelector('.plot').scrollIntoView({ block: 'center' }))
    await run(item.page)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}
const still = settings => ({ reducedMotion: true, settings: { data: PLAN, ...settings } })
const set = async (page, settings) => {
  await page.evaluate(value => remco.set(value), settings)
  await page.waitForTimeout(120)
}
const near = (a, b, message, slack = 0.6) => assert.ok(Math.abs(a - b) <= slack, `${message ?? ''} ${a} is not ${b}`)
const bars = page => page.$$eval('.bar', all => all.map(({ x, y, width, height }) => ({ x: x.baseVal.value, y: y.baseVal.value, width: width.baseVal.value, height: height.baseVal.value })))
/** Texts that overlap each other or stick out of the chart. Texts scrolled out of sight don't count. */
const textProblems = page => page.evaluate(() => {
  const area = document.querySelector('.area').getBoundingClientRect()
  const scroller = document.querySelector('.scroller').getBoundingClientRect()
  const texts = [...document.querySelectorAll('.area text, .area .text')].filter(text => text.textContent.trim() && !text.closest('.tip')).map((text) => {
    const range = document.createRange()
    range.selectNodeContents(text)
    const box = range.getBoundingClientRect()
    const own = text.getBoundingClientRect()
    const inPlan = Boolean(text.closest('.scroller'))
    const limits = inPlan ? scroller : area
    return { text: text.textContent.trim(), left: Math.max(box.left, own.left, limits.left), right: Math.min(box.right, own.right, limits.right), top: Math.max(box.top, own.top), bottom: Math.min(box.bottom, own.bottom), low: own.bottom }
  }).filter(box => box.right - box.left > 1)
  const out = texts.filter(box => box.top < area.top - 1 || box.low > area.bottom + 1).map(({ text }) => `${text} sticks out`)
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
    if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`${a.text} on ${b.text}`)
  }))
  return out
})
/** Dependencies that run through a text. */
const crossedTexts = page => page.evaluate(() => {
  const found = []
  const texts = [...document.querySelectorAll('.scroller .text')].filter(text => text.textContent.trim()).map(text => ({ text: text.textContent.trim(), box: text.getBoundingClientRect() }))
  for (const line of document.querySelectorAll('.link')) {
    const [svg, length] = [line.getScreenCTM(), line.getTotalLength()]
    for (let at = 0; at <= length; at += 2) {
      const { x, y } = line.getPointAtLength(at).matrixTransform(svg)
      for (const { text, box } of texts) if (x > box.left && x < box.right && y > box.top + 2 && y < box.bottom - 2) found.push(text)
    }
  }
  return [...new Set(found)]
})

test('the server HTML holds every task, its dates and its bar', async () => {
  const html = await renderOnServer('gantt-chart')
  assert.ok(html.match(/<rect[^>]+class="bar/g).length >= 7)
  assert.match(html, /<th scope="row"[^>]*>New oak frame<\/th>/)
  assert.match(html, /<td[^>]*>8 Mar 2027<\/td>/)
  assert.doesNotMatch(html, /NaN|undefined|Infinity|stroke-dashoffset/)
})
test('the clock is never read', () => {
  for (const file of ['GanttChart.vue', 'dates.ts', 'plan.ts', 'demo.vue']) {
    assert.doesNotMatch(readFileSync(new URL(`../../library/gantt-chart/${file}`, import.meta.url), 'utf8'), /Date\.now|new Date\(\)|performance\.now/, file)
  }
})

test('bars are as long as their days and start on their date', () => withChart(still(), async (page) => {
  const [dig, pour, walls] = await bars(page)
  near(dig.width, pour.width, 'both 14 days')
  near(walls.width, dig.width * 3, '42 days')
  near(pour.x, dig.x + dig.width, 'the day after')
  near(walls.x, pour.x + pour.width / 2, 'a week later')
  assert.ok(pour.y > dig.y)
  assert.equal(await page.locator('.diamond').count(), 1)
  const done = await page.$eval('.done', part => part.width.baseVal.value)
  near(done, dig.width / 2, 'half done')
  await set(page, { data: PLAN, progress: false, deadlines: false })
  assert.equal(await page.locator('.done, .deadline').count(), 0)
  await set(page, { data: PLAN, rowHeight: 60 })
  const [a, b] = await bars(page)
  near(b.y - a.y, 60)
}))

test('the options show what they promise', () => withChart(still({ today: '2027-04-01', dependencies: true, weekends: true, background: 'dots', fill: 'pattern', bands: [{ from: '2027-03-22', to: '2027-03-28', label: 'Holiday' }] }), async (page) => {
  for (const [part, times] of [['.today', 1], ['.link', 4], ['.weekends', 1], ['.behind .background', 1], ['.behind .band', 1], ['.deadline', 2], ['.legend li', 2], ['.loading', 0]]) assert.equal(await page.locator(part).count(), times, part)
  const band = await page.locator('.band rect').first().evaluate(rect => rect.width.baseVal.value)
  const [dig] = await bars(page)
  near(band, dig.width / 2, 'a band includes its last day')
  await set(page, { data: PLAN, legend: false, grid: false, weekends: false })
  for (const part of ['.legend', '.link', '.weekends', '.remco-chart-axes .grid']) assert.equal(await page.locator(part).count(), 0, part)
  await set(page, { data: PLAN, loading: true })
  assert.equal(await page.locator('.loading').count(), 1)
  assert.equal(await page.locator('.bar[rx]:not(.loading .bar)').count(), 0)
  assert.equal(await page.locator('.plot').getAttribute('aria-busy'), 'true')
}))

test('no text overlaps or is crossed by a line, at every width and scale', () => withChart({ ...still(), width: 1200 }, async (page) => {
  for (const width of [340, 700, 1200]) {
    await page.setViewportSize({ width, height: 900 })
    for (const names of ['beside', 'inside', 'auto']) {
      for (const scale of ['auto', 'day', 'month']) {
        for (const data of [PLAN, undefined]) {
          await set(page, { ...(data && { data }), names, scale, dependencies: true, today: '2027-04-01', bands: [{ from: '2027-03-22', to: '2027-04-11', label: 'Holiday' }] })
          const at = `${width}, ${names}, ${scale}, ${data ? 'plan' : 'demo'}`
          assert.deepEqual(await textProblems(page), [], at)
          assert.deepEqual(await crossedTexts(page), [], at)
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, at)
        }
      }
    }
  }
}))

test('on a phone the plan scrolls inside its own area and the names stay', () => withChart({ ...still(), width: 340, height: 740, touch: true }, async (page) => {
  const scroller = page.locator('.scroller')
  const [seen, all] = await scroller.evaluate(box => [box.clientWidth, box.scrollWidth])
  assert.ok(all > seen * 1.5, `${all} in ${seen}`)
  const before = await page.locator('.names .text').first().boundingBox()
  await scroller.evaluate((box) => { box.scrollLeft = 200 })
  await page.waitForTimeout(80)
  assert.deepEqual(await page.locator('.names .text').first().boundingBox(), before)
  assert.match(await page.locator('.plot').evaluate(plot => getComputedStyle(plot).touchAction), /pan-x|manipulation|auto/)
  const box = await scroller.boundingBox()
  for (const row of [0, 1, 2, 3, 4]) {
    const y = await page.evaluate(i => document.querySelectorAll('.names .text')[i].getBoundingClientRect().y + 6, row)
    await page.touchscreen.tap(box.x + 60, y)
    await page.waitForTimeout(700)
    const tip = await page.locator('.tip').boundingBox()
    const area = await page.locator('.area').boundingBox()
    assert.ok(tip.x >= area.x - 1 && tip.x + tip.width <= area.x + area.width + 1, `row ${row}`)
    assert.ok(tip.y >= area.y - 1 && tip.y + tip.height <= area.y + area.height + 1, `row ${row}`)
  }
}))

test('a plan with a today starts scrolled to that day', () => withChart({ ...still({ today: '2027-04-20', scale: 'day' }), width: 500 }, async (page) => {
  const [line, area] = [await page.locator('.today path').boundingBox(), await page.locator('.scroller').boundingBox()]
  assert.ok(line.x > area.x && line.x < area.x + area.width, `${line.x}`)
}))

test('pointing shows the task and keeps everything it waits for bright', () => withChart(still({ dependencies: true }), async (page) => {
  const plot = await page.locator('.scroller').boundingBox()
  const row = async (i) => {
    const y = await page.evaluate(n => document.querySelectorAll('.names .text')[n].getBoundingClientRect().y + 6, i)
    await page.mouse.move(plot.x + 200, y)
    await page.waitForTimeout(60)
  }
  const dimmed = () => page.$$eval('.plot .row', rows => rows.map(one => one.classList.contains('is-dimmed')))
  await row(1)
  assert.deepEqual(await dimmed(), [false, false, true, true, true])
  const tip = await page.textContent('.tip')
  assert.match(tip, /Pour.*Ground/s)
  assert.match(tip, /15 Mar.*28 Mar 2027.*14 days/s)
  assert.match(tip, /21 Mar 2027.*deadline, 7 days late/s)
  await row(4)
  assert.deepEqual(await dimmed(), [false, false, false, false, false])
  await page.mouse.move(plot.x + 200, plot.y - 60)
  await page.waitForFunction(() => !document.querySelector('.tip'))
  // The names point at their task too.
  await page.locator('.names .text').nth(3).hover()
  assert.deepEqual(await dimmed(), [true, true, true, false, true])
}))

test('the arrow keys walk through the tasks, scroll them into view and read them aloud', () => withChart({ ...still(), width: 400 }, async (page) => {
  await page.focus('.plot')
  await page.keyboard.press('End')
  await page.waitForTimeout(200)
  assert.match(await page.textContent('[aria-live]'), /Water flows.*5 May 2027/)
  const [mark, area] = [await page.locator('.diamond').boundingBox(), await page.locator('.scroller').boundingBox()]
  assert.ok(mark.x >= area.x && mark.x + mark.width <= area.x + area.width + 1)
  await page.keyboard.press('Home')
  await page.waitForTimeout(200)
  assert.match(await page.textContent('[aria-live]'), /Dig.*14 days 1 Mar – 14 Mar 2027.*50%/)
  assert.equal(await page.evaluate(() => scrollX), 0)
}))

test('bars grow first and the dependencies draw after them', () => withChart({ settings: { data: PLAN, dependencies: true, duration: 1.5 } }, async (page) => {
  const seen = await page.evaluate(async () => {
    const list = []
    for (let i = 0; i < 200; i++) {
      await new Promise(requestAnimationFrame)
      const widths = [...document.querySelectorAll('.bar')].map(bar => bar.width.baseVal.value)
      const links = [...document.querySelectorAll('.link')].map(link => link.hasAttribute('stroke-dashoffset') ? 1 - Number(link.getAttribute('stroke-dashoffset')) : 1)
      list.push({ widths, links })
      if (i > 10 && links.every(link => link === 1)) break
    }
    return list
  })
  const last = seen.at(-1)
  assert.ok(seen[0].widths[0] < last.widths[0])
  const half = seen.find(({ widths }) => widths[0] > last.widths[0] * 0.3 && widths[0] < last.widths[0] * 0.95)
  assert.ok(half && half.widths[2] < last.widths[2] * 0.3 && half.links.every(link => link === 0))
  assert.ok(last.links.every(link => link === 1))
}))

test('new dates glide', () => withChart({ settings: { data: PLAN, duration: 0 } }, async (page) => {
  const moved = PLAN.map((task, i) => i === 1 ? { ...task, to: '2027-04-11' } : task)
  const [, before] = await bars(page)
  await page.evaluate(data => remco.set({ data, duration: 0 }), moved)
  await page.waitForTimeout(150)
  const [, halfway] = await bars(page)
  await page.waitForTimeout(900)
  const [, after] = await bars(page)
  assert.ok(halfway.width > before.width + 1 && halfway.width < after.width - 1)
  near(after.width, before.width * 2)
  // Dates after the end of the plan come in from its edge, without errors.
  for (const from of ['2027-07-20', '2027-04-01', '2027-06-01']) {
    await page.evaluate(data => remco.set({ data, duration: 0, dependencies: true }), PLAN.map((task, i) => i === 4 ? { ...task, from } : task))
    await page.waitForTimeout(300)
  }
}))

test('odd plans give no errors', () => withChart(still({ dependencies: true }), async (page) => {
  const plot = await page.locator('.scroller').boundingBox()
  await page.mouse.move(plot.x + 100, plot.y + 80)
  const plans = [
    [], [PLAN[0]], [{ name: 'No dates' }], [{ name: null, from: null, to: null }], [{ name: 'Only a day', from: '2027-02-29' }],
    [{ name: 'Same', from: '2027-03-01', to: '2027-03-01' }, { name: 'Same', from: '2027-03-01', to: '2027-03-01', after: 'Same' }],
    [{ name: 'A', from: '2027-03-01', to: '2027-03-04', after: 'B' }, { name: 'B', from: '2027-03-01', to: '2027-03-04', after: 'A' }],
    [{ name: 'Millennia', from: '0100-01-01', to: '9000-12-31' }], [{ name: 'Backwards', from: '2027-05-01', to: '2027-03-01', progress: -20 }],
    [{ name: 'Only a milestone', from: '2027-03-01', milestone: true }], [PLAN[0], { name: 'Hole' }, PLAN[1]],
    Array.from({ length: 60 }, (_, i) => ({ name: `Task ${i}`, from: `2027-0${1 + i % 9}-10`, to: `2027-0${1 + i % 9}-28`, group: `G${i % 11}`, after: `Task ${i - 7}` })),
  ]
  for (const names of ['beside', 'inside']) {
    for (const data of plans) {
      await set(page, { data, names, dependencies: true, today: 'never' })
      assert.doesNotMatch(await page.locator('.remco-gantt-chart').innerHTML(), /NaN|undefined|Infinity/, JSON.stringify(data).slice(0, 80))
      assert.deepEqual(await crossedTexts(page), [], JSON.stringify(data).slice(0, 80))
    }
  }
}))
