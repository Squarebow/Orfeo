import { explorerFitScale, explorerCornerScale, explorerScaleInRange, EXPLORER_MIN_SCALE, EXPLORER_FIT_GAP } from './explorerScale'

export function runExplorerScaleTest(): number {
  console.group('[explorerScale] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9

  // Fitting above the chord display (numbers measured on a 110 % app zoom)
  check(explorerFitScale(729, 44, 900) === 1, 'room to spare: full size')
  check(near(explorerFitScale(729, 44, 771), (771 - 44 - EXPLORER_FIT_GAP) / 729), 'a little short: shrinks just enough')
  check(explorerFitScale(729, 44, 771) * 729 + 44 + EXPLORER_FIT_GAP <= 771 + 1e-9, 'and then its bottom clears the chord display')
  check(explorerFitScale(729, 44, 500) === EXPLORER_MIN_SCALE, 'far too short: never below the readable size')
  check(explorerFitScale(0, 44, 771) === 1 && explorerFitScale(NaN, 44, 771) === 1, 'not measured yet: full size')

  // Dragging the corner
  check(explorerCornerScale(1, 1000, 700, -100, 0) === 0.9, 'dragging left by a tenth: 90 %')
  check(explorerCornerScale(1, 1000, 700, 0, -70) === 0.9, 'dragging up by a tenth: 90 %')
  check(explorerCornerScale(1, 1000, 700, -100, -7) === 0.9, 'the direction that moved further decides')
  check(explorerCornerScale(1, 1000, 700, -500, -500) === EXPLORER_MIN_SCALE, 'no smaller than 85 %')
  check(explorerCornerScale(0.9, 900, 630, 400, 400) === 1, 'no larger than 100 %')
  check(near(explorerCornerScale(0.9, 900, 630, 50, 0), 0.95), 'growing back from 90 %')
  check(explorerCornerScale(0.9, 0, 0, 10, 10) === 0.9, 'nothing measured: stays as it was')

  // A kept size, read back
  check(explorerScaleInRange(0.92) === 0.92, 'a kept size stays')
  check(explorerScaleInRange(0.5) === EXPLORER_MIN_SCALE && explorerScaleInRange(3) === 1, 'out of range: brought inside')
  check(explorerScaleInRange('x') === 1 && explorerScaleInRange(undefined) === 1 && explorerScaleInRange(NaN) === 1, 'unreadable: full size')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
