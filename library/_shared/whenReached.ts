/**
 * Calls `callback` once, when the top edge of `element` is `start`% of the
 * screen height from the top (100 is the bottom of the screen). Elements that
 * are already past that line count too. Returns a function that stops waiting.
 *
 * The browser itself keeps watch, so this also works when content above the
 * element appears or shrinks. Don't clip the element away completely with
 * clip-path: then it never counts as visible.
 */
export function whenReached(element: Element, start: number, callback: () => void): () => void {
  const line = () => window.innerHeight * start / 100
  // Measured now, because a report can be a frame old. After a click on a link,
  // Nuxt shows the new page first and scrolls to its top a moment later.
  const top = () => element.getBoundingClientRect().top

  function reach(): void {
    stop()
    callback()
  }

  // The large top margin also counts elements that were scrolled past.
  const atLine = new IntersectionObserver((entries) => {
    if (entries.at(-1)?.isIntersecting && top() <= line() + 1) reach()
  }, { rootMargin: `1000000px 0px ${start - 100}% 0px` })

  // At the end of the page an element may never get as high as the line. Then
  // call as soon as all of it is visible.
  const atPageEnd = new IntersectionObserver((entries) => {
    if ((entries.at(-1)?.intersectionRatio ?? 0) < 0.99) return
    const scrollLeft = document.documentElement.scrollHeight - window.innerHeight - window.scrollY
    if (top() < window.innerHeight && top() - scrollLeft > line()) reach()
  }, { threshold: 0.99 })

  function stop(): void {
    atLine.disconnect()
    atPageEnd.disconnect()
  }

  atLine.observe(element)
  atPageEnd.observe(element)
  return stop
}
