// ── The Lesson arranger's step 2: listening to the hands, place by place ────
// The places Orfeo isn't sure of (utils/handCheck.ts) on the main piano roll,
// no Note Editor needed. Each place you say is right is kept per song
// (store › handsHeard), so the count is still there after a save, a restart or
// another song, until Approve makes the song a lesson.
import { create } from 'zustand'
import { useStore } from '../store'
import { loopPlace, passagesOf, startPracticePrep, endHandCheck } from '../utils/handCheck'
import { isLowConfidence } from '../utils/handPreview'
import { pianoSet, rescorePiano } from './pianoSet'
import { approveHands } from './handsSave'
import { forgetListening } from './listenThrough'
import { mergePlaces, nextPlace, placesFor, setPlaces, useHandPlaces, type HandPlace, type PlaceList } from './handPlaces'

const heardOf = (): number[] => { const s = useStore.getState(); return s.songKey ? s.handsHeard[s.songKey] ?? [] : [] }
const notesOf = (tracks: number[]) => tracks.flatMap(i => useStore.getState().midi?.tracks.find(t => t.index === i)?.notes ?? [])
/** The place's notes count as sure: you said so */
const settle = (tracks: number[], p: HandPlace) => {
  for (const n of notesOf(tracks)) if (isLowConfidence(n) && n.time >= p.start - 1e-6 && n.time <= p.end + 1e-6) n.handConfidence = 1
}

/** Read the hands afresh and join what's found onto the song's list of places
 *  (practice/handPlaces.ts), the ones already said right ticked. */
export function startHandsCheck(left: number, right: number): PlaceList {
  rescorePiano([left, right])
  const s = useStore.getState()
  // a piano part Orfeo arranged put every note in its hand on purpose: nothing
  // to be unsure of, only to listen through once and approve
  if ((s.midi as any)?._arranged) for (const n of notesOf([left, right])) if (isLowConfidence(n)) n.handConfidence = 1
  const was = placesFor(s.songKey)
  const places = mergePlaces(was?.places ?? [], passagesOf(left), heardOf())
  for (const p of places) if (p.done) settle([left, right], p)
  // where you were, or the first place still to check
  const list: PlaceList = { places, at: was && was.at < places.length ? was.at : Math.max(0, places.findIndex(p => !p.done)) }
  if (s.songKey) setPlaces(s.songKey, list)
  startPracticePrep(left)
  useStore.setState(st => ({ handCheckRev: st.handCheckRev + 1 }))
  return list
}

/** The open song's places (undefined: not read yet) */
export function useSongPlaces(): PlaceList | undefined {
  const key = useStore(s => s.songKey)
  return useHandPlaces(s => (key ? s.lists[key] : undefined))
}

/** Loop place `i` of the list (paused, ready to play) */
export function showPlace(left: number, i: number): void {
  const key = useStore.getState().songKey
  const list = placesFor(key)
  const p = list?.places[i]
  if (!key || !list || !p) return
  if (list.at !== i) setPlaces(key, { ...list, at: i })
  loopPlace(left, p, i)
}

/** "The hands are right": ticked and kept for this song, then on to the next
 *  place still to check. After the last one the strip goes on to Listen. */
export function confirmPlace(left: number, right: number): void {
  const s = useStore.getState()
  const list = placesFor(s.songKey)
  if (!s.songKey || !list?.places[list.at]) return
  const places = list.places.map((p, i) => (i === list.at ? { ...p, done: true } : p))
  settle([left, right], places[list.at])
  s.setHandsHeard(s.songKey, places.filter(p => p.done).map(p => Math.round(p.start * 1000)))
  const next = nextPlace(places, list.at)
  setPlaces(s.songKey, { places, at: next < 0 ? list.at : next })
  useStore.setState(st => ({ handCheckRev: st.handCheckRev + 1 }))
  if (next < 0) endHandCheck()
  else showPlace(left, next)
}

/** Approve: the same version, a lesson now; the kept places are no longer needed */
export async function approveArrangerHands(left: number, right: number): Promise<boolean> {
  const before = useStore.getState().songKey
  endHandCheck()
  const ok = await approveHands(left, right)
  // the saved song has a key of its own, and the list went along with it
  if (ok) for (const key of [before, useStore.getState().songKey]) if (key) { useStore.getState().setHandsHeard(key, []); setPlaces(key, null) }
  return ok
}

/** "Check the hands again" on a lesson: the Listen strip, always from the
 *  start of the song and paused (19. 12.: it started playing by itself, and
 *  from wherever it had stopped) */
export function checkHandsAgain(): void {
  forgetListening(useStore.getState().songKey)
  useStore.setState(s => ({ currentTime: 0, ...(s.playbackState === 'playing' ? { playbackState: 'paused' as const } : {}) }))
  useStore.getState().setLessonArranger({ listening: true, folded: false })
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
  // `back` is taken down as the strip opens, in one go: to everything that
  // follows the arranger (Focus, arrangerFocus.ts) it was never closed
  setTimeout(() => {
    if (useStore.getState().midi) openLessonArranger(from, { keepFlow: true, folded: true })
    useStore.getState().setLessonArranger({ back: false })
  }, 0)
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
