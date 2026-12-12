import { dropUnisons } from './mergeNotes'

export function runMergeNotesTest(): number {
  console.group('[mergeNotes] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const n = (midi: number, time: number, duration = 0.5, velocity = 0.5) => ({ midi, time, duration, velocity })
  const a = dropUnisons([n(60, 0), n(60, 0.005, 1, 0.9), n(64, 0), n(60, 0.5)])
  check(a.length === 3, `the doubled C is struck once ${a.length}`)
  check(a[0].midi === 60 && a[0].duration === 1 && a[0].velocity === 0.9, 'it keeps the longer sound and the louder touch')
  check(dropUnisons([n(60, 0), n(60, 0.016)]).length === 1, 'two parts a hair apart: one stroke')
  check(dropUnisons([n(60, 0), n(60, 0.2)]).length === 2, 'a key struck again later is a new note')
  check(dropUnisons([n(60, 0), n(72, 0)]).length === 2, 'octaves are two keys')
  console.log(`  mergeNotes: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
