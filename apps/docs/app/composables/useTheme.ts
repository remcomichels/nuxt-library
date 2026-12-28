export type Theme = 'light' | 'dark'

const KEY = 'theme'

/**
 * Runs in the <head>, before anything is drawn, so a saved theme never flashes.
 * The site is dark until the visitor chooses. CSS does the rest: `color-scheme`
 * follows this attribute, and colours are written as light-dark(light, dark).
 */
export const themeScript = `try{var t=localStorage.getItem('${KEY}')}catch(e){}document.documentElement.dataset.theme=t==='light'?'light':'dark'`

export function useTheme(): { switchTheme: () => void } {
  function switchTheme(): void {
    const root = document.documentElement
    const theme: Theme = root.dataset.theme === 'light' ? 'dark' : 'light'
    root.dataset.theme = theme
    try {
      localStorage.setItem(KEY, theme)
    } catch {
      // Storage can be blocked. Then the choice lasts until the page reloads.
    }
  }

  return { switchTheme }
}
