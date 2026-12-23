// ── The computer's side of the tablet link: what changed, as plain JSON ─────
// The tablet runs the same falling notes, keyboard and score as the computer,
// reading the same stores. Rather than a hand-kept list of what they read
// (which would drift the first time a component reads something new), every
// plain field of each mirrored store goes across, changed fields only, minus
// the few that belong to this computer alone (its layout, its zoom) or that
// travel their own way (the song, the clock).
import type { ParsedMidi } from '../types'

// ── Encoding: JSON can't carry Sets, Maps or undefined; bytes never travel ──
export function encode(v: unknown): unknown {
  if (v === undefined) return { __u: 1 }
  if (v === null || typeof v !== 'object') return typeof v === 'function' ? null : v
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return null
  if (v instanceof Set) return { __set: [...v].map(encode) }
  if (v instanceof Map) return { __map: [...v].map(([k, x]) => [encode(k), encode(x)]) }
  if (Array.isArray(v)) return v.map(encode)
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(v)) {
    const x = (v as Record<string, unknown>)[k]
    if (typeof x === 'function') continue
    out[k] = encode(x)
  }
  return out
}

export function decode(v: unknown): unknown {
  if (v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map(decode)
  const o = v as Record<string, unknown>
  if (o.__u === 1 && Object.keys(o).length === 1) return undefined
  if (Array.isArray(o.__set)) return new Set(o.__set.map(decode))
  if (Array.isArray(o.__map)) return new Map((o.__map as [unknown, unknown][]).map(([k, x]) => [decode(k), decode(x)]))
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(o)) out[k] = decode(o[k])
  return out
}

/** The fields that changed between two store states (by reference, as zustand
 *  replaces what it changes), without functions or excluded keys. null = none. */
export function stateDiff(prev: object, next: object, exclude: Set<string>): Record<string, unknown> | null {
  const p = prev as Record<string, unknown>, n = next as Record<string, unknown>
  let out: Record<string, unknown> | null = null
  for (const k of Object.keys(n)) {
    if (exclude.has(k) || typeof n[k] === 'function') continue
    if (p[k] !== n[k]) (out ??= {})[k] = n[k]
  }
  for (const k of Object.keys(p)) {
    if (exclude.has(k) || typeof p[k] === 'function' || k in n) continue
    ;(out ??= {})[k] = undefined
  }
  return out
}

/** Every plain field of a store state (the first message a tablet gets). */
export function plainFields(state: object, exclude: Set<string>): Record<string, unknown> {
  return stateDiff({}, state, exclude) ?? {}
}

// ── The song: what drawing needs, without the file's bytes ──────────────────
const SONG_LEAVE_OUT = new Set(['_raw', '_origRaw', '_unmovedRaw', '_unmoved'])

export function songPayload(midi: ParsedMidi | null): unknown {
  if (!midi) return null
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(midi)) if (!SONG_LEAVE_OUT.has(k)) out[k] = v
  return encode(out)
}

/** Says when the song has to go across again: a new song, an edit (a new object), or closing it. */
export class SongTracker {
  private last: ParsedMidi | null | undefined = undefined
  version = 0
  changed(midi: ParsedMidi | null): boolean {
    if (midi === this.last) return false
    this.last = midi
    this.version++
    return true
  }
  /** a newly connected tablet needs the song even though it didn't change */
  reset(): void { this.last = undefined }
}
