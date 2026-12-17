import { trackLabel, trackHandWords } from './trackLabel'

export function runTrackLabelTest(): number {
  console.group('[trackLabel] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const piano = { gmName: 'Acoustic Grand Piano', trackName: 'Acoustic Grand Piano' }
  check(trackLabel(piano) === 'Acoustic Grand Piano', 'the instrument as the label')
  check(trackHandWords({ ...piano, name: 'Piano Left Hand' }) === 'Left hand', 'the file names the left hand')
  check(trackHandWords({ ...piano, name: 'Piano RH' }) === 'Right hand', 'RH is the right hand')
  check(trackHandWords({ ...piano, name: 'Strings' }) === undefined, 'no hand in the name: nothing added')
  check(trackHandWords({ ...piano, name: 'Piano', practiceHand: 'L' }) === 'Left hand', "practice mode's hand")
  check(trackHandWords({ gmName: 'Acoustic Grand Piano', trackName: 'My Left Hand', name: 'Piano Left Hand' }) === undefined, 'a label that already says the hand: not said twice')
  check(trackHandWords({ gmName: 'Marimba', trackName: 'Marimba', name: 'M #7 Right Hand', group: 'chromatic' }) === undefined, 'not a piano: no hand, whatever the file calls it')
  check(trackHandWords({ ...piano, name: 'M #2 Left Hand', group: 'piano' }) === 'Left hand', 'a piano track still names its hand')
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
