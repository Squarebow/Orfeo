import { useSyncExternalStore } from 'react'

// The window is taller than wide: an upright (portrait) monitor, or a window
// pulled into that shape. The top bar then uses two lines (TopBar.tsx), which
// electron/windowFit.ts counts on when it scales the app to the window.
const query = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(orientation: portrait)') : null
const subscribe = (onChange: () => void) => {
  query?.addEventListener('change', onChange)
  return () => query?.removeEventListener('change', onChange)
}
export function useUpright(): boolean {
  return useSyncExternalStore(subscribe, () => query?.matches ?? false)
}
