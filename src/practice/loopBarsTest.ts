import { barAt, barsOfLoop, leadInOf, loopOfBars } from './loopBars'

export function runLoopBarsTest(): number {
  console.group('[loopBars] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const bars = [0, 2, 4, 6, 8]   // five bars of 2 s, the song 10 s long
  check(barAt(0, bars) === 1 && barAt(3.9, bars) === 2 && barAt(4, bars) === 3 && barAt(9.9, bars) === 5, 'which bar a moment is in')
  const l = loopOfBars(2, 3, bars, 10)
  check(l.start === 2 && l.end === 6, 'bars 2 to 3: from 2 s to 6 s')
  check(loopOfBars(5, 5, bars, 10).end === 10, 'the last bar ends with the song')
  check(loopOfBars(4, 2, bars, 10).start === 6 && loopOfBars(4, 2, bars, 10).end === 8, 'to before from: just the one bar')
  check(loopOfBars(0, 99, bars, 10).start === 0 && loopOfBars(0, 99, bars, 10).end === 10, 'kept within the song')
  const b = barsOfLoop(2, 6, bars)
  check(b.from === 2 && b.to === 3, 'a loop ending on a bar line: that bar not counted')
  check(barsOfLoop(3, 5, bars).from === 2 && barsOfLoop(3, 5, bars).to === 3, 'a loop across a bar line')
  check(leadInOf(4, bars) === 2, 'the lead-in: a whole bar before the loop')
  check(leadInOf(0, bars) === null, 'a loop from bar 1 has no lead-in')
  check(leadInOf(5.5, bars) === 4 && leadInOf(4.5, bars) === 2, 'a loop from inside a bar: that bar\'s line, or the one before when it\'s too close')
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
