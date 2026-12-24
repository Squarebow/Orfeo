import { encode, decode, stateDiff, songPayload, SongTracker } from './mirror'
import type { ParsedMidi } from '../types'

export function runRemoteMirrorTest(): number {
  console.group('[remote mirror] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // ── values survive the trip as JSON: Sets, Maps, undefined ───────────────
  const v = { keys: new Set([60, 64]), colors: new Map([[60, '#f00']]), gone: undefined, n: 3, s: 'x', arr: [1, { a: new Set([1]) }] }
  const back = decode(JSON.parse(JSON.stringify(encode(v)))) as typeof v
  check(back.keys instanceof Set && back.keys.has(64) && back.keys.size === 2, 'Set survives')
  check(back.colors instanceof Map && back.colors.get(60) === '#f00', 'Map survives (number keys too)')
  check('gone' in back && back.gone === undefined, 'undefined field survives as undefined')
  check(back.n === 3 && back.s === 'x' && (back.arr[1] as any).a instanceof Set, 'nested values survive')
  check(encode(new ArrayBuffer(8)) === null, 'bytes are never sent')

  // ── only changed fields, never functions or excluded ones ────────────────
  const fn = () => {}
  const prev = { a: 1, b: [1], c: 'x', currentTime: 1, act: fn }
  const same = { ...prev }
  check(stateDiff(prev, same, new Set(['currentTime'])) === null, 'nothing changed → nothing sent')
  const next = { ...prev, b: [1], currentTime: 9, act: () => {} }
  const d = stateDiff(prev, next, new Set(['currentTime']))
  check(!!d && Object.keys(d).join() === 'b', `only the changed field, got ${d && Object.keys(d)}`)
  const removed = stateDiff({ a: 1, z: 2 }, { a: 1 }, new Set())
  check(!!removed && 'z' in removed && removed.z === undefined, 'a field that went away is sent as undefined')

  // ── the song: no bytes, no hidden copy of the unmoved song ──────────────
  const midi = {
    fileName: 'a.mid', duration: 10, bpm: 120, timeSignatureNumerator: 4, timeSignatureDenominator: 4,
    tracks: [{ notes: [{ midi: 60, time: 0, duration: 1, velocity: 0.8 }] }], noteCount: 1,
    _raw: new ArrayBuffer(100), _origRaw: new ArrayBuffer(100), _unmovedRaw: new ArrayBuffer(4),
    _unmoved: { fileName: 'b' }, _barTimes: [0, 2, 4],
  } as unknown as ParsedMidi
  const p = songPayload(midi) as any
  check(p._raw === undefined && p._origRaw === undefined && p._unmovedRaw === undefined && p._unmoved === undefined, 'bytes and the unmoved copy left out')
  check(p.tracks[0].notes[0].midi === 60 && p._barTimes[2] === 4, 'notes and bar times kept')
  check((midi as any)._raw instanceof ArrayBuffer, 'the computer’s own song is untouched')

  // ── watch-out 1: a new or edited song is always sent again ──────────────
  const t = new SongTracker()
  check(t.changed(midi) === true, 'first song → send')
  check(t.changed(midi) === false, 'same song → don’t send again')
  const edited = { ...midi } as ParsedMidi
  check(t.changed(edited) === true, 'edited song (new object) → send again')
  check(t.changed(null) === true && t.changed(null) === false, 'song closed → send once')
  check(t.version > 0, 'each sent song gets a new version number')

  console.log(`remote mirror: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
