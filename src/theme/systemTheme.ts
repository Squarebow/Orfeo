// ── System: Dark or Light, whichever the computer is set to ───────────────────
// (Settings › Appearance › Theme › System). The page asks the browser, which
// follows Windows, macOS and most Linux desktops.
import type { ThemeId } from './themes'

const query = () => (typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-color-scheme: dark)'))
let pretend: 'dark' | 'light' | null = null   // Dev Tools only, never saved
const listeners = new Set<() => void>()

export function systemTheme(): ThemeId { return pretend ?? (query()?.matches === false ? 'light' : 'dark') }

/** Calls `fn` each time the computer switches between dark and light */
export function onSystemTheme(fn: () => void): () => void {
  const q = query()
  q?.addEventListener('change', fn)
  listeners.add(fn)
  return () => { q?.removeEventListener('change', fn); listeners.delete(fn) }
}

/** Dev Tools: act as if the computer were dark or light (null: the real one) */
export function pretendSystemTheme(v: 'dark' | 'light' | null): void { pretend = v; listeners.forEach(fn => fn()) }
export function pretendedSystemTheme(): 'dark' | 'light' | null { return pretend }
