import { Interval, Note } from 'tonal'

// ── Sharps and flats on the score (Settings › Score › Sharps and flats) ──────
// A key on the piano can be written two ways (C♯ or D♭). Notes that belong to
// the key are written as the key signature says. A note outside the key is
// written the way the music uses it, in this order:
// 1. as part of the chord sounding then (D7 in C major: F♯, not G♭), the chord's
//    root spelled by these same rules and the rest counted up from it;
// 2. in a minor key, the raised sixth and seventh (D minor: B♮ and C♯, not D♭);
// 3. a note stepping a semitone up to the next one is raised (F♯ → G), one
//    stepping down is lowered (A♭ → G);
// 4. otherwise the usual outside notes of the key: in major the raised 1st and
//    4th, the lowered 3rd, 6th and 7th; in minor the lowered 2nd, the raised
//    3rd, 4th, 6th and 7th.
// "Always sharps" / "always flats" write every note outside the key one way.
// Never a double sharp or flat; E♯, B♯, C♭ and F♭ only where the key asks for
// them or they lead a semitone up to the next note. Pure: no store, no drawing.

export type AccidentalMode = 'harmony' | 'sharps' | 'flats'
export interface Spelled { letter: number; alter: -1 | 0 | 1; octave: number }   // letter 0 = C … 6 = B
export interface KeyContext { fifths: number; tonic: number; minor: boolean; mode: AccidentalMode }
export interface SpellHints {
  chord?: string[]            // the sounding chord's notes, root first (any spelling)
  next?: number[]             // the notes that come next in the same hand (MIDI)
  prev?: number[]             // and the ones just before
}

const NATURAL = [0, 2, 4, 5, 7, 9, 11]           // C D E F G A B
const LETTERS = ['c', 'd', 'e', 'f', 'g', 'a', 'b']
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]        // F C G D A E B
const mod = (a: number, n: number) => ((a % n) + n) % n

/** What the key signature does to each letter: +1 sharp, −1 flat, 0 natural */
export function keyAlters(fifths: number): number[] {
  const a = [0, 0, 0, 0, 0, 0, 0]
  const f = Math.max(-7, Math.min(7, fifths))
  for (let i = 0; i < Math.abs(f); i++) {
    if (f > 0) a[SHARP_ORDER[i]] = 1
    else a[SHARP_ORDER[6 - i]] = -1
  }
  return a
}

/** The ways one key on the piano can be written, one per letter (no doubles) */
function candidates(pc: number): { letter: number; alter: -1 | 0 | 1 }[] {
  const out: { letter: number; alter: -1 | 0 | 1 }[] = []
  for (let l = 0; l < 7; l++) {
    const d = mod(pc - NATURAL[l] + 6, 12) - 6   // −6 … 5
    if (d >= -1 && d <= 1) out.push({ letter: l, alter: d as -1 | 0 | 1 })
  }
  return out
}

const withOctave = (midi: number, c: { letter: number; alter: -1 | 0 | 1 }): Spelled =>
  ({ ...c, octave: Math.floor((midi - c.alter) / 12) - 1 })

/** The letter of the key's tonic (as the key signature writes it) */
function tonicLetter(k: KeyContext, alters: number[]): number {
  const c = candidates(mod(k.tonic, 12))
  return (c.find(x => x.alter === alters[x.letter]) ?? c[0]).letter
}

// the usual outside notes: semitones above the tonic → letter steps above it
const MAJOR_OUTSIDE: Record<number, number> = { 1: 0, 3: 2, 6: 3, 8: 5, 10: 6 }
const MINOR_OUTSIDE: Record<number, number> = { 1: 1, 4: 2, 6: 3, 9: 5, 11: 6 }

/** One key, written as the key and the music around it ask */
export function spellNote(midi: number, k: KeyContext, hints: SpellHints = {}): Spelled {
  const pc = mod(midi, 12)
  const alters = keyAlters(k.fifths)
  const cands = candidates(pc)
  // in the key: as the key signature says
  const inKey = cands.find(c => c.alter === alters[c.letter])
  if (inKey) return withOctave(midi, inKey)
  // E♯, B♯, C♭, F♭ only when asked for by name
  const plain = cands.filter(c => !((c.alter === 1 && (c.letter === 2 || c.letter === 6)) || (c.alter === -1 && (c.letter === 0 || c.letter === 3))))
  const pool = plain.length ? plain : cands
  const byLetter = (l: number) => cands.find(c => c.letter === mod(l, 7))
  const up = pool.find(c => c.alter >= 0 && pool.some(o => o.alter < c.alter)) ?? pool.reduce((a, b) => (b.alter > a.alter ? b : a))
  const down = pool.find(c => c.alter <= 0 && pool.some(o => o.alter > c.alter)) ?? pool.reduce((a, b) => (b.alter < a.alter ? b : a))
  if (k.mode === 'sharps') return withOctave(midi, up)
  if (k.mode === 'flats') return withOctave(midi, down)

  const tl = tonicLetter(k, alters)
  const deg = mod(pc - k.tonic, 12)
  // 1. the sounding chord
  if (hints.chord?.length) {
    const rootPc = Note.chroma(hints.chord[0])
    if (rootPc !== undefined && !Number.isNaN(rootPc)) {
      const root = rootPc === pc ? null : spellNote(rootPc + 60, { ...k }, {})
      for (const n of hints.chord.slice(1)) {
        if (Note.chroma(n) !== pc) continue
        const num = Interval.get(Interval.distance(hints.chord[0], n)).num
        if (!root || !num) break
        const c = byLetter(root.letter + num - 1)
        // a white key keeps its plain name: a chord reading alone is no reason for C♭ or E♯
        if (c && c.alter !== 0 && cands.some(x => x.alter === 0)) break
        if (c) return withOctave(midi, c)
      }
    }
  }
  // 2. minor: the raised sixth and seventh
  if (k.minor && (deg === 9 || deg === 11)) {
    const c = byLetter(tl + (deg === 9 ? 5 : 6))
    if (c) return withOctave(midi, c)
  }
  // 3. a semitone step to the next note
  // (up to F♯ in D major comes E♯: the letter below, even on a white key)
  const leading = () => { const to = candidates(mod(pc + 1, 12)).find(c => c.alter === alters[c.letter]); return (to && byLetter(to.letter - 1)) ?? up }
  for (const n of hints.next ?? []) {
    if (n === midi + 1) return withOctave(midi, leading())
    if (n === midi - 1) return withOctave(midi, down)
  }
  // or a semitone away and back again (D C♯ E, A B♭ G)
  for (const n of hints.prev ?? []) {
    if (n === midi + 1) return withOctave(midi, leading())
    if (n === midi - 1) return withOctave(midi, down)
  }
  // 4. the usual outside notes of the key
  const steps = (k.minor ? MINOR_OUTSIDE : MAJOR_OUTSIDE)[deg]
  if (steps !== undefined) {
    const c = pool.find(x => x.letter === mod(tl + steps, 7))   // never E♯, B♯, C♭, F♭ by habit
    if (c) return withOctave(midi, c)
  }
  return withOctave(midi, k.fifths < 0 ? down : up)
}

/** As VexFlow writes a key: "f#/4" */
export function vexKey(s: Spelled): string {
  return `${LETTERS[s.letter]}${s.alter === 1 ? '#' : s.alter === -1 ? 'b' : ''}/${s.octave}`
}
