// ── Putting a theme on the page ───────────────────────────────────────────────
// Sets the theme's tokens on <html> (above index.css's :root values, which stay
// the 2.0 look, 'today'), tells the window its title-bar colours, and lets the
// canvases that copy colours once (piano roll, loop strip) read them again.
import { THEME_BASES, themeTokens, titleBarColours, rollColours, isThemeId, readThemeEdits, resolveTheme, type ThemeBase, type ThemeEdits, type ThemeId, type ThemeKey } from './themes'
import { systemTheme } from './systemTheme'
import { setNoteGround, paintNoteShades } from './noteShades'
import { paintHandColors } from '../utils/handPalette'

let _applied: string[] = []
let _version = 0
let _current = ''

/** Goes up on every theme change: canvases compare it to drop their copied colours */
export function themeVersion(): number { return _version }

const STORAGE_KEY = 'orfeo-theme', EDITS_KEY = 'orfeo-theme-edits', FOLLOW_KEY = 'orfeo-theme-system'

export function applyTheme(key: ThemeKey | ThemeBase): void {
  const id = typeof key === 'string' ? key : JSON.stringify(key)
  if (id === _current) return
  _current = id
  const root = document.documentElement
  for (const k of _applied) root.style.removeProperty(k)
  const tokens = key === 'today' ? {} : themeTokens(typeof key === 'string' ? THEME_BASES[key] : key)
  for (const [k, v] of Object.entries(tokens)) root.style.setProperty(k, v)
  _applied = Object.keys(tokens)
  // the default note colours follow the note area: before anything below reads them
  const roll = rollColours(key === 'today' ? THEME_BASES.dark : typeof key === 'string' ? THEME_BASES[key] : key)
  setNoteGround(roll.white, roll.black)
  paintNoteShades()
  paintHandColors()
  root.dataset.theme = typeof key === 'string' ? key : 'custom'
  _version++
  void (window as any).electronAPI?.setTitleBarColours?.(titleBarColours(key))
  window.dispatchEvent(new Event('orfeo-theme'))
}

/** The saved theme, kept here too so the very first paint already has it (prefs arrive later) */
export function rememberTheme(id: ThemeId, edits: ThemeEdits, follows: boolean): void {
  try { localStorage.setItem(FOLLOW_KEY, follows ? '1' : ''); localStorage.setItem(STORAGE_KEY, id); localStorage.setItem(EDITS_KEY, JSON.stringify(edits)) } catch { /* private mode etc.: prefs still have it */ }
}

/** The theme saved last time, readable before prefs arrive (the store starts with it too) */
export function rememberedTheme(): ThemeId {
  if (rememberedFollows()) return systemTheme()
  let saved: string | null = null
  try { saved = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY) } catch { /* nothing remembered */ }
  return isThemeId(saved) ? saved : 'dark'
}

/** Theme › System chosen last time */
export function rememberedFollows(): boolean {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem(FOLLOW_KEY) === '1' } catch { return false }
}

/** The user's own colours, remembered the same way */
export function rememberedEdits(): ThemeEdits {
  try { return typeof localStorage === 'undefined' ? {} : readThemeEdits(JSON.parse(localStorage.getItem(EDITS_KEY) ?? 'null')) } catch { return {} }
}

/** Called before the first render (main.tsx) */
export function applyRememberedTheme(): void { applyTheme(resolveTheme(rememberedTheme(), rememberedEdits())) }

// ── Seeing Orfeo as with colour blindness (a check, never saved) ──────────────
// A filter on <html> itself: on anything lower, windows and menus placed on the
// screen would move. Machado 2009, full strength.
export type ColourSight = '' | 'protan' | 'deutan' | 'tritan' | 'grey'
const SIGHT: Record<Exclude<ColourSight, ''>, string> = {
  protan: '.152 1.053 -.205 0 0 .115 .786 .099 0 0 -.004 -.048 1.052 0 0 0 0 0 1 0',
  deutan: '.367 .861 -.228 0 0 .280 .673 .047 0 0 -.012 .043 .969 0 0 0 0 0 1 0',
  tritan: '1.256 -.077 -.179 0 0 -.078 .931 .148 0 0 .005 .691 .304 0 0 0 0 0 1 0',
  grey: '.2126 .7152 .0722 0 0 .2126 .7152 .0722 0 0 .2126 .7152 .0722 0 0 0 0 0 1 0',
}
export function applyColourSight(sight: ColourSight): void {
  document.getElementById('orfeo-sight')?.remove()
  document.documentElement.style.filter = ''
  if (!sight) return
  const box = document.createElement('div')
  box.id = 'orfeo-sight'
  box.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="orfeo-sight-f" x="0" y="0" width="100%" height="100%" color-interpolation-filters="linearRGB"><feColorMatrix values="${SIGHT[sight]}"/></filter></svg>`
  document.body.appendChild(box)
  document.documentElement.style.filter = 'url(#orfeo-sight-f)'
}
