import { HeldControls } from './heldControls'

export function runHeldControlsTest(): number {
  console.group('[heldControls] self-check')
  let pass = 0, fail = 0
  const check = (got: unknown, want: unknown, m: string) => {
    if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.error('FAIL:', m, JSON.stringify(got)) }
  }
  const h = new HeldControls()
  h.set('a', 64, 127); h.set('b', 64, 0)
  check(h.release('a'), [[64, 0]], 'unplugged with the pedal down, another keyboard connected: the pedal comes up')
  check(h.isDown(64), false, 'and shows as up')

  h.set('a', 64, 127); h.set('b', 64, 100)
  check(h.release('a'), [[64, 100]], 'the other keyboard holds its pedal too: it stays down')
  check(h.isDown(64), true, 'still down')
  check(h.release('b'), [[64, 0]], 'then up with the last one')

  h.set('a', 64, 127); h.set('a', 64, 0); h.set('a', 11, 127); h.set('a', -1, 8192)
  check(h.release('a'), [], 'everything already at rest: nothing to send')
  h.set('a', -1, 100); h.set('b', 1, 40)
  check(h.release('a'), [[-1, 8192]], 'only its own wheel goes back')
  check(h.release('nobody'), [], 'a keyboard that moved nothing')
  check(h.release(), [[1, 0]], 'all of them')
  check(h.keyboards(), [], 'and none is left')
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
