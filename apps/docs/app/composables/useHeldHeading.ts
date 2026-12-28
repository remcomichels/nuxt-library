import type { Ref } from 'vue'

/**
 * Keeps the title and tabs in their place while the cards of the example pile up right below them.
 * They let go together with the pile. When the screen is too low for both, nothing is held.
 */
export function useHeldHeading(enabled: boolean, heading: Ref<HTMLElement | null>, example: Ref<HTMLElement | null>) {
  const held = ref<{ top: number, height: number, pile: number, room: number }>()
  if (!enabled) return held

  function measure() {
    const head = heading.value
    const list = example.value?.firstElementChild
    const [first, last] = [list?.firstElementChild, list?.lastElementChild]
    held.value = undefined
    if (!head?.parentElement || !list || !(first instanceof HTMLElement) || !(last instanceof HTMLElement)) return
    if (getComputedStyle(last).position !== 'sticky') return
    const top = head.parentElement.getBoundingClientRect().top + window.scrollY
    const pile = top + head.offsetHeight
    const pileHeight = parseFloat(last.style.top) - parseFloat(first.style.top) + last.offsetHeight
    if (pile + pileHeight > document.documentElement.clientHeight) return
    // The heading may move down the page as far as the pile does.
    const room = (list as HTMLElement).offsetHeight - pileHeight
    held.value = { top, height: head.offsetHeight + room, pile, room }
  }

  let sizes: ResizeObserver | undefined
  onMounted(() => {
    sizes = new ResizeObserver(measure)
    window.addEventListener('resize', measure)
    // The example loads later, and leaves the page with its tab.
    watch([heading, example], (elements) => {
      sizes?.disconnect()
      for (const element of elements) if (element) sizes?.observe(element)
      measure()
    }, { immediate: true, flush: 'post' })
  })
  onBeforeUnmount(() => {
    sizes?.disconnect()
    window.removeEventListener('resize', measure)
  })
  return held
}
