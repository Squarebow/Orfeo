import { noteLengthLabel } from './noteLength'

export function runNoteLengthTest(): number {
  console.group('[noteLength] self-check')
  let pass = 0, fail = 0
  for (const ppq of [96, 120, 384, 480, 960]) {
    const cases: [number, string][] = [
      [ppq, '1/4'], [ppq * 1.5, '3/8'], [ppq / 2, '1/8'], [ppq / 4, '1/16'], [ppq / 8, '1/32'], [ppq * 2, '1/2'], [ppq * 3, '3/4'],
      [ppq * 4, '4/4'], [ppq * 5, '5/4'], [ppq * 6, '6/4'], [ppq * 8, '8/4'], [ppq * 4.5, '9/8'],
      [ppq / 3, '1/12'], [ppq / 6, '1/24'], [ppq * 2 / 3, '1/6'], [ppq * 0.9, '≈ 7/32'], [ppq / 24, '< 1/32'],
    ]
    for (const [ticks, want] of cases) {
      const got = noteLengthLabel(ticks, ppq)
      if (got === want) pass++; else { fail++; console.error(`FAIL ${ticks} of ${ppq}: ${got}, not ${want}`) }
    }
  }
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
