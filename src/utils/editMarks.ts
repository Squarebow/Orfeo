// ── Note Editor marks: the outlines around selected, edited and added notes ──
// Settings › Editing › Selected, edited and added notes. Drawn only while the Note
// Editor or lesson editor is open (PianoRoll.tsx, drawEditOverlay); the preview
// in Settings uses the same pieces.
import { isHex } from './handPalette'

export type EditBorder = 'solid' | 'dashed' | 'dotted'
export interface EditMarks {
  selected: string | null   // null: the theme's own colour (--note-select-outline)
  edited: string | null     // null: the theme's own colour (--note-edited-outline)
  added: string | null      // null: the theme's own colour (--note-added-outline)
  border: EditBorder        // around edited and added notes
  pulse: boolean            // edited and added notes pulse too (selected ones always do)
}
export const DEFAULT_EDIT_MARKS: EditMarks = { selected: null, edited: null, added: null, border: 'dashed', pulse: false }

/** What the prefs file holds, with anything unknown back to the default */
export function readEditMarks(v: unknown): EditMarks {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return {
    selected: isHex(o.selected) ? o.selected : null,
    edited: isHex(o.edited) ? o.edited : null,
    added: isHex(o.added) ? o.added : null,
    border: o.border === 'solid' || o.border === 'dotted' || o.border === 'dashed' ? o.border : DEFAULT_EDIT_MARKS.border,
    pulse: o.pulse === true,
  }
}

/** Opacity of a pulsing outline at this moment (ms) */
export const markPulse = (now: number): number => 0.55 + 0.30 * Math.sin(now / 250)

export interface Piece { x: number; y: number; w: number; h: number }
const LINE = 2
const SHAPE: Record<EditBorder, [number, number]> = { solid: [0, 0], dashed: [6, 4], dotted: [LINE, 3] }

/** A box's border as small filled bars, so dashes and dots start and end on the
 *  corners at any size. Only what lies between `top` and `bottom` is returned:
 *  a long note can be far taller than the screen. */
export function borderPieces(x: number, y: number, w: number, h: number, border: EditBorder, top = -Infinity, bottom = Infinity): Piece[] {
  const out: Piece[] = []
  const side = (len: number, from: number, to: number, put: (at: number, d: number) => void) => {
    let [d, gap] = SHAPE[border]
    if (border === 'solid' || len <= d + 2) { const a = Math.max(0, from), b = Math.min(len, to); if (b > a) put(a, b - a); return }
    if (len < 2 * d + gap) d = Math.max(LINE, (len - 3) / 2)
    const n = Math.max(1, Math.round((len - d) / (d + gap)))
    const step = (len - d) / n
    for (let i = Math.max(0, Math.ceil((from - d) / step)); i <= n && i * step <= to; i++) put(i * step, d)
  }
  for (const row of [y, y + h - LINE]) {
    if (row + LINE >= top && row <= bottom) side(w, 0, w, (at, d) => out.push({ x: x + at, y: row, w: d, h: LINE }))
  }
  for (const col of [x, x + w - LINE]) side(h, top - y, bottom - y, (at, d) => out.push({ x: col, y: y + at, w: LINE, h: d }))
  return out
}
