// ── Where the falling notes sit on the piano roll ───────────────────────────
// One rule for everything drawn on the roll and every click on it: the notes,
// the bar lines, the yellow loop, the Note Editor's clicks and drags.
//
// "Now" is the hit line: the playbar, a fifth of the way up, or with the
// playbar off the keyboard's top edge. The roll's top edge always shows the
// same moment ahead (VISIBLE_SECONDS, divided by the zoom), with or without
// the playbar: switching it off keeps the notes coming up where they are and
// lets them fall a little further, to the keyboard (16. 12., issue #61: the
// notes used to jump down and leave an empty band at the top, and the loop
// stayed where it was, so it played other notes than it showed).
export const VISIBLE_SECONDS = 6
export const PLAYHEAD_RATIO = 0.80

export interface RollGeometry {
  /** the hit line, in pixels from the roll's top */
  py: number
  /** pixels a second of music takes */
  pps: number
  /** seconds from the hit line to the roll's top */
  ahead: number
}

/** The hit line: the playbar's, or with the playbar off the keyboard's top edge
 *  (screen pixels, keyboardTopY), measured from the roll's top (rollTop) */
export function hitLineY(H: number, rollTop: number, playbarVisible: boolean, keyboardTopY: number | null): number {
  if (playbarVisible || keyboardTopY === null) return H * PLAYHEAD_RATIO
  return Math.max(20, Math.min(H - 4, keyboardTopY - rollTop))
}

export function rollGeometry(H: number, zoom: number | null | undefined, py: number = H * PLAYHEAD_RATIO): RollGeometry {
  const ahead = VISIBLE_SECONDS / (zoom || 1)
  return { py, pps: py / ahead, ahead }
}

export const yAtTime = (g: RollGeometry, now: number, t: number): number => g.py - (t - now) * g.pps
export const timeAtY = (g: RollGeometry, now: number, y: number): number => now + (g.py - y) / g.pps

/** The moments on screen, from the roll's bottom edge to its top edge */
export function shownTimes(g: RollGeometry, now: number, H: number): { from: number; to: number } {
  return { from: timeAtY(g, now, H), to: timeAtY(g, now, 0) }
}
