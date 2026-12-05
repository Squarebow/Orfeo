// ── Hands apart (practice mode › Hands) ─────────────────────────────────────
// The user, 5. 12.: in harder pieces the two hands share a key or reach into
// each other's; for a player who finds that hard, a switch in practice mode
// moves those notes an octave apart. Only while practising: the song itself,
// every save and every version keep the notes as written.
//
// Where both hands strike the same key at once, the right hand plays it an
// octave higher; where a left-hand key sounds at or over the right hand's
// lowest, the left hand plays it an octave (or two) lower. A note stays put
// where that octave is off the keyboard or already taken in that hand.
// Only for a song Orfeo rebuilt (Make it easier, practice/rebuildSave.ts):
// a song as it came is always played as it came (the user, 5. 12.).
// Measured over 100 two-staff scores: it touches 34 of them, at most 3 % of
// their notes, the same key at once in 9.
//
// Like "Skip empty bars" (utils/prepareSong.ts), the song gets changed bytes
// (only the moved notes' own note-on / note-off events change, nothing else in
// the file) and the same notes moved, so the sound, the falling notes, the
// keyboard and Orfeo's listening all follow; the bytes it came from stay on
// the song (_unmovedRaw, and _origRaw as the file), the Note Editor and every
// save start from those, and leaving practice mode puts the song back as written.
// Only the notes are swapped (store › swapSongNotes): your tracks, mix,
// place, loop and tempo stay as they are.
import { parseMidi, writeMidi } from 'midi-file'
import { Midi } from '@tonejs/midi'
import { useStore } from '../store'
import { reloadOpenSong } from '../utils/reloadOpenSong'
import type { ParsedMidi } from '../types'
import { foldInto, type KeyRangeLike } from './keyboardReach'

const TOGETHER = 0.03, LOWEST = 21, HIGHEST = 108

export interface HandNote { midi: number; time: number; duration: number }
export interface Move { hand: 'L' | 'R'; note: HandNote; to: number }

/** Where the hands meet, the moves that put them an octave apart */
export function handsApartMoves(R: HandNote[], L: HandNote[]): Move[] {
  const moves: Move[] = []
  const struckWith = (ns: HandNote[], midi: number, n: HandNote) => ns.some(o => o !== n && o.midi === midi && Math.abs(o.time - n.time) <= TOGETHER)
  const sounds = (a: HandNote, b: HandNote) => a.time < b.time + b.duration - TOGETHER && b.time < a.time + a.duration - TOGETHER
  // the right hand first: a key both hands strike at once goes up an octave
  const rNow = R.map(n => {
    if (!struckWith(L, n.midi, n) || n.midi + 12 > HIGHEST || struckWith(R, n.midi + 12, n)) return n
    moves.push({ hand: 'R', note: n, to: n.midi + 12 })
    return { ...n, midi: n.midi + 12 }
  })
  // then the left hand, under the right hand as it now is
  for (const n of L) {
    const over = rNow.filter(r => sounds(r, n))
    if (!over.length) continue
    const low = Math.min(...over.map(r => r.midi))
    if (n.midi < low) continue
    let k = n.midi
    while (k >= low && k - 12 >= LOWEST) k -= 12
    if (k < low && !struckWith(L, k, n)) moves.push({ hand: 'L', note: n, to: k })
  }
  return moves
}

/** The song's bytes with the moves made: each moved note's own note-on and
 *  note-off get the new key, every other byte of the file is as it was.
 *  `track`: the song's track number (non-empty tracks counted, as the player
 *  numbers them); `index`: the note's place in that track. `applied`: the
 *  moves made ("track:index"), so the picture never moves a note the sound didn't. */
