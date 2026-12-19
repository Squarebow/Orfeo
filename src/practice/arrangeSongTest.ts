import { Midi } from '@tonejs/midi'
import { arrangeBytes } from './arrangeSong'
import { madeFrom } from './arranger'
import { readMidi } from '../utils/midiBytes'
import { arrangedIn } from './arrangedMark'

export function runArrangeSongTest(): number {
  console.group('[arrangeSong] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // the Everywhere shape: a band, and a flute's few bars on a track with no instrument set
  const song = new Midi()
  song.header.setTempo(120)
  const add = (name: string, channel: number, program: number, notes: [number, number, number][]) => {
    const t = song.addTrack(); t.name = name; t.channel = channel; t.instrument.number = program
    for (const [midi, time, duration] of notes) t.addNote({ midi, time, duration, velocity: 0.8 })
  }
  const bars = 32
  const CH = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]]
  add('Bass guitar', 1, 33, Array.from({ length: bars * 2 }, (_, i) => [CH[Math.floor(i / 4) % 4][0] - 24, i, 0.9]))
  add('Chorale (1)', 2, 52, Array.from({ length: bars }, (_, i) => CH[Math.floor(i / 2) % 4].map(m => [m, i * 2, 1.9] as [number, number, number])).flat())
  add('Flute (1)', 3, 73, Array.from({ length: bars * 4 }, (_, i) => [72 + (i % 5), i * 0.5, 0.45]))
  add('Flute (2)', 0, 0, Array.from({ length: 26 }, (_, i) => [76 + (i % 3), 40 + i * 0.5, 0.45]))
  add('Drums', 9, 0, Array.from({ length: bars * 4 }, (_, i) => [36, i * 0.5, 0.1]))
  const bytes = song.toArray()
  const FLUTE2 = 3, BASS = 0, CHOIR = 1

  const r = arrangeBytes(bytes, { mode: 'easier', original: 'C:/x/song.mid', programs: { [FLUTE2]: 73 } })
  const out = readMidi(r.bytes)
  const names = out.tracks.map(t => t.name)
  check(['Bass guitar', 'Chorale (1)', 'Flute (1)', 'Flute (2)', 'Drums', 'Piano Right Hand', 'Piano Left Hand'].every(n => names.includes(n)), `the band stays, two hands added: ${names.join(', ')}`)
  check(out.tracks.find(t => t.name === 'Flute (2)')?.instrument.number === 73, 'the fixed sound is saved')
  check(out.tracks.find(t => t.name === 'Drums')?.channel === 9, 'the drums keep their channel')
  const piano = out.tracks.filter(t => t.name.startsWith('Piano '))
  check(piano.every(t => t.channel !== 9 && !out.tracks.some(o => !o.name.startsWith('Piano ') && o.channel === t.channel)), 'the hands get a channel of their own')
  check(piano.every(t => t.notes.length > 0), 'both hands play')
  check(!!arrangedIn((out.header as any).meta), 'still marked as arranged')
  check(out.tracks.find(t => t.name === 'Bass guitar')!.notes.length === bars * 2, 'the band keeps every note')

  const gone = readMidi(arrangeBytes(bytes, { mode: 'easier', leaveOut: [BASS] }).bytes)
  check(!gone.tracks.some(t => t.name === 'Bass guitar'), 'a track left out is gone')

  // a piano part with its long notes chopped (#65): arranged as held notes, the band as it is
  {
    const s = new Midi(); s.header.setTempo(187)
    const pno = s.addTrack(); pno.channel = 0
    const str = s.addTrack(); str.channel = 1; str.instrument.number = 48
    for (let b = 0; b < 12; b++) for (const m of CH[b % 4].flatMap(x => [x - 12, x])) for (let i = 0; i < 24; i++) for (const t of [pno, str]) t.addNote({ midi: m, time: b * 1.92 + i * 0.08, duration: 0.08, velocity: 0.5 })
    const b = s.toArray()
    const held = arrangeBytes(b, { mode: 'easier' }), raw = arrangeBytes(b, { mode: 'easier', asWritten: true })
    check(held.chopped.includes(0) && raw.chopped.includes(0), 'the chopped part is named either way')
    const longest = Math.max(...held.arrangement.notes.map(n => n.duration))
    check(held.arrangement.notes.length * 5 < raw.arrangement.notes.length && longest > 1, `held notes, not rows: ${held.arrangement.notes.length} against ${raw.arrangement.notes.length}, longest ${longest.toFixed(1)} s`)
    check(readMidi(held.bytes).tracks[0].notes.length === str.notes.length, 'the strings keep every note')
    // no piano: the chords come from the strings, named as chopped too
    const b2 = new Midi(b); b2.tracks.splice(0, 1)
    const fromBand = arrangeBytes(b2.toArray(), { mode: 'easier' })
    check(fromBand.chopped.join() === '0', `a chopped band track the piano part is made from is named: ${fromBand.chopped.join()}`)
  }

  // with a piano part: it's rebuilt, so the old piano track goes and the band stays
  const withPiano = new Midi(); withPiano.header.setTempo(120)
  const pt = withPiano.addTrack(); pt.name = 'Piano'; pt.channel = 0; pt.instrument.number = 0
  for (let i = 0; i < 64; i++) { pt.addNote({ midi: 48, time: i * 0.5, duration: 0.4 }); pt.addNote({ midi: 72 + (i % 5), time: i * 0.5, duration: 0.4 }) }
  const bt = withPiano.addTrack(); bt.name = 'Bass'; bt.channel = 1; bt.instrument.number = 33
  for (let i = 0; i < 32; i++) bt.addNote({ midi: 36, time: i, duration: 0.9 })
  const rp = arrangeBytes(withPiano.toArray(), { mode: 'easier' })
  const rpNames = readMidi(rp.bytes).tracks.map(t => t.name)
  check(rp.arrangement.base === 'piano' && !rpNames.includes('Piano') && rpNames.includes('Bass'), `the old piano goes, the band stays: ${rpNames.join(', ')}`)

  const m = madeFrom(r.arrangement)
  check(m.chords.includes(CHOIR) && m.bass.includes(BASS), `made from the choir and the bass ${JSON.stringify(m)}`)
  const swapped = madeFrom(arrangeBytes(bytes, { mode: 'easier', roles: { [CHOIR]: 'colour' } }).arrangement)
  check(!swapped.chords.includes(CHOIR), 'a source taken away by hand is no longer used')

  console.log(`  arrangeSong: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
