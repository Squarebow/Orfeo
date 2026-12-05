// ── The arranger on a whole MIDI file: bytes in, the rebuilt version out ────
// Reads the song as Orfeo does (midiParser.ts), finds its piano part as the
// Lesson check does (songCheckOf.ts: the piano tracks that remain after copies
// and colour are left out) with each note's hand (the file's own two hands, or
// Orfeo's reading across the piano, as Prepare does), and the parts' jobs (with
// the lyrics' syllable times when the file has words). arranger.ts rebuilds it;
// the new file keeps the song's tempo map, metre and resolution: two tracks,
// Piano Right Hand and Piano Left Hand, marked "not checked yet"
// (handMetadata.ts › HANDS_UNCHECKED), so it is never ready to practise before
// someone listens and approves it.
import { Midi } from '@tonejs/midi'
import { arrange, type Arrangement, type ArrangeMode, type PianoBase } from './arranger'
import { songCheckOf } from './songCheckOf'
import { lyricTicks } from '../utils/lyricsCheck'
import { HANDS_UNCHECKED } from '../utils/handMetadata'
import { arrangedText } from './arrangedMark'
import { midiBytes, readMidi } from '../utils/midiBytes'
import { parseMidiBuffer } from '../utils/midiParser'
import { assignHands, type HandAssignOptions } from '../utils/handAssignment'
import { nameHand } from '../utils/practiceReadiness'

/** `names`: the song's track names, by track number */
export function arrangeBytes(raw: ArrayBuffer | Uint8Array, o: { mode?: ArrangeMode; options?: HandAssignOptions; original?: string } = {}): { bytes: Uint8Array; arrangement: Arrangement; duration: number; names: Record<number, string> } {
  const u8 = raw instanceof Uint8Array ? raw : new Uint8Array(raw)
  const ab = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer
  const m: any = parseMidiBuffer(ab, 'song.mid', '')
  const src = readMidi(u8)
  const tracks = m.tracks.map((t: any) => ({ index: t.index, isDrum: !!t.isDrum, program: t.program, notes: t.notes, name: t.name ?? '', group: t.group ?? '' }))
  const lyricTimes = lyricTicks(u8).map(t => src.header.ticksToSeconds(t))
  const arrangement = arrange(tracks, { duration: m.duration, lyricTimes, piano: pianoBase(m, tracks, o.options ?? {}), mode: o.mode })
  const out = new Midi()
  out.fromJSON({ header: src.header.toJSON(), tracks: [] })
  for (const [name, hand] of [['Piano Right Hand', 'R'], ['Piano Left Hand', 'L']] as const) {
    const t = out.addTrack(); t.name = name; t.channel = 0; t.instrument.number = 0
    for (const n of arrangement.notes) if (n.hand === hand) t.addNote({ midi: n.midi, time: n.time, duration: n.duration, velocity: n.velocity })
  }
  out.header.meta = [...out.header.meta.filter(x => !String(x.text ?? '').startsWith('ORFEO_')), { type: 'text', text: HANDS_UNCHECKED, ticks: 0 },
    ...(o.original !== undefined ? [{ type: 'text' as const, text: arrangedText({ mode: o.mode ?? 'easier', original: o.original }), ticks: 0 }] : [])]
  const names: Record<number, string> = {}
  for (const t of tracks) names[t.index] = String(t.name).replace(/[\u0000-\u001f]+/g, '').trim()
  return { bytes: midiBytes(out), arrangement, duration: m.duration, names }
}

/** The song's piano part as Prepare takes it: the Lesson check's piano tracks,
 *  each note's hand from the file's own two hands or Orfeo's reading across them */
function pianoBase(m: any, tracks: any[], options: HandAssignOptions): PianoBase | null {
  const pairs: [number, number][] = m._stavePairs ?? []
  const check = songCheckOf(tracks, pairs, options, m._source)
  const pianos = check.pianos
  if (!pianos.length) return null
  const ts = tracks.filter(t => pianos.includes(t.index))
  const hands = new Map<number, 'L' | 'R'>()
  for (const [r, l] of pairs) { hands.set(r, 'R'); hands.set(l, 'L') }
  if (!hands.size) for (const t of ts) { const h = nameHand({ name: t.name }); if (h) hands.set(t.index, h) }
  // tracks carrying the hands on in later sections join their hand (songCheck.ts › continuations)
  for (const j of check.joins ?? []) hands.set(j.track, j.hand)
  const own = ts.length >= 2 && ts.every(t => hands.has(t.index)) && ts.some(t => hands.get(t.index) === 'R') && ts.some(t => hands.get(t.index) === 'L')
  const all = ts.flatMap(t => t.notes.map((n: any) => ({ midi: n.midi, time: n.time, duration: n.duration, velocity: n.velocity, track: t.index })))
  if (own) return { tracks: pianos, notes: all.map(n => ({ ...n, hand: hands.get(n.track)! })) }
  const sorted = all.sort((a, b) => a.time - b.time || a.midi - b.midi)
  const read = assignHands(sorted, options).assignments
  return { tracks: pianos, notes: read.map(a => ({ ...a.note, hand: a.hand })) }
}
