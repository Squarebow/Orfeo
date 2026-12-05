import type { Expected } from './matcher'

// ── Notes beyond your keyboard ───────────────────────────────────────────────
// A keyboard shorter than the song: the notes past its ends can't be played.
// They're counted (practice mode says how many, under Hands), and either not
// waited for, or, with "Octave in" on, asked for an octave higher or lower,
// where your keys reach. The key lights follow (they light what's asked for).
export interface KeyRangeLike { low: number; high: number }
export interface Reach { low: number; high: number; L: { below: number; above: number }; R: { below: number; above: number } }

export function beyondReach(exp: Expected[], range: KeyRangeLike): Reach {
  const r: Reach = { low: range.low, high: range.high, L: { below: 0, above: 0 }, R: { below: 0, above: 0 } }
  for (const e of exp) {
    if (e.midi < range.low) r[e.hand].below++
    else if (e.midi > range.high) r[e.hand].above++
  }
  return r
}

/** A note moved by octaves to where the keys reach (as it was, if it already does) */
export function foldInto(midi: number, range: KeyRangeLike): number {
  let m = midi
  while (m < range.low && m + 12 <= range.high) m += 12
  while (m > range.high && m - 12 >= range.low) m -= 12
  return m
}

/** Your part with the notes beyond the keyboard an octave in. A moved note that
 *  lands on a key the same hand already plays at that moment is left out: one
 *  key can't be asked for twice at once, or the waiting would never go on. */
export function foldToKeyboard(exp: Expected[], range: KeyRangeLike): Expected[] {
  const out: Expected[] = []
  const moved: Expected[] = []
  for (const e of exp) {
    const m = foldInto(e.midi, range)
    if (m === e.midi) out.push(e); else moved.push({ ...e, midi: m })
  }
  const same = (a: Expected, b: Expected) => a.midi === b.midi && a.hand === b.hand && Math.abs(a.time - b.time) < 0.03
  for (const e of moved) if (!out.some(o => same(o, e))) out.push(e)
  return out.sort((a, b) => a.time - b.time || a.midi - b.midi)
}
