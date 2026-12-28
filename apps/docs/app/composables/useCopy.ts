/** Copies text to the clipboard. `copied` is true for a moment afterwards. */
export function useCopy(text: () => string) {
  const copied = ref(false)
  let resetTimer: ReturnType<typeof setTimeout> | undefined

  async function copy() {
    try {
      await navigator.clipboard.writeText(text())
      copied.value = true
      clearTimeout(resetTimer)
      resetTimer = setTimeout(() => { copied.value = false }, 1500)
    } catch {
      // Clipboard API unavailable (unsupported browser, insecure context) — no-op.
    }
  }

  onScopeDispose(() => clearTimeout(resetTimer))
  return { copied, copy }
}
