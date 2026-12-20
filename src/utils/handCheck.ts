// ── The hands, place by place ───────────────────────────────────────────────
// The Lesson arranger's strip (components/LessonArranger/ListenBar.tsx): each
// place where Orfeo was least sure of the hands becomes the loop, highlighted
// on the piano roll. Your own loop comes back when checking ends.
import { useStore } from '../store'
import { getLowConfidencePassages, type LowConfidencePassage } from './handPreview'
import { pianoSet } from '../practice/pianoSet'

// a little air either side, so the loop doesn't clip the passage's first note
const PAD_SEC = 0.15

let savedLoop: { loopStart: number | null; loopEnd: number | null; loopRegionActive: boolean } | null = null
// The tracks checked together: a song's piano is one instrument, whether it
// comes as one track or two (practice/pianoSet.ts)
const groupOf = (track: number): number[] => pianoSet(useStore.getState().tracks, track)
const notesOf = (track: number) => groupOf(track)
  .flatMap(i => useStore.getState().midi?.tracks.find(t => t.index === i)?.notes ?? [])
  .sort((a, b) => a.time - b.time)
export const passagesOf = (track: number): LowConfidencePassage[] => getLowConfidencePassages(notesOf(track))

/** One place looped on the roll, paused at its start (the Lesson arranger gives
 *  its own places, which may be no passage any more: practice/handPlaces.ts) */
export function loopPlace(track: number, p: { start: number; end: number }, index: number): void {
  const s = useStore.getState()
  if (!savedLoop) savedLoop = { loopStart: s.loopStart, loopEnd: s.loopEnd, loopRegionActive: s.loopRegionActive }
  const start = Math.max(0, p.start - PAD_SEC)
  useStore.setState({
    loopStart: start, loopEnd: Math.min(p.end + PAD_SEC, s.midi?.duration || Infinity), loopRegionActive: true,
    currentTime: start,
    ...(s.playbackState === 'playing' ? { playbackState: 'paused' as const } : {}),
    handCheck: { track, index },
  })
}

/** Play the passage on a loop, or pause it */
export function togglePassagePlay(): void {
  const s = useStore.getState()
  if (s.playbackState === 'playing') { useStore.setState({ playbackState: 'paused' }); return }
  const t = s.loopStart !== null && s.loopEnd !== null && (s.currentTime < s.loopStart || s.currentTime >= s.loopEnd) ? s.loopStart : s.currentTime
  useStore.setState({ currentTime: t, playbackState: 'playing' })
}

// A new or reloaded song ends the check: its loop was cleared with it, so
// nothing to put back. Closing the Note Editor ends it with your loop back.
useStore.subscribe((s, prev) => {
  if (s.midi !== prev.midi && (s.handCheck || savedLoop)) { savedLoop = null; useStore.setState({ handCheck: null }); return }
  if (prev.noteEditorActive && !s.noteEditorActive) endHandCheck()
})

/** Done: your own loop back */
export function endHandCheck(): void {
  const s = useStore.getState()
  if (!s.handCheck && !savedLoop) return
  const back = savedLoop ?? { loopStart: null, loopEnd: null, loopRegionActive: false }
  savedLoop = null
  useStore.setState({ ...back, handCheck: null })
}
