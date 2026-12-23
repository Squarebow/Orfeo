import { cleanPin, formatPin, newPin } from './pin'

export function runPinTest(): number {
  console.group('[remote pin] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  check(cleanPin('482 917') === '482917', 'spaces are fine')
  check(cleanPin(' 482-917 ') === '482917', 'a dash or spaces around are fine')
  check(cleanPin('48291') === null && cleanPin('4829170') === null, 'five or seven numbers: not a code')
  check(cleanPin('48a917') === null, 'a letter: not a code')
  check(formatPin('482917') === '482 917', 'shown as two groups of three')
  const many = new Set(Array.from({ length: 200 }, () => newPin()))
  check([...many].every((p) => /^\d{6}$/.test(p)), 'six numbers, leading zeros kept')
  check(many.size > 190, 'different each time')
  console.log(`remote pin: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
