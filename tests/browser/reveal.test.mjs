import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

// The demo's own blocks are `.remco-reveal`; the third one has staggered children.
const opacities = (page, index) => page.evaluate(i =>
  [...document.querySelectorAll('.remco-reveal')[i].children].map(el => Number(getComputedStyle(el).opacity)), index)

/** Scroll so the top of block `index` sits at `at` × the viewport height. */
const scrollToBlock = (page, index, at = 0.4) => page.evaluate(([i, line]) => {
  scrollTo(0, scrollY + document.querySelectorAll('.remco-reveal')[i].getBoundingClientRect().top - innerHeight * line)
}, [index, at])

const settled = (page, index) => page.waitForFunction((i) => {
  const block = document.querySelectorAll('.remco-reveal')[i]
  return !block.dataset.state && [...block.children].every((el) => {
    const { opacity, translate } = getComputedStyle(el)
    return opacity === '1' && translate === 'none' && !el.style.transitionDelay
  })
}, index)

async function withItem(options, run) {
  const item = await openItem('reveal', options)
  try {
    await run(item)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

test('the server HTML has the content, visible; hydrating it in view never flashes', async () => {
  const html = await renderOnServer('reveal')
  assert.match(html, /Slow light/)
  assert.doesNotMatch(html, /data-state/)

  await withItem({}, async ({ page }) => {
    const result = await page.evaluate(async (serverHtml) => {
      // The two builds name their scoped styles differently: use this page's names.
      const scopes = text => [...new Set([...text.matchAll(/data-v-(\w+)/g)].map(match => match[1]))]
      const own = scopes(document.querySelector('main').innerHTML)
      scopes(serverHtml).forEach((scope, index) => { serverHtml = serverHtml.replaceAll(scope, own[index]) })
      window.remco.show(false)
      const source = await (await fetch('/main.js')).text()
      const [vueUrl, demoUrl] = [...source.matchAll(/from\s*"([^"]+)"/g)].map(match => match[1])
      const { createSSRApp } = await import(vueUrl)
      const { default: Demo } = await import(demoUrl)
      const host = document.createElement('div')
      host.innerHTML = serverHtml
      document.body.prepend(host)
      scrollTo(0, 0)
      const block = host.querySelector('.remco-reveal')
      const painted = block.firstElementChild
      createSSRApp(Demo).mount(host)
      let lowest = 1
      for (let frame = 0; frame < 30; frame++) {
        await new Promise(requestAnimationFrame)
        lowest = Math.min(lowest, Number(getComputedStyle(painted).opacity))
      }
      const below = [...host.querySelectorAll('.remco-reveal')].at(-1)
      return { lowest, reused: painted.isConnected, below: getComputedStyle(below.firstElementChild).opacity }
    }, html)
    assert.deepEqual(result, { lowest: 1, reused: true, below: '0' })
  })
})

test('a block is hidden and shifted, then comes to rest without leaving styles behind', async () => {
  await withItem({}, async ({ page }) => {
    const before = await page.evaluate(() => {
      const { opacity, translate } = getComputedStyle(document.querySelector('.remco-reveal').firstElementChild)
      return { opacity, translate }
    })
    assert.deepEqual(before, { opacity: '0', translate: '0px 40px' })
    await scrollToBlock(page, 0, 0.95)
    await page.waitForTimeout(150)
    assert.equal((await opacities(page, 0))[0], 0, 'waits until it is 10% into view')
    await scrollToBlock(page, 0, 0.8)
    await settled(page, 0)
    await scrollToBlock(page, 0, 1.5)
    await page.waitForTimeout(150)
    assert.equal((await opacities(page, 0))[0], 1, 'stays, because of once')
  })
})

test('stagger brings the children in one after another', async () => {
  await withItem({ settings: { stagger: 0.3 } }, async ({ page }) => {
    await scrollToBlock(page, 2)
    await page.waitForFunction(() => {
      const [first, second, third] = [...document.querySelectorAll('.remco-reveal')[2].children]
        .map(el => Number(getComputedStyle(el).opacity))
      return first > second && second > third
    })
    await settled(page, 2)
  })
})

test('sliding from the right never makes the page scroll sideways', async () => {
  await withItem({ width: 390, settings: { from: 'right', distance: 300, duration: 0.4 } }, async ({ page }) => {
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    assert.equal(await wide(), false)
    await scrollToBlock(page, 0)
    await page.waitForFunction(() => document.querySelector('.remco-reveal').dataset.state === 'moving')
    assert.equal(await wide(), false)
    await settled(page, 0)
    assert.equal(await wide(), false)
  })
})

test('with once off it hides again after leaving; content at the page end always appears', async () => {
  await withItem({ settings: { once: false, duration: 0.2, start: 10 } }, async ({ page }) => {
    await scrollToBlock(page, 0, 0.05)
    await settled(page, 0)
    await page.evaluate(() => scrollTo(0, 0))
    await page.waitForFunction(() => document.querySelector('.remco-reveal').dataset.state === 'hidden')

    // Take away the empty space below, so the last block can't reach the line.
    await page.evaluate(() => {
      document.querySelector('main').nextElementSibling.remove()
      scrollTo(0, document.documentElement.scrollHeight)
    })
    const last = await page.evaluate(() => document.querySelectorAll('.remco-reveal').length - 1)
    await settled(page, last)
  })
})

test('reduced motion shows everything at once, also when switched on later', async () => {
  const allVisible = page => page.waitForFunction(() => [...document.querySelectorAll('.remco-reveal')].every(block =>
    !block.dataset.state && [...block.children].every(el => getComputedStyle(el).opacity === '1')))
  await withItem({ reducedMotion: true }, async ({ page }) => {
    await allVisible(page)
  })
  await withItem({}, async ({ page }) => {
    assert.equal((await opacities(page, 0))[0], 0)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await allVisible(page)
  })
})

test('keyboard focus shows a block that is still hidden', async () => {
  await withItem({}, async ({ page }) => {
    await page.evaluate(() => document.querySelector('.remco-reveal a').focus({ preventScroll: true }))
    await page.waitForFunction(() => {
      const block = document.activeElement.closest('.remco-reveal')
      return !block.dataset.state
    })
  })
})

test('unmounting halfway leaves nothing running', async () => {
  await withItem({}, async ({ page }) => {
    await page.evaluate(() => {
      // Listeners by function, because every block on the page has its own.
      const listeners = new Map([['scroll', new Set()], ['resize', new Set()]])
      window.live = () => listeners.get('scroll').size + listeners.get('resize').size
      const { observe, disconnect } = IntersectionObserver.prototype
      const active = new Set()
      IntersectionObserver.prototype.observe = function (el) { active.add(this); return observe.call(this, el) }
      IntersectionObserver.prototype.disconnect = function () { active.delete(this); return disconnect.call(this) }
      const { addEventListener: add, removeEventListener: remove } = window
      window.addEventListener = function (type, fn, options) { listeners.get(type)?.add(fn); return add.call(window, type, fn, options) }
      window.removeEventListener = function (type, fn, options) { listeners.get(type)?.delete(fn); return remove.call(window, type, fn, options) }
      window.activeObservers = () => active.size
      window.remco.show(false)
    })
    await page.waitForFunction(() => !document.querySelector('.remco-reveal'))
    await page.evaluate(() => window.remco.show(true))
    await page.waitForFunction(() => window.activeObservers() > 0)
    await scrollToBlock(page, 0, 0.95)
    await page.waitForFunction(() => window.live() > 0)
    await scrollToBlock(page, 0, 0.6)
    await page.waitForFunction(() => document.querySelector('.remco-reveal').dataset.state === 'moving')
    await page.evaluate(() => window.remco.show(false))
    await page.waitForFunction(() => !document.querySelector('.remco-reveal'))
    assert.deepEqual(await page.evaluate(() => [window.live(), window.activeObservers(), document.getAnimations().length]), [0, 0, 0])
  })
})

test('start decides how high the top must come before it plays', async () => {
  await withItem({ settings: { start: 40 } }, async ({ page }) => {
    const state = () => page.evaluate(() => document.querySelector('.remco-reveal').dataset.state)
    const scrollTopTo = part => page.evaluate(async (part) => {
      const { top } = document.querySelector('.remco-reveal').getBoundingClientRect()
      window.scrollBy(0, top - window.innerHeight * part)
      for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame)
    }, part)
    await scrollTopTo(0.6)
    assert.equal(await state(), 'hidden')
    await scrollTopTo(0.35)
    assert.notEqual(await state(), 'hidden')
  })
})

test('blur, scale, rotate and flip are there at the start and gone at the end', async () => {
  const look = page => page.evaluate(() => {
    const { filter, scale, rotate, transform } = getComputedStyle(document.querySelectorAll('.remco-reveal')[2].children[0])
    return { filter, scale, rotate, transform }
  })
  await withItem({ settings: { blur: 12, scale: 0.5, rotate: 20, flip: 60 } }, async ({ page }) => {
    const start = await look(page)
    assert.equal(start.filter, 'blur(12px)')
    assert.equal(start.scale, '0.5')
    assert.equal(start.rotate, '20deg')
    assert.match(start.transform, /matrix3d/)
    await scrollToBlock(page, 2)
    await settled(page, 2)
    assert.deepEqual(await look(page), { filter: 'none', scale: 'none', rotate: 'none', transform: 'none' })
  })
})