export function moveNotesInBytes(raw: ArrayBuffer, moves: { track: number; index: number; to: number }[]): { bytes: ArrayBuffer; applied: Set<string> } {
  const bytes = new Uint8Array(raw)
  const tone = new Midi(bytes)
  const file = parseMidi(bytes)
  // the player's track k is the k-th file track that has notes (midiParser.ts)
  const withNotes = tone.tracks.map((t, i) => (t.notes.length ? i : -1)).filter(i => i >= 0)
  const byTrack = new Map<number, { ticks: number; midi: number; to: number; id: string }[]>()
  const applied = new Set<string>()
  for (const m of moves) {
    const at = withNotes[m.track]
    const n = at !== undefined ? tone.tracks[at].notes[m.index] : undefined
    if (!n) continue
    byTrack.set(at, [...(byTrack.get(at) ?? []), { ticks: n.ticks, midi: n.midi, to: m.to, id: `${m.track}:${m.index}` }])
  }
  // the library drops a format-1 file's empty first track (tempo only), so its
  // track i is the file's track i + shift
  const shift = file.tracks.length - tone.tracks.length
  for (const [at, list] of byTrack) {
    const events = file.tracks[at + shift] as any[]
    if (!events) continue
    let now = 0
    const abs = events.map(e => (now += e.deltaTime))
    for (const mv of list) {
      const on = events.findIndex((e, i) => abs[i] === mv.ticks && e.type === 'noteOn' && e.velocity > 0 && e.noteNumber === mv.midi && !e._moved)
      if (on < 0) continue
      const ch = events[on].channel
      events[on].noteNumber = mv.to
      events[on]._moved = true
      const off = events.findIndex((e, i) => i > on && e.channel === ch && e.noteNumber === mv.midi && !e._moved && (e.type === 'noteOff' || (e.type === 'noteOn' && e.velocity === 0)))
      if (off >= 0) { events[off].noteNumber = mv.to; events[off]._moved = true }
      applied.add(mv.id)
    }
    for (const e of events) delete e._moved
  }
  const out = new Uint8Array(writeMidi(file))
  return { bytes: out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer, applied }
}

// ── Octave in (practice mode › Hands, practice/keyboardReach.ts) ────────────
// The user, 5. 12.: with a keyboard shorter than the song, the notes past its
// ends are played an octave in, and the falling notes move with them, not
// only the lit key. Same way as Hands apart: practice only, the song as
// written never changes. Both can be on; they're made together, from the
// song as written, so switching one never stacks on the other.
export interface PracticeMovesWant {
  apart: boolean
  /** your keyboard's keys, when Octave in is on (null: off) */
  range: KeyRangeLike | null
  /** the song's transpose in practice mode: the keys you play are the notes + shift */
  shift: number
}
/** What a moved song was made for ('' = as written) */
export const movesSig = (w: PracticeMovesWant): string =>
  `${w.apart ? 'apart' : ''}${w.range ? `|in${w.range.low}-${w.range.high}t${w.shift}` : ''}`

/** The song as written (`song`) with what's wanted moved (hands: the practice
 *  tracks and their hand), or null when nothing moves */
export function songWithPracticeMoves(song: ParsedMidi, hands: Record<number, 'L' | 'R'>, want: PracticeMovesWant): { song: ParsedMidi; apart: number; octave: number } | null {
  const raw = song._raw
  if (!raw) return null
  type N = HandNote & { track: number; index: number; hand: 'L' | 'R' }
  const R: N[] = [], L: N[] = []
  const handTracks = Object.keys(hands).map(Number)
  for (const t of song.tracks) {
    if (!handTracks.includes(t.index)) continue
    t.notes.forEach((n, index) => {
      // one track with both hands: each note's own hand
      const h = handTracks.length === 1 && (n.hand === 'L' || n.hand === 'R') ? n.hand : hands[t.index]
      if (h === 'L' || h === 'R') (h === 'R' ? R : L).push({ midi: n.midi, time: n.time, duration: n.duration, track: t.index, index, hand: h })
    })
  }
  const id = (n: N) => `${n.track}:${n.index}`
  const to = new Map<string, number>()      // note → its key now
  const kind = new Map<string, 'apart' | 'octave'>()
  if (want.apart && R.length && L.length) {
    for (const m of handsApartMoves(R, L)) { const n = m.note as N; to.set(id(n), m.to); kind.set(id(n), 'apart') }
  }
  const range = want.range
  if (range) {
    const key = (n: N) => to.get(id(n)) ?? n.midi
    const inRange = (k: number) => k + want.shift >= range.low && k + want.shift <= range.high
    // your keys first: a note Hands apart would push off the keyboard stays where it was written
    for (const n of [...R, ...L]) if (kind.get(id(n)) === 'apart' && !inRange(key(n)) && inRange(n.midi)) { to.delete(id(n)); kind.delete(id(n)) }
    for (const hand of [R, L]) {
      for (const n of hand) {
        const k = key(n)
        if (inRange(k)) continue
        const f = foldInto(k + want.shift, range) - want.shift
        if (f === k) continue
        // a key the same hand already strikes then stays put (one key can't be asked twice at once)
        if (hand.some(o => o !== n && key(o) === f && Math.abs(o.time - n.time) <= TOGETHER)) continue
        to.set(id(n), f); kind.set(id(n), 'octave')
      }
    }
  }
  for (const [k, v] of [...to]) { const [t, i] = k.split(':').map(Number); if (song.tracks.find(x => x.index === t)?.notes[i]?.midi === v) { to.delete(k); kind.delete(k) } }
  if (!to.size) return null
  const { bytes, applied } = moveNotesInBytes(raw, [...to].map(([k, v]) => { const [track, index] = k.split(':').map(Number); return { track, index, to: v } }))
  if (!applied.size) return null
  // the open song as it is (its hands, marks, beat and everything Orfeo knows
  // about it), with only the moved notes' keys changed, and the changed bytes
  // for the sound
  for (const k of [...to.keys()]) if (!applied.has(k)) { to.delete(k); kind.delete(k) }
  const apart = [...kind.values()].filter(v => v === 'apart').length
  const octave = [...kind.values()].filter(v => v === 'octave').length
  const moved: ParsedMidi = {
    ...song,
    tracks: song.tracks.map(t => ({ ...t, notes: t.notes.map((n, i) => { const k = to.get(`${t.index}:${i}`); return k === undefined ? n : { ...n, midi: k } }) })),
    _raw: bytes,
    // the file as written stays the song's own (identity, saving, reloading)
    _origRaw: song._origRaw ?? raw,
    _unmovedRaw: raw,
    _handsApart: apart,
    _octaveIn: octave,
    _movesSig: movesSig(want),
    _unmoved: song,
  }
  return { song: moved, apart, octave }
}

