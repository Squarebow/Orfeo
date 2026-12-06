// ── How big an Explorer is drawn: the Chord and Scales Explorers keep their
// designed layout and shrink as one piece (CSS `zoom`), never below
// EXPLORER_MIN_SCALE so every label stays readable, never above 100 %. On
// opening it shrinks just enough to sit between the title-bar strip and the
// keyboard's chord display; the bottom-right corner sets a size by hand, kept
// between openings. ───────────────────────────────────────────────────────

export const EXPLORER_MIN_SCALE = 0.85
/** Gap kept between the Explorer's bottom edge and the chord display */
export const EXPLORER_FIT_GAP = 6

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

/** A scale kept inside 85–100 % (anything unreadable or broken becomes 100 %) */
export function explorerScaleInRange(s: unknown): number {
  return typeof s === 'number' && Number.isFinite(s) ? clamp(s, EXPLORER_MIN_SCALE, 1) : 1
}

/** The largest scale at which an Explorer `naturalHeight` tall (at 100 %) fits
 *  between `top` (the title-bar strip) and the chord display at `bottom`,
 *  with EXPLORER_FIT_GAP to spare; 100 % when there's room, 85 % at the least */
export function explorerFitScale(naturalHeight: number, top: number, bottom: number): number {
  if (!(naturalHeight > 0)) return 1
  return clamp((bottom - top - EXPLORER_FIT_GAP) / naturalHeight, EXPLORER_MIN_SCALE, 1)
}

/** Dragging the bottom-right corner by (dx, dy) from an Explorer drawn `w` × `h`
 *  at `startScale`: the top-left stays put and the whole Explorer keeps its
 *  proportions, following whichever direction moved further */
export function explorerCornerScale(startScale: number, w: number, h: number, dx: number, dy: number): number {
  if (!(w > 0) || !(h > 0)) return explorerScaleInRange(startScale)
  const sx = (w + dx) / w, sy = (h + dy) / h
  const s = Math.abs(sx - 1) >= Math.abs(sy - 1) ? sx : sy
  return clamp(startScale * s, EXPLORER_MIN_SCALE, 1)
}
