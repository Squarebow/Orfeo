// ── Chopped notes: long notes written as rows of short ones ─────────────────
// Some files (grid sequencers, converters) can't write a long note, so a held
// chord comes as a row of short notes on the same keys, each starting the
// moment the last one ends (GitHub #65). Played on a piano that is the same
// chord hammered twelve times a second, which no hand can do. The Lesson
// arranger reads such a piano part with each row as one held note.
//
// Never a really repeated note. Measured 19. 12. over 11,508 files
// (scripts/arranger-audit/chopped.ts): rolls, tremolo and fast guitars are
// written the same way, so the band is never touched, only the piano part;
// and real repeated piano chords reach 8.6 strokes a second. A row is chopped
// only when all of it holds: faster than any hand repeats a key, no silence
// between the pieces, all the same length, and no piece louder than the one
// before (a louder one is a key struck again). Anything slower is left for
// Join notes in the Note Editor (joinNotes.ts), where you choose the notes.
import { dropUnisons, type MergeNote } from './mergeNotes'

/** Strokes closer than this on one key: no hand repeats a key that fast, row
 *  after row (a game tune's echoes sit at 0.095, real piano chords at 0.116) */
export const CHOP_STEP = 0.09
/** A silence or a difference in length smaller than this is rounding */
const EVEN = 0.003
const LOUDER = 0.5 / 127
/** A row this long is what a chopped note looks like; shorter fast rows alone
 *  are an ornament. Once a part is chopped, its short rows are joined too. */
export const CHOP_ROW = 8
/** Chopped rows take at least this many of a part's notes, and this share */
const CHOP_MIN = 24, CHOP_SHARE = 0.05

/** The rows of two or more pieces in notes sorted by time, one stroke per key
 *  and moment. `even`: only pieces of the same length (telling a chopped part
 *  from a played one); once a part is known to be chopped, its pieces may
 *  differ (two parts already merged on one track, each chopped its own way). */
function rowsOf<T extends MergeNote>(notes: T[], even: boolean): T[][] {
  const rows: T[][] = []
  const open = new Map<number, { row: T[]; end: number; step: number }>()
  for (const n of notes) {
    const o = open.get(n.midi)
    const last = o?.row[o.row.length - 1]
    const step = last ? n.time - last.time : 0
    if (o && last && step < CHOP_STEP && n.time - o.end <= EVEN && n.velocity <= last.velocity + LOUDER
      && (!even || o.row.length === 1 || Math.abs(step - o.step) <= EVEN)) {
      if (o.row.length === 1) { o.step = step; rows.push(o.row) }
      o.row.push(n)
      o.end = Math.max(o.end, n.time + n.duration)
    } else open.set(n.midi, { row: [n], end: n.time + n.duration, step: 0 })
  }
  return rows
}

/** Is this part written with its long notes chopped? */
export function isChopped(notes: MergeNote[]): boolean {
  if (notes.length < CHOP_MIN) return false
  const strokes = dropUnisons(notes.map(n => ({ midi: n.midi, time: n.time, duration: n.duration, velocity: n.velocity })))
  const pieces = rowsOf(strokes, true).filter(r => r.length >= CHOP_ROW).reduce((s, r) => s + r.length, 0)
  return pieces >= CHOP_MIN && pieces / strokes.length >= CHOP_SHARE
}

/** Every row made one held note, in place (the first piece, lengthened); a key
 *  struck twice at the same moment is one stroke. Returns how many notes went. */
export function joinChopped<T extends MergeNote>(notes: T[]): number {
  const before = notes.length
  dropUnisons(notes)
  const gone = new Set<T>()
  for (const row of rowsOf(notes, false)) {
    const end = Math.max(...row.map(n => n.time + n.duration))
    row[0].duration = end - row[0].time
    for (const n of row.slice(1)) gone.add(n)
  }
  if (gone.size) {
    const kept = notes.filter(n => !gone.has(n))
    for (let i = 0; i < kept.length; i++) notes[i] = kept[i]
    notes.length = kept.length
  }
  return before - notes.length
}

// the same part is read many times while you choose: read once, the same copy every time
const read = new WeakMap<MergeNote[], MergeNote[] | null>()

/** The part with its chopped notes joined, the part itself unchanged; null when it isn't chopped */
export function heldNotes<T extends MergeNote>(notes: T[]): T[] | null {
  let held = read.get(notes) as T[] | null | undefined
  if (held === undefined) {
    held = null
    if (isChopped(notes)) { held = notes.map(n => ({ ...n })); joinChopped(held) }
    read.set(notes, held)
  }
  return held
}
