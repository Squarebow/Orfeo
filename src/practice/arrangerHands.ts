// ── The Lesson arranger's step 2: listening to the hands, place by place ────
// The places Orfeo isn't sure of (utils/handCheck.ts) on the main piano roll,
// no Note Editor needed. Each place you say is right is kept per song
// (store › handsHeard), so the count is still there after a save, a restart or
// another song, until Approve makes the song a lesson.
import { create } from 'zustand'
import { useStore } from '../store'
import { goToPassage, markPassageCorrect, passagesOf, startPracticePrep, endHandCheck } from '../utils/handCheck'
import { isLowConfidence } from '../utils/handPreview'
import { pianoSet, rescorePiano } from './pianoSet'
import { approveHands } from './handsSave'

const heardOf = (): number[] => { const s = useStore.getState(); return s.songKey ? s.handsHeard[s.songKey] ?? [] : [] }

/** Read the hands afresh, take back the places already said to be right, and
 *  start on the first place left. Returns how many places there were in all. */
export function startHandsCheck(left: number, right: number): { total: number; left: number } {
  rescorePiano([left, right])
  const heard = new Set(heardOf())
  const notes = [left, right].flatMap(i => useStore.getState().midi?.tracks.find(t => t.index === i)?.notes ?? [])
  // a piano part Orfeo arranged put every note in its hand on purpose: nothing
  // to be unsure of, only to listen through once and approve
  if ((useStore.getState().midi as any)?._arranged) for (const n of notes) if (isLowConfidence(n)) n.handConfidence = 1
  let taken = 0
  for (const p of passagesOf(left)) {
    if (!heard.has(Math.round(p.start * 1000))) continue
    taken++
    for (const n of notes) if (isLowConfidence(n) && n.time >= p.start - 1e-6 && n.time <= p.end + 1e-6) n.handConfidence = 1
  }
  startPracticePrep(left)
  const remaining = passagesOf(left).length
  useStore.setState(st => ({ handCheckRev: st.handCheckRev + 1 }))
  // the places said right count as done whether taken back just now or still
  // right from earlier in this session (their notes already sure)
  return { total: remaining + Math.max(taken, heard.size), left: remaining }
}

/** Loop place `i` of the ones left (paused, ready to play) */
export function showPlace(left: number, i: number): void { if (passagesOf(left).length) goToPassage(left, i) }

/** "The hands are right": kept for this song, then on to the next place */
export function confirmPlace(): void {
  const s = useStore.getState()
  const hc = s.handCheck
  if (!hc) return
  const p = passagesOf(hc.track)[hc.index]
  if (p && s.songKey) s.setHandsHeard(s.songKey, [...new Set([...heardOf(), Math.round(p.start * 1000)])])
  markPassageCorrect()
}

/** Approve: the same version, a lesson now; the kept places are no longer needed */
export async function approveArrangerHands(left: number, right: number): Promise<boolean> {
  const key = useStore.getState().songKey
  endHandCheck()
  const ok = await approveHands(left, right)
  if (ok && key) useStore.getState().setHandsHeard(key, [])
  return ok
}

/** The piano tracks being checked together */
export const checkedSet = (track: number): number[] => pianoSet(useStore.getState().tracks, track)

/** Open the Lesson arranger (the Playback Editor's other body) on the open song */
export function openLessonArranger(from: 'practice' | 'editor' | 'library', o: { keepFlow?: boolean; folded?: boolean } = {}): void {
  const s = useStore.getState()
  if (!s.midi) return
  // a fresh start reads the song's steps again (LessonArranger sets them);
  // back from Fix, or another version opened from Ready, keeps this run's steps
  s.setLessonArranger({ open: true, from, folded: !!o.folded, back: false, ...(o.keepFlow ? {} : { flow: null }) })
  s.setMidiEditorOpen(true)
  // setMidiEditorOpen(true) keeps the arranger open; set again in case it was already showing Tracks
  s.setLessonArranger({ open: true })
}

// Fix notes went to the Note Editor: closing it comes back to the place-by-place
// strip, on the same place (17. 12.: back to the hands, never the window)
useStore.subscribe((s, prev) => {
  if (!prev.noteEditorActive || s.noteEditorActive || !s.lessonArranger.back) return
  const from = s.lessonArranger.from
  s.setLessonArranger({ back: false })
  setTimeout(() => openLessonArranger(from, { keepFlow: true, folded: true }), 0)
})

/** The Library's right-click: open the song (if it isn't open) and the arranger on it */
export async function openLessonArrangerFor(path: string, open: (path: string) => Promise<unknown>): Promise<void> {
  const norm = (p: string) => p.split('\\').join('/').toLowerCase()
  if (norm(String((useStore.getState().midi as any)?._filePath ?? '')) !== norm(path)) await open(path)
  openLessonArranger('library')
}

// Dev Tools › Lesson arranger cases: pretend the open song has a fault, to see
// what the arranger says and offers. Session only, saves nothing.
export type ArrangerPretend = 'messy' | 'unplayable' | 'guitar-pro' | 'chopped' | null
export const useArrangerPretend = create<{ pretend: ArrangerPretend }>(() => ({ pretend: null }))
