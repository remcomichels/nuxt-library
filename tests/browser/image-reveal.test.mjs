import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openItem, renderOnServer } from '../../scripts/browser.mjs'

const CONTENT = '.remco-image-reveal__content'
const svg = color => `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="460"><rect width="700" height="460" fill="${color}"/></svg>`
const dataUri = color => `data:image/svg+xml,${encodeURIComponent(svg(color))}`

// How blurred, in px, is the image right now?
const blurNow = page => page.$eval(CONTENT, el => Number.parseFloat(getComputedStyle(el).filter.match(/blur\((.+?)px/)?.[1] ?? 0))
const isSharp = page => page.waitForFunction(selector => /none|blur\(0px\)/.test(getComputedStyle(document.querySelector(selector)).filter), CONTENT)
const swap = (page, src) => page.$eval(`${CONTENT} img`, (img, value) => { img.src = value }, src)

/** An image that keeps loading until `finish()` is called. */
async function slowImage(page) {
  let finish
  const finished = new Promise(resolve => { finish = resolve })
  await page.route('**/slow.svg', async (route) => {
    await finished
    await route.fulfill({ contentType: 'image/svg+xml', body: svg('teal') })
  })
  return { src: '/slow.svg', finish }
}

const scrollToDemo = page => page.evaluate(() => document.querySelector('main').scrollIntoView())

async function withItem({ scroll = true, ...options }, run) {
  const item = await openItem('image-reveal', options)
  try {
    if (scroll) await scrollToDemo(item.page)
    await run(item)
    assert.deepEqual(item.errors, [])
  } finally {
    await item.close()
  }
}

test('the server sends the image with its alt text', async () => {
  const html = await renderOnServer('image-reveal')
  assert.match(html, /<img[^>]+src="data:image/)
  assert.match(html, /<img[^>]+alt="[^"]+/)
})

test('a new image stays blurred while it loads, then becomes sharp', async () => {
  await withItem({ settings: { duration: 0.6 } }, async ({ page }) => {
    await isSharp(page)
    const slow = await slowImage(page)
    await swap(page, slow.src)
    await page.waitForFunction(selector => getComputedStyle(document.querySelector(selector)).filter === 'blur(20px)', CONTENT)
    await page.waitForTimeout(400)
    assert.equal(await blurNow(page), 20)

    slow.finish()
    await page.waitForFunction((selector) => {
      const blur = Number.parseFloat(getComputedStyle(document.querySelector(selector)).filter.slice(5))
      return blur > 0 && blur < 20
    }, CONTENT, { polling: 'raf' })
    await isSharp(page)
    assert.equal(await page.$eval(CONTENT, el => getComputedStyle(el).transform), 'none')
  })
})

test('an image that is already loaded when it mounts still reveals', async () => {
  await withItem({ settings: { duration: 0.5 } }, async ({ page }) => {
    await isSharp(page)
    await page.evaluate(() => remco.show(false))
    await page.waitForSelector(CONTENT, { state: 'detached' })
    await page.evaluate(() => remco.show(true))
    await page.waitForFunction(selector => document.querySelector(selector)?.getAnimations().length > 0, CONTENT, { polling: 'raf' })
    await isSharp(page)
  })
})

test('an image that loaded before hydration reveals, unless it was already shown sharp', async () => {
  const serverHtml = await renderOnServer('image-reveal')
  await withItem({}, async ({ page }) => {
    // Vue's scoped-style id depends on the project folder, which differs on the test page.
    const scopeOnPage = await page.$eval(CONTENT, el => el.getAttributeNames().find(name => name.startsWith('data-v-')).slice(7))
    const scopeOnServer = serverHtml.match(/class="remco-image-reveal__content" data-v-(\w+)/)[1]
    const html = serverHtml.replaceAll(scopeOnServer, scopeOnPage)

    const hydrate = alreadySharp => page.evaluate(async ({ html, alreadySharp }) => {
      remco.show(false)
      const urls = performance.getEntriesByType('resource').map(entry => entry.name)
      const { createSSRApp } = await import(urls.find(url => /deps\/vue\.js/.test(url)))
      const { default: Demo } = await import(urls.find(url => /image-reveal\/demo\.vue$/.test(url)))
      const host = document.createElement('div')
      host.innerHTML = html
      document.body.append(host)
      await host.querySelector('img').decode()
      const content = host.querySelector('.remco-image-reveal__content')
      const before = getComputedStyle(content).filter
      // Skip to the end of the CSS that sharpens the image when no JavaScript arrives.
      if (alreadySharp) content.getAnimations().forEach(animation => animation.finish())
      const app = createSSRApp(Demo)
      app.mount(host)
      host.scrollIntoView()
      await new Promise(resolve => setTimeout(resolve, 200))
      const reveals = content.getAnimations().some(animation => !(animation instanceof CSSAnimation))
      if (reveals) content.getAnimations().forEach(animation => animation.finish())
      const after = getComputedStyle(content).filter
      app.unmount()
      host.remove()
      return { before, reveals, after }
    }, { html, alreadySharp })

    const normal = await hydrate(false)
    assert.equal(normal.before, 'blur(20px)')
    assert.equal(normal.reveals, true)

    const late = await hydrate(true)
    assert.equal(late.reveals, false)
    assert.equal(late.after, 'none')
  })
})

test('an image that fails to load is not left blurred', async () => {
  await withItem({}, async ({ page }) => {
    await isSharp(page)
    await swap(page, 'data:image/png;base64,bm90IGFuIGltYWdl')
    await page.waitForFunction(selector => document.querySelector(`${selector} img`).naturalWidth === 0, CONTENT)
    await isSharp(page)
  })
})

test('changing a setting plays the reveal again with the new value', async () => {
  await withItem({ settings: { duration: 0.3 } }, async ({ page }) => {
    await isSharp(page)
    await page.evaluate(() => remco.set({ duration: 5, blur: 60 }))
    await page.waitForFunction((selector) => {
      const blur = Number.parseFloat(getComputedStyle(document.querySelector(selector)).filter.slice(5))
      return blur > 20 && blur <= 60
    }, CONTENT, { polling: 'raf' })
  })
})

test('with reduced motion the image is never blurred, also after a swap', async () => {
  await withItem({ reducedMotion: true }, async ({ page }) => {
    assert.equal(await blurNow(page), 0)
    const slow = await slowImage(page)
    await swap(page, slow.src)
    await page.waitForTimeout(100)
    assert.equal(await blurNow(page), 0)
    slow.finish()
    await page.waitForFunction(selector => document.querySelector(`${selector} img`).complete, CONTENT)
    assert.equal(await page.$eval(CONTENT, el => el.getAnimations().length), 0)
  })
})

test('switching to reduced motion or unmounting stops the reveal', async () => {
  await withItem({ settings: { duration: 10 } }, async ({ page }) => {
    const running = () => page.evaluate(() => document.getAnimations().length)
    await swap(page, dataUri('navy'))
    await page.waitForFunction(() => document.getAnimations().length > 0)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(() => document.getAnimations().length === 0)
    assert.equal(await blurNow(page), 0)

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    // The browser reports the change on its next frame.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await swap(page, dataUri('plum'))
    await page.waitForFunction(() => document.getAnimations().length > 0)
    // Keep the removed elements: changing them must not start anything again.
    await page.evaluate(() => {
      window.oldImage = document.querySelector('.remco-image-reveal img')
      window.oldContent = document.querySelector('.remco-image-reveal__content')
      window.oldAnimation = oldContent.getAnimations()[0]
      remco.show(false)
    })
    await page.waitForSelector(CONTENT, { state: 'detached' })
    assert.equal(await page.evaluate(() => oldAnimation.playState), 'idle')
    await page.evaluate((src) => { oldImage.src = src }, dataUri('gold'))
    await page.waitForTimeout(100)
    assert.equal(await running(), 0)
    assert.equal(await page.evaluate(() => oldContent.getAnimations().length), 0)
  })
})

test('an ease the browser does not know still reveals', async () => {
  await withItem({ settings: { duration: 0.1, ease: 'power3.out' } }, async ({ page }) => {
    await isSharp(page)
  })
})

test('every effect waits in its own look, passes through it and ends as the plain image', async () => {
  const LOOK = { blur: /^blur\(20px\)$/, develop: /sepia/, negative: /^invert\(1\)/, color: /^grayscale\(1\)/, light: /^brightness\(0/ }
  for (const [effect, look] of Object.entries(LOOK)) {
    await withItem({ settings: { effect, duration: 2, ease: 'linear' } }, async ({ page }) => {
      const filter = () => page.$eval(CONTENT, el => getComputedStyle(el).filter)
      const slow = await slowImage(page)
      await swap(page, slow.src)
      await page.waitForTimeout(450)
      const waiting = await filter()
      assert.match(waiting, look, `${effect} while it loads`)
      slow.finish()
      await page.waitForFunction(selector => document.querySelector(selector).getAnimations().some(animation => !(animation instanceof CSSTransition)), CONTENT)
      // It starts exactly as it waited, so nothing jumps.
      const at = time => page.$eval(CONTENT, (el, time) => {
        for (const animation of el.getAnimations()) { animation.pause(); animation.currentTime = time }
        return getComputedStyle(el).filter
      }, time)
      assert.equal(await at(0), waiting, `${effect} starts as it waited`)
      assert.notEqual(await at(1500), waiting, `${effect} is on its way`)
      await page.$eval(CONTENT, el => el.getAnimations().forEach(animation => animation.finish()))
      assert.equal(await filter(), 'none', `${effect} leaves nothing behind`)
    })
  }
})

test('with reduced motion no effect changes the image', async () => {
  await withItem({ reducedMotion: true, settings: { effect: 'light' } }, async ({ page }) => {
    const slow = await slowImage(page)
    await swap(page, slow.src)
    await page.waitForTimeout(100)
    assert.equal(await page.$eval(CONTENT, el => getComputedStyle(el).filter), 'none')
    slow.finish()
  })
})

test('a new image never shows without its look, however fast it loads', async () => {
  await withItem({ settings: { effect: 'light', duration: 0.3 } }, async ({ page }) => {
    await page.waitForFunction(selector => getComputedStyle(document.querySelector(selector)).filter === 'none', CONTENT)
    const slow = await slowImage(page)
    // The look has to be complete in the first frame: the new image can be there in the next one.
    const looks = await page.$eval(`${CONTENT} img`, async (img, src) => {
      img.src = src
      const looks = []
      for (let i = 0; i < 3; i++) {
        await new Promise(requestAnimationFrame)
        looks.push(getComputedStyle(img.parentElement).filter)
      }
      return looks
    }, slow.src)
    assert.deepEqual([...new Set(looks)], ['brightness(0.04) saturate(0.4)'])
    slow.finish()
  })
})

test('an image further down waits in its look and only changes once you scroll to it', async () => {
  await withItem({ scroll: false, settings: { effect: 'negative', duration: 0.5, start: 60 } }, async ({ page }) => {
    const filter = () => page.$eval(CONTENT, el => getComputedStyle(el).filter)
    const LOOK = 'invert(1) saturate(0.5)'
    await page.waitForFunction(selector => document.querySelector(`${selector} img`).complete, CONTENT)
    await page.waitForTimeout(700)
    assert.equal(await filter(), LOOK, 'below the screen')
    const topAt = part => page.evaluate((part) => {
      const top = document.querySelector('.remco-image-reveal').getBoundingClientRect().top + scrollY
      scrollTo(0, top - innerHeight * part)
    }, part)
    // Already on the screen, not yet at the line: you see it in its look.
    await topAt(0.7)
    await page.waitForTimeout(700)
    assert.equal(await filter(), LOOK, 'on the screen, above the line')
    await topAt(0.55)
    await page.waitForFunction(selector => getComputedStyle(document.querySelector(selector)).filter === 'none', CONTENT)
    // It has been revealed: another image doesn't wait for a scroll again.
    await page.evaluate(() => scrollTo(0, 0))
    await swap(page, dataUri('navy'))
    await page.waitForFunction(selector => document.querySelector(selector).getAnimations().length > 0, CONTENT)
    await isSharp(page)
  })
})

test('an image that fails to load shows its alt text without waiting for a scroll', async () => {
  await withItem({ scroll: false }, async ({ page }) => {
    await swap(page, 'data:image/png;base64,bm90IGFuIGltYWdl')
    await isSharp(page)
  })
})

test('without blur the zoom still waits and plays', async () => {
  await withItem({ scroll: false, settings: { blur: 0, scale: 1.5, duration: 0.6 } }, async ({ page }) => {
    const zoom = () => page.$eval(CONTENT, el => new DOMMatrix(getComputedStyle(el).transform).a)
    await page.waitForTimeout(200)
    assert.equal(await zoom(), 1.5)
    await scrollToDemo(page)
    await page.waitForFunction(selector => getComputedStyle(document.querySelector(selector)).transform === 'none', CONTENT)
  })
})
