// ── Every song at a sensible loudness ────────────────────────────────────────
// Many MIDI files have every key struck at full force (the sound is harsh and
// overloaded) or so weakly that they're barely heard. The song's typical note is
// brought to a normal strength; loud and soft inside the song keep their
// proportion, and a song in the normal range isn't changed. Only what sounds is
// levelled: the notes on screen, the editors and every save keep the file's own.
// Quiet passages inside a song are left alone on purpose: measured, they are real
// playing far more often than a fault (1 in 6 concert performances has one).
// No setting: it applies to all songs, in every sound engine and in exports.
import type { ParsedMidi } from '../types'

const LOUDEST_TYPICAL = 96    // the middle note of a song: no stronger than f
const SOFTEST_LOUD = 64       // a song's loud notes: no weaker than mp, so a quiet piece stays quiet but is heard
const LOUD_SHARE = 0.95
const MOST_LIFT = 5

/** What every strike in these notes (0–127) is multiplied by; 1 for a normal song */
export function levelFor(strikes: number[]): number {
  if (!strikes.length) return 1
  const s = [...strikes].sort((a, b) => a - b), middle = s[s.length >> 1], loud = s[Math.floor((s.length - 1) * LOUD_SHARE)]
  if (middle > LOUDEST_TYPICAL) return LOUDEST_TYPICAL / middle
  if (loud > 0 && loud < SOFTEST_LOUD) return Math.min(MOST_LIFT, SOFTEST_LOUD / loud)
  return 1
}

const known = new WeakMap<object, number>()
export function songLevel(midi: Pick<ParsedMidi, 'tracks'> | null | undefined): number {
  if (!midi) return 1
  let f = known.get(midi.tracks)
  if (f === undefined) known.set(midi.tracks, f = levelFor(midi.tracks.flatMap(t => t.notes.map(n => n.velocity * 127))))
  return f
}

/** A note's strike (0–1, as parsed) as the engines send it, 1–127 */
export const strike = (velocity: number, level: number) => Math.max(1, Math.min(127, Math.round(velocity * 127 * level)))

// The GM engine plays the file's own bytes: the same song, its strikes levelled.
// The same bytes in give the same object out, so a prepared player is still found.
const levelled = new WeakMap<ArrayBuffer, { level: number; out: ArrayBuffer }>()
export function levelBytes(bytes: ArrayBuffer, level: number): ArrayBuffer {
  if (level === 1) return bytes
  const had = levelled.get(bytes)
  if (had?.level === level) return had.out
  const out = bytes.slice(0), b = new Uint8Array(out)
  const u32 = (p: number) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0
  const varLen = (p: number): [number, number] => { let v = 0; for (let i = 0; i < 4 && p < b.length; i++) { const x = b[p++]; v = (v << 7) | (x & 0x7f); if (!(x & 0x80)) break } return [v, p] }
  if (b.length < 14 || u32(0) !== 0x4d546864) return bytes   // MThd
  let p = 8 + u32(4)
  while (p + 8 <= b.length) {
    const track = u32(p) === 0x4d54726b, end = Math.min(b.length, p + 8 + u32(p + 4))   // MTrk
    let q = p + 8, status = 0
    while (track && q < end) {
      q = varLen(q)[1]
      let s = b[q]
      if (s < 0x80) s = status; else { q++; if (s < 0xf0) status = s }
      if (s === 0xff || s === 0xf0 || s === 0xf7) { const [l, next] = varLen(s === 0xff ? q + 1 : q); q = next + l; continue }
      if (s < 0x80) break   // broken track: leave the rest as it is
      const kind = s & 0xf0
      // strike 0 is a note's end, not a note
      if (kind === 0x90 && q + 1 < end && b[q + 1] > 0) b[q + 1] = strike(b[q + 1] / 127, level)
      q += kind === 0xc0 || kind === 0xd0 ? 1 : 2
    }
    p = end
  }
  levelled.set(bytes, { level, out })
  return out
}
