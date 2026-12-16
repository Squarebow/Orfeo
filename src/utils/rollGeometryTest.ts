import { hitLineY, rollGeometry, yAtTime, timeAtY, shownTimes, PLAYHEAD_RATIO } from './rollGeometry'

export function runRollGeometryTest(): number {
  console.group('[rollGeometry] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6
  const H = 600, top = 100

  const on = rollGeometry(H, 1, hitLineY(H, top, true, 690))
  check(near(on.py, H * PLAYHEAD_RATIO), 'playbar on: the line sits a fifth of the way up')
  const off = rollGeometry(H, 1, hitLineY(H, top, false, 690))
  check(near(off.py, 590), `playbar off: the line is the keyboard's top edge ${off.py}`)

  // the notes coming up stay where they are: the top shows the same moment both ways
  check(near(timeAtY(on, 40, 0), timeAtY(off, 40, 0)), 'the top edge shows the same moment with or without the playbar')
  check(near(yAtTime(off, 40, 40), off.py), 'a note sounds as it reaches the hit line')

  // everything that reaches the screen is drawn: top edge to bottom edge
  const s = shownTimes(on, 40, H)
  check(near(s.to, 46) && s.from < 40, `on screen: from below the line to the top ${JSON.stringify(s)}`)
  check(near(yAtTime(on, 40, s.to), 0) && near(yAtTime(on, 40, s.from), H), 'the shown moments reach both edges')

  // clicks and the loop use the same rule as the drawing
  for (const g of [on, off]) check(near(timeAtY(g, 12, yAtTime(g, 12, 15.5)), 15.5), 'a moment drawn is the moment clicked')

  check(near(rollGeometry(H, 2).ahead, 3), 'zoom 2: half as many seconds ahead')
  check(hitLineY(H, top, false, null) === H * PLAYHEAD_RATIO, 'keyboard not measured yet: the playbar line')
  check(hitLineY(H, top, false, 2000) === H - 4 && hitLineY(H, top, false, 0) === 20, 'the line stays on the roll')

  console.log(`  rollGeometry: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
