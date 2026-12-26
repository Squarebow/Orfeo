import { gridStep, snapStart, snapLength, snapStartBefore } from './snapGrid'

export function runSnapGridTest(): number {
  console.group('[snapGrid] self-check')
  let pass = 0, fail = 0
  const is = (got: number, want: number, what: string) => { if (got === want) pass++; else { fail++; console.error(`FAIL ${what}: ${got}, not ${want}`) } }
  is(gridStep(480, 8), 240, '1/8 is an eighth'); is(gridStep(480, 4), 480, '1/4 is a quarter'); is(gridStep(120, 32), 15, '1/32 is a thirty-second')

  is(snapStart(250, 0, 240), 240, 'moves to the nearest eighth')
  is(snapStart(12, 7, 60), 7, 'a note a little off the grid stays when only its key changes')
  is(snapStart(-2, 7, 60), 7, 'a small wobble towards a line changes nothing')
  is(snapStart(-9, 7, 60), 0, 'a real drag does')
  is(snapStart(50, 7, 60), 60, 'and steps on once dragged far enough')
  is(snapStart(-20, 100, 240), 0, 'never before the start')

  is(snapLength(365, 359, 60), 360, 'length: whole eighths'); is(snapLength(400, 359, 60), 420, 'length: the next eighth')
  is(snapLength(355, 359, 60), 359, 'length: its own length is a stop')
  is(snapLength(20, 30, 60), 30, 'a sixteenth keeps its length on a 1/8 grid'); is(snapLength(2, 240, 60), 60, 'never shorter than a step')

  is(snapStartBefore(130, 240, 480, 240), 240, 'start: nearest'); is(snapStartBefore(100, 240, 480, 240), 0, 'start: earlier')
  is(snapStartBefore(470, 240, 480, 240), 240, 'start: never onto the end'); is(snapStartBefore(365, 120, 366, 60), 300, 'start: no sliver left before the end')
  is(snapStartBefore(5, 7, 20, 240), 7, 'start: a short note at the beginning')
  for (const step of [15, 60, 240]) for (let own = 0; own < 500; own += 13) for (let raw = -50; raw < 600; raw += 17) {
    const s = snapStartBefore(raw, own, own + 77, step)
    if (s >= 0 && s < own + 77 && Number.isInteger(s) && snapLength(raw, 77, step) >= 1) pass++; else { fail++; console.error(`FAIL ${raw} ${own} ${step}: ${s}`) }
  }
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
