import { useEffect } from 'react'
import { useStore } from '../store'

// ── Songs moved or renamed outside Orfeo (electron/movedSongs.ts) ────────────
// Whenever the Library's list changes (on start, a new folder, songs added or
// gone), the marked songs no longer at their place are looked for in the
// Library by their content; found, their tags, queue place, star and hidden
// mark move to the new place (the file log and practice history move in the
// main process). A few seconds after the list settles, never while playing.
const WAIT_MS = 4000

/** Every path that carries one of the user's marks */
export function markedPaths(): string[] {
  const s = useStore.getState()
  return [...Object.keys(s.songTags), ...s.queue.paths, ...s.libraryFavourites, ...s.hiddenLibraryFiles]
}

export async function followMovedSongs(dryRun = false): Promise<{ oldPath: string; newPath: string }[]> {
  const api = window.electronAPI
  const s = useStore.getState()
  if (!api?.findMovedSongs || !s.libraryFiles.length) return []
  const wanted = markedPaths()
  if (!wanted.length) return []
  const pairs = await api.findMovedSongs(wanted, s.libraryFiles.map(f => f.path), dryRun)
  if (!dryRun && pairs.length) useStore.getState().remapLibraryPaths(pairs)
  return pairs
}

export function useMovedSongs() {
  const files = useStore(s => s.libraryFiles)
  useEffect(() => {
    if (!files.length) return
    let alive = true
    const run = () => {
      if (!alive) return
      if (useStore.getState().playbackState === 'playing') { setTimeout(run, WAIT_MS); return }
      void followMovedSongs().catch(() => {})
    }
    const id = setTimeout(run, WAIT_MS)
    return () => { alive = false; clearTimeout(id) }
  }, [files])
}
