import { listenEnd, heardThrough, heardShare } from './listenThrough'

export function runListenThroughTest(): number {
  console.group('[listenThrough] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  check(listenEnd(200, 230) === 200, 'a song trailing off in silence ends at its last note')
  check(listenEnd(0, 230) === 230, 'no notes read: the file\'s own end')
  check(listenEnd(240, 230) === 230, 'never past the file\'s end')
  check(!heardThrough(0, 200), 'nothing heard yet: no Approve')
  check(!heardThrough(150, 200), 'three quarters through: not yet')
  check(!heardThrough(179, 200), 'just short of 90 %: not yet')
  check(heardThrough(180, 200), '90 % heard: done')
  check(heardThrough(198.6, 200), 'up to the last notes: done')
  check(heardThrough(200, 200), 'to the end: done')
  check(heardThrough(0, 0), 'an empty song never blocks Approve')
  check(heardShare(50, 200) === 0.25 && heardShare(300, 200) === 1 && heardShare(-1, 200) === 0, 'the strip\'s bar stays between empty and full')

  console.log(`  listenThrough: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
