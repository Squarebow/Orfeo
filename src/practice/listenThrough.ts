// ── The Lesson arranger's step 3 · Listen (16. 12., the user's 2.0 test) ─────
// Before the hands are approved the song is heard (or scrolled) through once,
// to 90 % of it, in the Listen strip over the roll. How far you've got is
// kept per song for the session, so folding the strip, closing the arranger or
// a save in between never starts it over. Approve shows once it's done.
import { create } from 'zustand'
import { useStore } from '../store'

/** The end that counts: the last note's end, not the file's own end (a song
 *  that trails off in silence must never keep Approve out of reach) */
export function listenEnd(notesEnd: number, duration: number): number {
  const end = notesEnd > 0 ? Math.min(notesEnd, duration || notesEnd) : duration
  return Math.max(0, end)
}

/** Heard enough: 90 % of the song, heard or scrolled through (17. 12., the user) */
export const HEARD_ENOUGH = 0.9
export const heardThrough = (reached: number, end: number): boolean => end <= 0 || reached >= end * HEARD_ENOUGH - 1e-6

/** How far through, 0..1, for the strip's little bar */
export const heardShare = (reached: number, end: number): number => (end <= 0 ? 1 : Math.max(0, Math.min(1, reached / end)))

/** The open song's listening end */
export function songListenEnd(): number {
  const m = useStore.getState().midi
  if (!m) return 0
  let last = 0
  for (const t of m.tracks) for (const n of t.notes) last = Math.max(last, n.time + n.duration)
  return listenEnd(last, m.duration)
}

// per song (its key, so a new version saved on the way keeps the count
// only when it's the same music: a new key starts over), for the session
export const useListenThrough = create<{ reached: Record<string, number> }>(() => ({ reached: {} }))

const keyNow = (): string | null => {
  const s = useStore.getState()
  return s.songKey ?? ((s.midi as any)?._filePath ?? null)
}
export function reachedNow(): number {
  const k = keyNow()
  return k ? useListenThrough.getState().reached[k] ?? 0 : 0
}
/** Start the listening over: one song's, or every song's (Dev Tools) */
export function forgetListening(key?: string | null): void {
  useListenThrough.setState(s => ({ reached: key ? { ...s.reached, [key]: 0 } : {} }))
}

// while the strip is out, every moment the song reaches (played, or scrolled
// to) counts
useStore.subscribe((s, prev) => {
  if (!s.lessonArranger.listening || s.currentTime === prev.currentTime) return
  const k = keyNow()
  if (!k) return
  const r = useListenThrough.getState().reached
  if ((r[k] ?? 0) >= s.currentTime) return
  useListenThrough.setState({ reached: { ...r, [k]: s.currentTime } })
})

// "▶ Listen through" in the arranger: the strip starts playing as it opens
// (17. 12.: the ▶ only folded the window, and nothing played)
let playOnOpen = false
export function playWhenStripOpens(): void { playOnOpen = true }
export function takePlayOnOpen(): boolean { const p = playOnOpen; playOnOpen = false; return p }
