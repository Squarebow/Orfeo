import { timingCheck } from './timingCheck'

export function runTimingCheckTest(): number {
  console.group('[timingCheck] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  // bars of 2 s, beats of 0.5 s; a piano starting at `start`, eighth notes for a while
  const song = (start: number): any => {
    const bars = Array.from({ length: 30 }, (_, i) => i * 2)
    const beats = Array.from({ length: 120 }, (_, i) => i * 0.5)
    const notes = Array.from({ length: 80 }, (_, i) => ({ midi: 60 + (i % 5), time: start + i * 0.25, duration: 0.2 }))
    return { tracks: [{ isDrum: false, notes }], _barTimes: bars, _beatTimes: beats, _tempoMap: [{ bpm: 120, time: 0 }], duration: 60 }
  }
  const o = { kept: false, dismissed: false, skipping: false, keepCountIn: false }
  check(timingCheck(song(4.2), o).silentSec === 4, 'four seconds of silence before the music: said')
  check(timingCheck(song(0), o).silentSec === null, 'the music from the start: nothing said')
  check(timingCheck(song(1.5), o).silentSec === null, 'a bar of breath: not worth a word')
  check(timingCheck(song(4.2), { ...o, skipping: true }).silentSec === null, 'already skipped: nothing said')
  check(timingCheck(song(0), o).tempo === null, 'notes on the grid: the bar lines fit')
  check(timingCheck(song(0), { ...o, kept: true }).tempo === null, 'a kept tap tempo: not judged again')
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
