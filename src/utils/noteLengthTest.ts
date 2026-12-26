import { noteLength } from './noteLength'

export function runNoteLengthTest(): number {
  console.group('[noteLength] self-check')
  let pass = 0, fail = 0
  const say = (ticks: number, ppq: number) => {
    const l = noteLength(ticks, ppq)
    return (l.near ? '~' : '') + [...(l.wholes ? [`${l.wholes}x1`] : []), ...l.notes.map(n => `${n.of}${n.mark === 'dotted' ? '.' : n.mark === 'triplet' ? 't' : ''}`)].join('+')
  }
  // lengths in quarters
  const cases: [number, string][] = [
    [4, '1'], [6, '1.'], [2, '2'], [3, '2.'], [1, '4'], [1.5, '4.'], [0.5, '8'], [0.75, '8.'], [0.25, '16'], [0.125, '32'],
    [4 / 3, '2t'], [2 / 3, '4t'], [1 / 3, '8t'], [1 / 6, '16t'],
    [2.5, '2+8'], [1.25, '4+16'], [3.5, '2.+8'], [5, '1+4'], [7, '1.+4'], [4.5, '1+8'],
    [8, '2x1'], [9, '2x1+4'], [12, '3x1'], [14.5, '3x1+2+8'],
    [1.875, '~2'], [2.9, '~2.'], [5.1, '~1+4'], [0.93, '~4'], [0.03, '~32'], [8.1, '~2x1'], [11.9, '~3x1'],
  ]
  for (const ppq of [96, 120, 384, 480, 960]) for (const [q, want] of cases) {
    const got = say(Math.round(q * ppq), ppq)
    if (got === want) pass++; else { fail++; console.error(`FAIL ${q} quarters at ${ppq}: ${got}, not ${want}`) }
  }
  for (let t = 1; t < 5000; t++) { const l = noteLength(t, 120); if (l.wholes || l.notes.length) pass++; else { fail++; console.error(`FAIL ${t}: nothing shown`) } }
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
