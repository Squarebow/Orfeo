import { create } from 'zustand'
import { useStore } from '../store'

// ── The moment a song becomes a lesson (5. 12. review: Approve landed in
// silence, the finish line deserves its own card). Set by an approving save;
// the card shows while that song is open, until closed. ─────────────────────
export const useLessonReady = create<{ path: string | null }>(() => ({ path: null }))

export function announceLessonReady(path: string): void { useLessonReady.setState({ path }) }
export function closeLessonReady(): void { useLessonReady.setState({ path: null }) }

// another song opened: the moment has passed
useStore.subscribe((s, prev) => {
  if (s.midi === prev.midi) return
  const p = useLessonReady.getState().path
  if (p && (s.midi as any)?._filePath !== p) closeLessonReady()
})
