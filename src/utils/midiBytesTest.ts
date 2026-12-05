import { Midi } from '@tonejs/midi'
import { midiBytes, keyFromBroken, readMidi } from './midiBytes'
import { parseMidiBuffer } from './midiParser'

export function runMidiBytesTest(): number {
  console.group('[midiBytes] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  const song = (keys: { key: string; scale: string; ticks: number }[]) => {
    const m = new Midi()
    m.header.keySignatures.push(...keys as any)
    m.addTrack().addNote({ midi: 67, time: 0, duration: 1 })
    return m
  }
  const ab = (u: Uint8Array) => u.slice().buffer as ArrayBuffer

  // every key, through a save and back
  const all = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']
  const back = new Midi(midiBytes(song(all.map((key, i) => ({ key, scale: i % 2 ? 'minor' : 'major', ticks: i * 480 }))))).header.keySignatures
  check(back.map(k => k.key).join() === all.join() && back.every((k, i) => k.scale === (i % 2 ? 'minor' : 'major')), 'every key, flats to sharps, major and minor: saved and read back as written')
  check((parseMidiBuffer(ab(midiBytes(song([{ key: 'G', scale: 'major', ticks: 0 }]))), 'g.mid') as any)._keySignature?.key === 'G', 'a song in G, saved: opens in G')

  // a version saved before the fix (the library's own write): its key is read back
  const broken = song([{ key: 'G', scale: 'major', ticks: 0 }]).toArray()
  check(keyFromBroken(broken)?.key === 'G', 'saved before the fix: G read back from the wrongly written key')
  check((parseMidiBuffer(ab(broken), 'old.mid') as any)._keySignature?.key === 'G', 'a version saved before the fix: opens in G again')
  check(keyFromBroken(midiBytes(song([{ key: 'D', scale: 'major', ticks: 0 }]))) === null, 'a key written right: not mistaken for a broken one')
  // saved again (Approve, Save & Reload): the old version keeps its key, never C
  const twoKeys = song([{ key: 'G', scale: 'major', ticks: 0 }, { key: 'Eb', scale: 'minor', ticks: 960 }]).toArray()
  const resaved = new Midi(midiBytes(readMidi(twoKeys))).header.keySignatures
  check(resaved.map(k => `${k.key} ${k.scale}`).join() === 'G major,Eb minor', 'a version saved before the fix, saved again: G, then E flat minor, as written')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
