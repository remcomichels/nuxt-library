// ─────────────────────────────────────────────────────────────────────────────
// usePageTransition
//
// No visual transition anymore (removed project-wide — navigation is
// instant, no overlay, no wipe). What's left is the signal other reveal
// composables (useInview, useLetterAnimation, useLineReveal, useWordFade,
// useWordReveal) depend on: since Storyblok pages all share the same
// [...slug].vue route component, Nuxt reuses that component instance across
// navigations instead of remounting it — so those composables need an
// explicit "the new page has settled" edge to re-scan for reveal targets.
// This still provides that edge (toggles `pageTransitioning` true→false and
// dispatches `initPage`) on every route change, just with nothing rendered
// and nothing held up.
//
// Distinct from useIntro, which fires the same `initPage` signal once for
// the very first load.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Fires the reveal-composables' re-init signal on every route change — sets
 * `pageTransitioning` true right before navigating and false right after the
 * new page finishes rendering (dispatching `initPage` at that point too).
 * Purely a signal; nothing is drawn and navigation is never delayed.
 *
 * Call it once from app.vue.
 */
export function usePageTransition(): void {
  const pageTransitioning = useState('pageTransitioning', () => false)
  const router = useRouter()
  const nuxtApp = useNuxtApp()

  onMounted(() => {
    const removeGuard = router.beforeEach(() => {
      pageTransitioning.value = true
    })

    const stopHook = nuxtApp.hook('page:finish', () => {
      pageTransitioning.value = false
      document.dispatchEvent(new Event('initPage'))
    })

    onBeforeUnmount(() => {
      removeGuard()
      stopHook()
    })
  })
}
