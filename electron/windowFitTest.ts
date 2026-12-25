import { fitFactorFor, smallestWindow, MAX_GROW } from './windowFit'

export function runWindowFitTest(): number {
  console.group('[windowFit] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const near = (a: number, b: number) => Math.abs(a - b) < 0.005

  // the everyday sizes stay exactly as they were
  check(fitFactorFor(1920, 1032, true) === 1, 'a maximised 1920 × 1080 window: 1:1')
  check(fitFactorFor(1920, 1080, true) === 1, 'full 1920 × 1080 (taskbar hidden): 1:1')
  check(fitFactorFor(1800, 1000, true) === 1, 'between the small-window and large-screen sizes: 1:1')

  // small windows shrink as before
  check(near(fitFactorFor(1366, 728, true), (1366 - 150) / (1720 - 150)), 'a 1366 laptop shrinks by its width, as before')
  check(fitFactorFor(1366, 728, true) < 1, 'a 1366 laptop shrinks')
  check(near(fitFactorFor(1900, 600, true), 600 / 720), 'a short window shrinks by its height')

  // large screens grow, by the tighter of width and height
  check(near(fitFactorFor(2560, 1392, true), 2560 / 1920), 'a maximised 2560 × 1440 window grows to about 133 %')
  check(near(fitFactorFor(3440, 1392, true), 1392 / 1032), 'an ultrawide grows by its height, not its width')
  check(near(fitFactorFor(2560, 1100, true), 1100 / 1032), 'a wide but short window grows only a little')
  check(fitFactorFor(1920, 1300, true) === 1, 'tall but not wider than 1920: no growth')

  // never past 150 %
  check(MAX_GROW === 1.5, 'the ceiling is 150 %')
  check(fitFactorFor(3840, 2112, true) === 1.5, 'a 4K screen at 100 % stops at 150 %')
  check(fitFactorFor(7680, 4320, true) === 1.5, 'an 8K screen stops at 150 %')

  // switched off: always 1:1
  check(fitFactorFor(1366, 728, false) === 1, 'off: a small window is not shrunk')
  check(fitFactorFor(2560, 1392, false) === 1, 'off: a large screen is not grown')

  // a minimised window reports 0 × 0
  check(fitFactorFor(0, 0, true) === 1, 'zero size: 1:1, never 0')

  // an upright monitor: drawn bigger than its width alone would allow
  check(near(fitFactorFor(1080, 1872, true), (1080 - 150) / (1400 - 150)), 'a maximised 1080 × 1920 upright window: about 74 %')
  check(near(fitFactorFor(1200, 1872, true), (1200 - 150) / (1400 - 150)), 'a 1200 × 1920 upright window: about 84 %')
  check(fitFactorFor(1440, 2512, true) === 1, 'a 1440 × 2560 upright window: 1:1')
  check(near(fitFactorFor(1280, 1280, true), (1280 - 150) / (1720 - 150)), 'a square window: as a wide one')
  let last = 0, jump = 0
  for (let h = 1000; h <= 1600; h += 5) { const f = fitFactorFor(1080, h, true); if (last) jump = Math.max(jump, Math.abs(f - last)); last = f }
  check(jump < 0.01, 'dragging a window from wide to upright never jumps in size')

  // the smallest window never needs more room than a connected screen has
  const size = (...screens: [number, number][]) => { const r = smallestWindow(screens.map(([width, height]) => ({ width, height }))); return `${r.w} × ${r.h}` }
  check(size([1920, 1032]) === '1280 × 680', 'an ordinary screen: 1280 × 680, as before')
  check(size([1080, 1872]) === '1080 × 680', 'an upright 1080 screen: 1080 wide')
  check(size([1920, 1032], [1080, 1872]) === '1080 × 680', 'an upright screen next to an ordinary one: 1080 wide')
  check(size([1093, 574]) === '1093 × 574', 'a small laptop at 125 %: as small as its screen')
  check(size() === '1280 × 680' && size([0, 0]) === '1280 × 680', 'no screen known: 1280 × 680')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
