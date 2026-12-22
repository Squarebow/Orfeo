// ── Putting a theme on the page ───────────────────────────────────────────────
// Sets the theme's tokens on <html> (above index.css's :root values, which stay
// the 2.0 look, 'today'), tells the window its title-bar colours, and lets the
// canvases that copy colours once (piano roll, loop strip) read them again.
import { THEME_BASES, themeTokens, titleBarColours, isThemeId, type ThemeBase, type ThemeId, type ThemeKey } from './themes'

let _applied: string[] = []
let _version = 0
let _current = ''

/** Goes up on every theme change: canvases compare it to drop their copied colours */
export function themeVersion(): number { return _version }

const STORAGE_KEY = 'orfeo-theme'

export function applyTheme(key: ThemeKey | ThemeBase): void {
  const id = typeof key === 'string' ? key : JSON.stringify(key)
  if (id === _current) return
  _current = id
  const root = document.documentElement
  for (const k of _applied) root.style.removeProperty(k)
  const tokens = key === 'today' ? {} : themeTokens(typeof key === 'string' ? THEME_BASES[key] : key)
  for (const [k, v] of Object.entries(tokens)) root.style.setProperty(k, v)
  _applied = Object.keys(tokens)
  root.dataset.theme = typeof key === 'string' ? key : 'custom'
  _version++
  void (window as any).electronAPI?.setTitleBarColours?.(titleBarColours(key))
  window.dispatchEvent(new Event('orfeo-theme'))
}

/** The saved theme, kept here too so the very first paint already has it (prefs arrive later) */
export function rememberTheme(id: ThemeId): void {
  try { localStorage.setItem(STORAGE_KEY, id) } catch { /* private mode etc.: prefs still have it */ }
}

/** The theme saved last time, readable before prefs arrive (the store starts with it too) */
export function rememberedTheme(): ThemeId {
  let saved: string | null = null
  try { saved = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY) } catch { /* nothing remembered */ }
  return isThemeId(saved) ? saved : 'dark'
}

/** Called before the first render (main.tsx) */
export function applyRememberedTheme(): void { applyTheme(rememberedTheme()) }
