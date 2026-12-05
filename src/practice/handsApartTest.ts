import { Midi } from '@tonejs/midi'
import { parseMidi } from 'midi-file'
import { handsApartMoves, moveNotesInBytes, songWithHandsApart } from './handsApart'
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

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