/** The open song with its hands apart, or null when the hands never meet */
export function songWithHandsApart(song: ParsedMidi, hands: Record<number, 'L' | 'R'>): { song: ParsedMidi; moved: number } | null {
  const r = songWithPracticeMoves(song, hands, { apart: true, range: null, shift: 0 })
  return r && r.apart ? { song: r.song, moved: r.apart } : null
}

/** The same song, only practice moves (Hands apart, Octave in) moved or put
 *  back its notes: a session, the review and practice mode carry on as they were */
export function sameSongSwap(a: ParsedMidi | null | undefined, b: ParsedMidi | null | undefined): boolean {
  if (!a || !b || !(a._movesSig || b._movesSig)) return false
  const f = a._origRaw ?? a._raw
  return !!f && f === (b._origRaw ?? b._raw)
}

// songs where nothing moves for a want: looked at once, not again on every change
const nothingToMove = new WeakMap<object, Set<string>>()

/** What the open song should be made for now ('' = as written). `hands`: the
 *  practice tracks (practiceMode.ts › practiceGate) when practising. */
export function wantedMoves(practising: boolean, hands: Record<number, 'L' | 'R'> | null, range: KeyRangeLike | null, shift: number): PracticeMovesWant {
  const s = useStore.getState()
  const song = s.midi
  const free = practising && !s.noteEditorActive && !s.midiEditorOpen && !!hands && !!song
  // Hands apart: only a song Orfeo rebuilt (the user, 5. 12.: a song as it came is played as it came)
  return { apart: free && s.handsApart && !!song?._arranged, range: free && s.octaveIn && range ? range : null, shift }
}
/** Does the open song still need moving or putting back? */
export function movesPending(want: PracticeMovesWant): boolean {
  const song = useStore.getState().midi
  if (!song) return false
  const sig = movesSig(want)
  if (sig === (song._movesSig ?? '')) return false
  const base = song._unmoved ?? song
  return !(nothingToMove.get(base)?.has(sig) && !song._movesSig)
}

/** Make the open song what's wanted: moved from the song as written, or put back */
export async function syncPracticeMoves(want: PracticeMovesWant, hands: Record<number, 'L' | 'R'> | null): Promise<void> {
  const song = useStore.getState().midi
  if (!song || !movesPending(want)) return
  const sig = movesSig(want)
  const base = song._unmoved ?? song
  // the same song, the same place: tracks, mix, where you are, the loop and
  // the speed all stay; playing, it pauses so the change can't jump the sound
  const pause = () => { if (useStore.getState().playbackState === 'playing') useStore.setState({ playbackState: 'paused' }) }
  const putBack = async () => { pause(); if (song._unmoved) useStore.getState().swapSongNotes(song._unmoved); else await reloadOpenSong() }
  if (!sig || !hands) { await putBack(); return }
  if (nothingToMove.get(base)?.has(sig)) { if (song._movesSig) await putBack(); return }
  const r = songWithPracticeMoves(base, hands, want)
  if (!r) {
    nothingToMove.set(base, new Set([...(nothingToMove.get(base) ?? []), sig]))
    if (song._movesSig) await putBack()
    return
  }
  pause()
  useStore.getState().swapSongNotes(r.song)
}
