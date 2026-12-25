import { restrikeGap, RESTRIKE_GAP_MS } from './restrikeGap'

export function runRestrikeGapTest(): number {
  console.group('[restrikeGap] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  check(restrikeGap(250) === RESTRIKE_GAP_MS, 'eighths at 120: the full gap')
  check(restrikeGap(100) === 50, 'a fast repeat: half lit, half dark')
  check(restrikeGap(20) === 0, 'two tracks a hair apart: one strike')
  for (let ms = 60; ms < 2000; ms += 7) check(restrikeGap(ms) > 0 && restrikeGap(ms) <= ms / 2, `never dark longer than lit (${ms} ms)`)
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
