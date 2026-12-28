/** Is the page dark where this element is? Follows the CSS `color-scheme`. */
export function isDark(element: HTMLElement): boolean {
  if (!CSS.supports('color', 'light-dark(#fff, #000)')) return matchMedia('(prefers-color-scheme: dark)').matches
  // The browser works it out in a property that nothing shows and nothing inherits.
  const { columnRuleColor } = element.style
  element.style.columnRuleColor = 'light-dark(rgb(255, 255, 255), rgb(0, 0, 0))'
  const dark = getComputedStyle(element).columnRuleColor === 'rgb(0, 0, 0)'
  element.style.columnRuleColor = columnRuleColor
  return dark
}

/** Calls back when the page may have changed between light and dark. For what CSS can't colour, such as a canvas. Returns a stop function. */
export function onColorScheme(callback: () => void): () => void {
  // A theme switch changes something on <html> or <body>, or the system does it.
  const switches = new MutationObserver(callback)
  for (const element of [document.documentElement, document.body]) switches.observe(element, { attributes: true })
  const system = matchMedia('(prefers-color-scheme: dark)')
  system.addEventListener('change', callback)
  return () => {
    switches.disconnect()
    system.removeEventListener('change', callback)
  }
}
