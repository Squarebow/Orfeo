// ── The Note Editor's grid ──────────────────────────────────────────────────
// Everything in ticks. A note's own place (or length) is always a stop too, next
// to the grid's: a note played a little off the grid stays as it was until you
// drag it closer to the next step, so moving it to another key never shifts it
// in time, and a note shorter than the grid can keep its length.

/** One step of the grid: 1/8 is a real eighth. */
export const gridStep = (ppq: number, divisor: number) => ppq * 4 / divisor

const nearer = (raw: number, own: number, grid: number) => Math.abs(raw - own) <= Math.abs(raw - grid) ? own : grid

/** Where a dragged note starts. */
export function snapStart(raw: number, own: number, step: number): number {
  if (Math.abs(raw - own) < step / 4) return own   // the hand wobbles while moving sideways
  return nearer(raw, own, Math.max(0, Math.round(Math.round(raw / step) * step)))
}

/** How long a note gets when its end is dragged: whole steps, at least one. */
export function snapLength(raw: number, own: number, step: number): number {
  return nearer(raw, own, Math.max(1, Math.round(Math.max(1, Math.round(raw / step)) * step)))
}

/** Where a note starts when its beginning is dragged and its end stays put. */
export function snapStartBefore(raw: number, own: number, end: number, step: number): number {
  let n = Math.max(0, Math.round(raw / step))
  while (n > 0 && end - n * step < step / 2) n--
  const grid = Math.round(n * step)
  return Math.min(grid < end ? nearer(raw, own, grid) : own, end - 1)
}
