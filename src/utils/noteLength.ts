/** A note length as printed music writes it: one note value, or two tied ones. */
export interface NoteValue { of: 1 | 2 | 4 | 8 | 16 | 32; mark?: 'dotted' | 'triplet' }
/** wholes: whole notes in front, only from two up. near: the length falls between
 *  note values and this is the closest one. */
export interface NoteLength { wholes: number; notes: NoteValue[]; near: boolean }

const quarters = (v: NoteValue) => 4 / v.of * (v.mark === 'dotted' ? 1.5 : v.mark === 'triplet' ? 2 / 3 : 1)
const PLAIN: NoteValue[] = ([1, 2, 4, 8, 16, 32] as const).flatMap((of): NoteValue[] => of === 32 ? [{ of }] : [{ of, mark: 'dotted' }, { of }])
const TRIPLET: NoteValue[] = ([2, 4, 8, 16] as const).map(of => ({ of, mark: 'triplet' as const }))
/** The longer value first, a quarter or more; the tied one a sixteenth or more */
const TIED = PLAIN.filter(a => a.of <= 4).flatMap(a => PLAIN.filter(b => quarters(b) >= 0.25 && !(b.of === 16 && b.mark) && quarters(b) < quarters(a)).map(b => [a, b]))
const len = (notes: NoteValue[]) => notes.reduce((s, v) => s + quarters(v), 0)
const EXACT = [...PLAIN.map(v => [v]), ...TRIPLET.map(v => [v]), ...TIED]
const NEAR = [...PLAIN.map(v => [v]), ...TIED.filter(([, b]) => quarters(b) >= 0.5 && b.mark !== 'dotted')]

export function noteLength(ticks: number, ppq: number): NoteLength {
  const q = ticks / ppq, slack = Math.max(1 / ppq, 1 / 96)
  let wholes = q >= 8 - slack ? Math.floor((q + slack) / 4) : 0
  const rest = q - wholes * 4
  if (wholes && Math.abs(rest) <= slack) return { wholes, notes: [], near: false }
  const exact = EXACT.find(n => Math.abs(len(n) - rest) <= slack)
  if (exact) return { wholes, notes: exact, near: false }
  const notes = NEAR.reduce((a, b) => Math.abs(len(b) - rest) < Math.abs(len(a) - rest) ? b : a)
  if (wholes && rest < 0.2) return { wholes, notes: [], near: true }
  if (wholes && len(notes) >= 4) return { wholes: ++wholes, notes: [], near: true }
  return { wholes, notes, near: true }
}
