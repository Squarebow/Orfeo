import { beyondReach, foldInto, foldToKeyboard } from './keyboardReach'
import type { Expected } from './matcher'

export function runKeyboardReachTest(): number {
  console.group('[keyboardReach] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const e = (midi: number, time: number, hand: 'L' | 'R'): Expected => ({ midi, time, hand, bar: 1 })
  const range = { low: 48, high: 84 }   // a 37-key keyboard, C3 to C6

  const part = [e(36, 0, 'L'), e(43, 0, 'L'), e(48, 0, 'L'), e(72, 0, 'R'), e(88, 1, 'R'), e(91, 2, 'R')]
  const r = beyondReach(part, range)
  check(r.L.below === 2 && r.L.above === 0, 'two left-hand notes below the keyboard')
  check(r.R.above === 2 && r.R.below === 0, 'two right-hand notes above it')
  check(r.low === 48 && r.high === 84, 'the keyboard is named with them')

  check(foldInto(36, range) === 48, 'C2 → C3, an octave in')
  check(foldInto(31, range) === 55, 'G1 → G3, two octaves in')
  check(foldInto(88, range) === 76, 'E6 → E5')
  check(foldInto(60, range) === 60, 'a key the keyboard has stays')

  const folded = foldToKeyboard(part, range)
  check(folded.every(x => x.midi >= 48 && x.midi <= 84), 'every note within reach')
  check(folded.filter(x => x.midi === 48 && x.time === 0 && x.hand === 'L').length === 1, 'C2 moved onto the C3 the left hand already plays: asked for once, not twice')
  check(folded.length === part.length - 1, 'only that one left out')
  check(folded.some(x => x.midi === 55 && x.hand === 'L'), 'G2 → G3')
  check(folded.every((x, i) => i === 0 || folded[i - 1].time <= x.time), 'in time order')
  check(foldToKeyboard(part, range) !== part && part[0].midi === 36, 'the song itself is left as it is')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
