// ── Merging piano parts: one key is struck once ─────────────────────────────
// Two parts that play the same key at the same moment (a unison, or one part
// doubling another) become one note when merged into one track: a pianist
// strikes that key once. Kept: the longer sound and the louder touch. Without
// this a merged piano reads as "the same key struck twice at once" all through
// (7. 12., a song whose piano came as eight doubling tracks).

/** two parts striking the same key within this are one stroke: the same moment
 *  as a chord's notes (songCheck.ts › TOGETHER); parts played a hair apart
 *  (16 ms in a real file) are still one key struck once */
export const SAME_STROKE = 0.03

export interface MergeNote { midi: number; time: number; duration: number; velocity: number }

/** The notes in time order with each doubled stroke kept once (the list is
 *  sorted and filtered in place, and returned) */
export function dropUnisons<T extends MergeNote>(notes: T[]): T[] {
  notes.sort((a, b) => a.time - b.time)
  const last = new Map<number, T>()
  const kept: T[] = []
  for (const n of notes) {
    const p = last.get(n.midi)
    if (p && n.time - p.time <= SAME_STROKE) {
      if (n.duration > p.duration) p.duration = n.duration
      if (n.velocity > p.velocity) p.velocity = n.velocity
      continue
    }
    last.set(n.midi, n)
    kept.push(n)
  }
  notes.splice(0, notes.length, ...kept)
  return notes
}
