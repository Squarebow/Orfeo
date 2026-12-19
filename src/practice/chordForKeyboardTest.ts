import { voicingOf } from './chordForKeyboard'

export function runChordForKeyboardTest(): number {
  console.group('[chordForKeyboard] self-check')
  let pass = 0, fail = 0
  const eq = (a: unknown, b: unknown, m: string) => { JSON.stringify(a) === JSON.stringify(b) ? pass++ : (fail++, console.error('FAIL:', m, a)) }
  const c = [0, 4, 7], clean = [60, 64, 67], compact = () => clean
  eq(voicingOf(c, 0, [64, 48, 55], compact), [48, 55, 64], 'your part plays the chord: its own notes')
  eq(voicingOf(c, 0, [48, 55], compact), clean, 'only two of its notes: a clean position')
  eq(voicingOf(c, 4, [48, 52, 55], compact), clean, 'the name says another bass: the named one')
  eq(voicingOf(c, 0, [48, 52, 55, 62], compact), clean, 'a note that is not in the chord: never a different chord')
  eq(voicingOf(c, 0, [], compact), clean, 'nothing to play there')
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
