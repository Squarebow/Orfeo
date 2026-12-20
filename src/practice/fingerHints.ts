import { create } from 'zustand'
import { useStore } from '../store'
import { FINGER_VERSION } from '../utils/fingering'
import { suggestFingering } from './suggestFingering'
import { currentSongPractice } from './practiceMode'
import { isHomogeneousHandTrack, practicePartHand } from '../utils/handColors'

// ── Suggested fingering on the song (Settings › Practice › Fingering) ───────
// Off by default. When on, each hand of the practice part gets a suggested
// finger for every note you haven't fingered yourself (practice/
// suggestFingering.ts), kept on the note as `fingerHint`, never saved into the
// file. Wherever fingering shows (the keyboard, the score, a lighted keyboard
// that lights per finger), your own number wins and a suggestion is drawn so
// you can tell it's one. Worked out again when the song, its hands, your own
// fingering or the hand size change.

type HNote = { hand?: 'L' | 'R'; midi: number; time: number; duration: number; finger?: number; fingerHint?: number }

/** Bumped when the suggestions change, so whatever shows them redraws */
export const useFingerHints = create<{ v: number }>(() => ({ v: 0 }))

/** The finger to show for a note: your own, else a suggestion when they're on */
export function shownFinger(n: { finger?: number; fingerHint?: number }, hintsOn = useStore.getState().fingerHints): { finger: number; suggested: boolean } | null {
  if (n.finger) return { finger: n.finger, suggested: false }
  if (hintsOn && n.fingerHint) return { finger: n.fingerHint, suggested: true }
  return null
}

/** The suggestions for one track, hand by hand: a track holding both hands (a
 *  song tried as it is) has each hand fingered on its own, never all of it as one */
export function hintsFor<N extends { hand?: 'L' | 'R' }>(notes: N[], partHand: 'L' | 'R', finger: (part: N[], hand: 'L' | 'R') => (number | undefined)[]): (number | undefined)[] {
  const out: (number | undefined)[] = notes.map(() => undefined)
  const oneHand = isHomogeneousHandTrack(notes)
  for (const hand of ['L', 'R'] as const) {
    const at = notes.map((_, i) => i).filter(i => practicePartHand(partHand, notes[i], oneHand) === hand)
    if (at.length) finger(at.map(i => notes[i]), hand).forEach((f, k) => { out[at[k]] = f })
  }
  return out
}

let lastKey = ''
// the notes the numbers were put on: the same song opened again brings new ones,
// still without numbers (20. 12., the user: none showed after opening a song twice)
let lastNotes: unknown[] = []
function update() {
  const s = useStore.getState()
  // the practice part's hands; outside practice mode, the hand tracks of a song
  // ready for practice (so the Note Editor can show the suggestions too)
  let parts = s.tracks.filter(t => t.practicePart && t.practiceHand).map(ts => ({ index: ts.index, hand: ts.practiceHand! }))
  if (!parts.length && s.fingerHints) {
    const sp = currentSongPractice()
    if (sp?.state === 'ready' || sp?.state === 'check') parts = [{ index: sp.left, hand: 'L' }, { index: sp.right, hand: 'R' }]
    else if (sp?.state === 'one-hand') parts = [{ index: sp.track, hand: sp.hand }]
  }
  const tracks = parts.map(ts => ({ ts: { index: ts.index, practiceHand: ts.hand }, notes: (s.midi?.tracks.find(t => t.index === ts.index)?.notes ?? []) as HNote[] }))
  // transposed, you play other keys (other black keys): fingered as you play it
  const shift = s.detectedKey?.transpose ?? 0
  const songKey = s.detectedKey ? { tonic: (((s.detectedKey.semitone + shift) % 12) + 12) % 12, minor: s.detectedKey.isMinor } : undefined   // for the scale tables
  const key = [s.fingerHints, s.handSize, FINGER_VERSION.n, songKey ? `${songKey.tonic}${songKey.minor}` : '', shift, s.midi ? (s.midi as any)._filePath ?? s.midi.fileName : '',
    ...tracks.map(x => `${x.ts.index}${x.ts.practiceHand}${x.notes.length}`)].join('|')
  if (key === lastKey && tracks.every((x, i) => x.notes === lastNotes[i])) return
  lastKey = key
  lastNotes = tracks.map(x => x.notes)
  for (const { ts, notes } of tracks) {
    if (!s.fingerHints) { for (const n of notes) delete n.fingerHint; continue }
    const hint = hintsFor(notes, ts.practiceHand!, (part, hand) => suggestFingering(part.map(n => ({ midi: n.midi + shift, time: n.time, dur: n.duration, finger: n.finger })), hand, s.handSize, songKey))
    notes.forEach((n, i) => { if (!n.finger && hint[i]) n.fingerHint = hint[i]; else delete n.fingerHint })
  }
  useFingerHints.setState(h => ({ v: h.v + 1 }))
}

useStore.subscribe((s, prev) => {
  if (s.fingerHints !== prev.fingerHints || s.handSize !== prev.handSize || s.midi !== prev.midi || s.tracks !== prev.tracks || s.detectedKey !== prev.detectedKey) update()
})
update()
