import { onBeforeUnmount, onMounted, readonly, ref } from 'vue'
import type { Ref } from 'vue'

const QUERY = '(prefers-reduced-motion: reduce)'

/**
 * Has the visitor asked for less motion? Then still show the content, only
 * skip the movement. False on the server; correct from `onMounted` onwards,
 * as long as this is called before your own `onMounted`.
 */
export function useReducedMotion(): { reduced: Readonly<Ref<boolean>> } {
  const reduced = ref(false)
  let query: MediaQueryList | undefined
  const update = () => { reduced.value = query?.matches ?? false }

  onMounted(() => {
    query = window.matchMedia(QUERY)
    query.addEventListener('change', update)
    update()
  })
  onBeforeUnmount(() => query?.removeEventListener('change', update))

  return { reduced: readonly(reduced) }
}
