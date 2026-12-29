import { Midi } from '@tonejs/midi'
import { levelFor, levelBytes, songLevel, strike } from './songLevel'

export function runSongLevelTest(): number {
  console.group('[songLevel] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  const all = (v: number, n = 100) => Array.from({ length: n }, () => v)
  check(Math.round(127 * levelFor(all(127))) === 96, 'a song all at full force plays at f')
  check(levelFor(all(80)) === 1 && levelFor([]) === 1, 'a normal song is left alone, an empty one too')
  check(levelFor([...all(35, 60), ...all(80, 40)]) === 1, 'a quiet piece with loud moments is left alone')
  check(Math.round(20 * levelFor(all(20))) === 64, 'a very weak song is lifted')
  check(levelFor(all(2)) === 5, 'but never without end')
  const f = levelFor([...all(120, 80), ...all(60, 20)])
  check(Math.abs(strike(60 / 127, f) * 2 - strike(120 / 127, f)) <= 1, 'loud and soft keep their proportion')

  const m = new Midi()
  for (const ch of [0, 9]) { const t = m.addTrack(); t.channel = ch; for (let i = 0; i < 20; i++) t.addNote({ midi: 40 + i, ticks: i * 240, durationTicks: 200, velocity: 1 }); t.addCC({ number: 64, ticks: 100, value: 1 }); t.addCC({ number: 7, ticks: 0, value: 1 }) }
  const a = m.toArray(), raw = a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength) as ArrayBuffer, before = new Uint8Array(raw.slice(0))
  const level = songLevel(new Midi(raw) as never), out = levelBytes(raw, level), read = new Midi(out)
  check(read.tracks.every(t => t.notes.length === 20 && t.notes.every((n, i) => Math.round(n.velocity * 127) === 96 && n.ticks === i * 240 && n.durationTicks === 200)), 'the bytes: every strike levelled, nothing else moved')
  check(read.tracks.every(t => t.controlChanges[64][0].value === 1 && t.controlChanges[7][0].value === 1), 'pedal and volume untouched')
  check(new Uint8Array(raw).every((x, i) => x === before[i]), "the file's own bytes stay as they are")
  check(levelBytes(raw, level) === out && levelBytes(raw, 1) === raw, 'the same bytes give the same result; a normal song its own')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
