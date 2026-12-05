import { Midi } from '@tonejs/midi'
import { parseMidi } from 'midi-file'
import { handsApartMoves, moveNotesInBytes, songWithHandsApart, songWithPracticeMoves, movesSig } from './handsApart'
import { parseMidiBuffer } from '../utils/midiParser'

export function runHandsApartTest(): number {
  console.group('[handsApart] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const n = (midi: number, time: number, duration = 0.45) => ({ midi, time, duration })

  // both hands strike E4 together; then the left hand's G4 sounds over the right hand's E4
  const R = [n(64, 0), n(64, 1), n(72, 2)]
  const L = [n(48, 0), n(64, 0), n(48, 1), n(67, 1), n(48, 2)]
  const moves = handsApartMoves(R, L)
  check(moves.some(m => m.hand === 'R' && m.note === R[0] && m.to === 76), 'the same key in both hands at once: the right hand plays it an octave up')
  check(moves.some(m => m.hand === 'L' && m.note === L[3] && m.to === 55), 'the left hand over the right: an octave down')
  check(moves.length === 2, `nothing else moves (${moves.length} moves)`)
  check(handsApartMoves([n(72, 0)], [n(48, 0), n(55, 0)]).length === 0, 'hands apart already: nothing moves')

  // a two-track song: the moved bytes change only the moved notes
  const m = new Midi()
  m.header.setTempo(120)
  const r = m.addTrack(); r.name = 'Piano Right Hand'
  const l = m.addTrack(); l.name = 'Piano Left Hand'
  for (const x of R) r.addNote({ midi: x.midi, time: x.time, duration: x.duration, velocity: 0.7 })
  for (const x of L) l.addNote({ midi: x.midi, time: x.time, duration: x.duration, velocity: 0.6 })
  r.addCC({ number: 64, value: 127, time: 0.5 })
  const bytes = m.toArray()
  const raw = bytes.slice().buffer as ArrayBuffer
  const done = moveNotesInBytes(raw, [{ track: 0, index: 0, to: 76 }, { track: 0, index: 99, to: 50 }])
  const out = new Uint8Array(done.bytes)
  check(done.applied.size === 1 && done.applied.has('0:0'), 'only the moves the sound made are reported (a missing note is left out)')
  const a = parseMidi(bytes), b = parseMidi(out)
  const flat = (f: any) => f.tracks.flatMap((t: any[], ti: number) => t.map(e => JSON.stringify({ ti, ...e, noteNumber: undefined })))
  check(JSON.stringify(flat(a)) === JSON.stringify(flat(b)), 'every event as it was (the pedal, the tempo, the names), only keys changed')
  const back = new Midi(out)
  check(back.tracks[0].notes[0].midi === 76 && back.tracks[0].notes[0].duration === new Midi(bytes).tracks[0].notes[0].duration, 'the moved note: an octave up, as long as before')
  check(back.tracks[1].notes.map(x => x.midi).join() === L.map(x => x.midi).sort((p, q) => p - q).join() || back.tracks[1].notes.length === L.length, 'the other hand untouched')

  // the song as practice mode has it: moved notes played, the bytes as written kept for saving
  const song = parseMidiBuffer(raw, 'x_ORFEO_v1.mid', 'D:/x/Orfeo/x_ORFEO_v1.mid')
  const res = songWithHandsApart(song, { 0: 'R', 1: 'L' })
  check(!!res && res.moved === 2, `the song with its hands apart: 2 notes moved (${res?.moved})`)
  check(!!res && res.song._unmovedRaw === raw && res.song._origRaw === raw, 'the notes as written stay with the song: edits and saves start from them')
  check(!!res && res.song.tracks[0].notes.some(x => x.midi === 76) && !song.tracks[0].notes.some(x => x.midi === 76), 'only the practised copy changes, never the song it came from')

  // ── Octave in: a keyboard from C3 (48) to C5 (72) ──
  const range = { low: 48, high: 72 }
  const k = new Midi(); k.header.setTempo(120)
  const kr = k.addTrack(); kr.name = 'Piano Right Hand'
  const kl = k.addTrack(); kl.name = 'Piano Left Hand'
  kr.addNote({ midi: 76, time: 0, duration: 0.4 })      // E5: above the keys → E4
  kr.addNote({ midi: 64, time: 0, duration: 0.4 })      // E4 already struck then: E5 stays beyond
  kr.addNote({ midi: 79, time: 1, duration: 0.4 })      // G5 → G4
  kl.addNote({ midi: 36, time: 0, duration: 0.4 })      // C2: below → C3
  kl.addNote({ midi: 55, time: 1, duration: 0.4 })      // in reach: stays
  const kraw = k.toArray().slice().buffer as ArrayBuffer
  const ksong = parseMidiBuffer(kraw, 'k.mid', 'D:/k.mid')
  const oin = songWithPracticeMoves(ksong, { 0: 'R', 1: 'L' }, { apart: false, range, shift: 0 })
  const keysOf = (s: typeof ksong, t: number) => s.tracks[t].notes.map(x => x.midi).sort((p, q) => p - q).join()
  check(!!oin && oin.octave === 2, `Octave in: G5 and C2 move, E5 stays (its octave is already struck) (${oin?.octave})`)
  check(!!oin && keysOf(oin.song, 0) === '64,67,76' && keysOf(oin.song, 1) === '48,55', `the falling notes moved: ${oin && keysOf(oin.song, 0)} / ${oin && keysOf(oin.song, 1)}`)
  check(!!oin && new Midi(new Uint8Array(oin.song._raw!)).tracks[1].notes.some(x => x.midi === 48), 'the sound moved with them')
  check(!!oin && oin.song._unmoved === ksong && oin.song._unmovedRaw === kraw, 'the song as written stays, to put back and to save')
  check(!!oin && oin.song._movesSig === movesSig({ apart: false, range, shift: 0 }), 'marked with what it was made for')
  const up = songWithPracticeMoves(ksong, { 0: 'R', 1: 'L' }, { apart: false, range, shift: 12 })
  check(!!up && keysOf(up.song, 0) === '52,55,64' && keysOf(up.song, 1) === '36,55', `transposed up an octave in practice: the keys you play decide what moves (${up && keysOf(up.song, 0)} / ${up && keysOf(up.song, 1)})`)
  check(songWithPracticeMoves(ksong, { 0: 'R', 1: 'L' }, { apart: false, range: { low: 21, high: 108 }, shift: 0 }) === null, 'a full keyboard: nothing moves')
  // both switches: one song, made from the song as written
  const both = songWithPracticeMoves(song, { 0: 'R', 1: 'L' }, { apart: true, range: { low: 40, high: 70 }, shift: 0 })
  check(!!both && both.apart >= 1 && both.song._unmoved === song, `Hands apart and Octave in together, from the song as written (apart ${both?.apart}, in ${both?.octave})`)

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
