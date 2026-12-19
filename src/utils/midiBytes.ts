// ── Writing a MIDI file without losing its key ───────────────────────────────
// @tonejs/midi (2.0.28) writes a key signature as its place in the key list
// PLUS 7, where the file needs MINUS 7: G major (one sharp) goes out as fifteen
// sharps, every reader drops it, and a saved version opens in C. Found 5. 12.
// 2026 on a lesson version; every save had it (tempoKeySave.ts worked around it
// with its own ORFEO_KEY mark). midiBytes() writes, then puts each key right;
// keyFromBroken() reads the key back from a file saved before the fix.
import { parseMidi, writeMidi } from 'midi-file'
import { Midi } from '@tonejs/midi'
import { withoutFolder } from '../practice/arrangedMark'

/** The key list the library uses: 7 flats … 7 sharps */
const KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']

/** `midi.toArray()` with every key signature written as the file format wants
 *  it, and no folder of yours in the text a file carries (arrangedMark.ts) */
export function midiBytes(midi: { toArray(): Uint8Array; header?: unknown }): Uint8Array {
  for (const m of ((midi.header as any)?.meta ?? []) as { text?: string }[]) if (typeof m.text === 'string') m.text = withoutFolder(m.text)
  return fixWrittenKeys(midi.toArray())
}

/** Bytes just written by @tonejs/midi: each key signature from (place + 7) to (place − 7);
 *  a key the library didn't know (place −1, written as 6) becomes C */
export function fixWrittenKeys(bytes: Uint8Array): Uint8Array {
  const file = parseMidi(bytes)
  let changed = false
  for (const track of file.tracks) for (const e of track as any[]) {
    if (e.type !== 'keySignature') continue
    e.key = e.key === 6 ? 0 : e.key - 14
    changed = true
  }
  return changed ? new Uint8Array(writeMidi(file)) : bytes
}

/** The first key of a file saved before the fix (sharps 8 to 21 cannot be real:
 *  they are place + 7), else null */
export function keyFromBroken(bytes: Uint8Array): { key: string; scale: 'major' | 'minor' } | null {
  try {
    for (const track of parseMidi(bytes).tracks) for (const e of track as any[]) {
      if (e.type !== 'keySignature') continue
      if (e.key < 8 || e.key > 21) return null
      return { key: KEYS[e.key - 7], scale: e.scale === 1 ? 'minor' : 'major' }
    }
  } catch { /* not readable: no key */ }
  return null
}

/** `new Midi(bytes)` with the key of a file saved before the fix read back, so
 *  saving it again keeps its key (instead of writing C over it) */
export function readMidi(bytes: Uint8Array | ArrayBuffer): Midi {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const midi = new Midi(u8)
  const ks = midi.header.keySignatures
  if (!ks.some(k => k.key == null)) return midi
  try {
    // the library lists the key signatures track by track, in order, as here
    const raw = parseMidi(u8).tracks.flatMap(t => (t as any[]).filter(e => e.type === 'keySignature'))
    ks.forEach((k, i) => { const w = raw[i]?.key; if (k.key == null && w >= 8 && w <= 21) (k as any).key = KEYS[w - 7] })
  } catch { /* leave as read */ }
  return midi
}
