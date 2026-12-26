import { borderPieces, readEditMarks, DEFAULT_EDIT_MARKS, type EditBorder } from './editMarks'

export function runEditMarksTest(): number {
  console.group('[editMarks] self-check')
  let pass = 0, fail = 0
  const check = (ok: boolean, what: string) => { if (ok) pass++; else { fail++; console.error('FAIL ' + what) } }
  check(JSON.stringify(readEditMarks(undefined)) === JSON.stringify(DEFAULT_EDIT_MARKS), 'nothing saved: the defaults')
  check(JSON.stringify(readEditMarks({ selected: 'green', edited: '#00ff00', border: 'wavy', pulse: 1 }))
    === JSON.stringify({ selected: null, edited: '#00ff00', added: null, border: 'dashed', pulse: false }), 'only valid values are kept')

  for (const border of ['solid', 'dashed', 'dotted'] as EditBorder[]) {
    for (const w of [6, 9, 12, 16, 24, 40]) for (const h of [8, 11, 20, 57, 300]) {
      const p = borderPieces(10, 20, w, h, border)
      const inside = p.every(b => b.x >= 10 - 1e-6 && b.y >= 20 - 1e-6 && b.x + b.w <= 10 + w + 1e-6 && b.y + b.h <= 20 + h + 1e-6 && b.w > 0 && b.h > 0)
      check(inside, `${border} ${w}x${h}: stays on the border`)
      const at = (x: number, y: number) => p.some(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
      check(at(10.5, 20.5) && at(10 + w - 0.5, 20.5) && at(10.5, 20 + h - 0.5) && at(10 + w - 0.5, 20 + h - 0.5), `${border} ${w}x${h}: all four corners drawn`)
      const left = p.filter(b => b.x === 10 && b.w === 2 && b.h !== 2 || (border === 'dotted' && b.x === 10)).reduce((s, b) => s + b.h, 0)
      if (border === 'dashed' && h >= 20) check(left < h * 0.85, `dashed ${w}x${h}: has gaps`)
    }
    const long = borderPieces(0, -50000, 14, 100000, border, 0, 900)
    check(long.length > 0 && long.length < 800, `${border}: a very long note draws only what's on screen (${long.length})`)
    check(long.every(b => b.y + b.h >= 0 && b.y <= 900), `${border}: nothing far off screen`)
  }
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
