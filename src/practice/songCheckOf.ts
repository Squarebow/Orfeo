// ── The lesson check of one song, from its tracks ───────────────────────────
// practiceMode.ts › currentSongCheck() runs it on the open song (with the
// player's own track settings); the background reader (handPrescan.worker.ts)
// runs it on each song as read from the file, so the hands it needs are read
// before the Playback Editor ever opens.
import { assignHands, type HandAssignOptions } from '../utils/handAssignment'
import { nameHand, ownHandPair, isPracticePiano } from '../utils/practiceReadiness'
import { checkSong, type SongCheck, type CheckNote, type CheckTrack } from './songCheck'
import type { ParsedNote } from '../types'
import type { MeterFix } from '../utils/meterCheck'
import { heldNotes } from '../utils/choppedNotes'

type Track = CheckTrack & { notes: ParsedNote[] }

/** The tracks with every chopped piano part read as held notes (the band as it
 *  is: a roll or a tremolo is written the same way), and which ones those are */
export function heldPianos<T extends { index: number; group?: string; isDrum?: boolean; notes: ParsedNote[] }>(tracks: T[]): { tracks: T[]; chopped: number[] } {
  const chopped: number[] = []
  const held = tracks.map(t => {
    const notes = t.group === 'piano' && !t.isDrum ? heldNotes(t.notes) : null
    if (!notes) return t
    chopped.push(t.index)
    return { ...t, notes }
  })
  return { tracks: chopped.length ? held : tracks, chopped }
}

/** `asWritten`: chopped notes stay as the file has them (the arranger's tick taken out) */
export function songCheckOf(all: Track[], stavePairs: [number, number][], options: HandAssignOptions, source?: string, meter?: MeterFix | null, asWritten = false): SongCheck {
  const held = heldPianos(all)
  const tracks = asWritten ? all : held.tracks
  // the hands as the file has them: a piano's two staves (upper = right), or
  // tracks named / tagged for one hand
  const hands = new Map<number, 'L' | 'R'>()
  for (const [r, l] of stavePairs) { hands.set(r, 'R'); hands.set(l, 'L') }
  if (!hands.size) for (const t of tracks) { const h = nameHand({ name: t.name }); if (h) hands.set(t.index, h) }
  const read = (notes: CheckNote[]) => assignHands(notes.map(n => ({ midi: n.midi, time: n.time, duration: n.duration })), options).assignments.map(a => ({ ...a.note, hand: a.hand }))
  const pianoTracks = tracks.filter(t => isPracticePiano(t) && t.notes.length)
  const own = ownHandPair(pianoTracks, stavePairs)
  const check = checkSong(tracks, { hands: hands.size ? hands : undefined, own, read, source, meter })
  const chopped = held.chopped.filter(i => check.pianos.includes(i))
  return chopped.length ? { ...check, chopped } : check
}
