import { getSargamName } from '../utils/noteNames'
import { vexKey, type Spelled } from '../notation/spelling'
import type { Clef, ScoreBar, ScoreEvent } from '../notation/score'
import type { NoteNaming, SargamScript } from '../types'

// ── Tutor: one note on the staff, play it ────────────────────────────────────
// The rules: which notes are asked (the clef, the range, sharps and flats, the
// keys your keyboard has), which comes next, what counts as right, and what's
// remembered. Pure: no store, no clock, no sound (tutorSession.ts has those).
// A note is one written note on one staff: F♯ and G♭, or middle C under the
// treble staff and over the bass staff, are read differently, so each is kept
// on its own.

export type TutorClef = 'treble' | 'bass' | 'both'
export type TutorSigns = 'naturals' | 'sharps' | 'flats' | 'both'
export interface NoteRange { low: number; high: number }
export interface TutorChoices {
  clef: TutorClef
  signs: TutorSigns
  ranges: Record<TutorClef, NoteRange>   // white keys; each clef choice keeps its own
  showName: boolean                      // the name shows from the start
}
export interface TutorNote { midi: number; clef: Clef; spelled: Spelled }

export const ROUND = 20
const MIDDLE_C = 60
/** Three ledger lines above and below each staff */
export const LIMITS: Record<TutorClef, NoteRange> = {
  treble: { low: 53, high: 88 }, bass: { low: 33, high: 67 }, both: { low: 33, high: 88 },
}
export const FIRST_CHOICES: TutorChoices = {
  clef: 'treble', signs: 'naturals', showName: false,
  ranges: { treble: { low: 60, high: 79 }, bass: { low: 41, high: 60 }, both: { low: 41, high: 79 } },
}

// ── Writing a key as a note ──────────────────────────────────────────────────
const SHARP_LETTER = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]
const FLAT_LETTER = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6]
const isWhite = (midi: number) => ![1, 3, 6, 8, 10].includes(midi % 12)
export function spellKey(midi: number, as: 'sharp' | 'flat'): Spelled {
  const letter = (as === 'sharp' ? SHARP_LETTER : FLAT_LETTER)[midi % 12]
  return { letter, alter: isWhite(midi) ? 0 : as === 'sharp' ? 1 : -1, octave: Math.floor(midi / 12) - 1 }
}
/** What a note is remembered under: "treble:f#/4" */
export const noteId = (n: TutorNote) => `${n.clef}:${vexKey(n.spelled)}`

/** The note's name as it's written: A♯ stays A♯ (the app's usual names call that key B♭) */
export function writtenName(s: Spelled, naming: NoteNaming, sargam: { sa: number; script: SargamScript }): string {
  if (naming === 'sargam') return getSargamName([0, 2, 4, 5, 7, 9, 11][s.letter] + s.alter + 12, sargam.sa, sargam.script)
  const sign = s.alter === 1 ? '♯' : s.alter === -1 ? '♭' : ''
  if (naming === 'solfege') return ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'][s.letter] + sign + s.octave
  if (naming === 'central-european' && s.letter === 6) return (s.alter === -1 ? 'B' : 'H' + sign) + s.octave
  return 'CDEFGAB'[s.letter] + sign + s.octave
}

// ── Which notes are asked ────────────────────────────────────────────────────
const whites = (r: NoteRange) => Array.from({ length: r.high - r.low + 1 }, (_, i) => r.low + i).filter(isWhite)
/** At least five white keys apart, so there's always something to choose from */
const LEAST = 4

/** One end of the range moved a white key up or down (the same range if it can't) */
export function stepRange(clef: TutorClef, r: NoteRange, end: 'low' | 'high', by: 1 | -1): NoteRange {
  const all = whites(LIMITS[clef])
  const low = all.indexOf(r.low) + (end === 'low' ? by : 0), high = all.indexOf(r.high) + (end === 'high' ? by : 0)
  if (low < 0 || high >= all.length || high - low < LEAST) return r
  return { low: all[low], high: all[high] }
}

/** Every note that may be asked. `keys`: the keys your keyboard has, when known */
export function notePool(c: TutorChoices, keys?: NoteRange): TutorNote[] {
  const { low, high } = c.ranges[c.clef]
  const out: TutorNote[] = []
  for (let midi = low; midi <= high; midi++) {
    if (keys && (midi < keys.low || midi > keys.high)) continue
    // both staves: middle C belongs to either, the rest to its own
    const clefs: Clef[] = c.clef !== 'both' ? [c.clef] : midi === MIDDLE_C ? ['treble', 'bass'] : [midi > MIDDLE_C ? 'treble' : 'bass']
    const ways: ('sharp' | 'flat')[] = isWhite(midi) ? ['sharp'] : c.signs === 'both' ? ['sharp', 'flat'] : c.signs === 'sharps' ? ['sharp'] : c.signs === 'flats' ? ['flat'] : []
    for (const clef of clefs) for (const way of ways) out.push({ midi, clef, spelled: spellKey(midi, way) })
  }
  return out
}

// ── What's remembered: the last 20 answers of each note, "1" right at the
// first try, "0" not, the newest last ──
export type TutorAnswers = Record<string, string>
const KEEP = 20, LATELY = 3
export const addAnswer = (all: TutorAnswers, id: string, right: boolean): TutorAnswers =>
  ({ ...all, [id]: ((all[id] ?? '') + (right ? '1' : '0')).slice(-KEEP) })
export const missedLately = (all: TutorAnswers, id: string) => (all[id] ?? '').slice(-LATELY).includes('0')

/** The next note: never the key just asked; notes missed lately come up three
 *  times as often. Null when nothing (or only that key) is left to ask */
export function nextNote(pool: TutorNote[], answers: TutorAnswers, last: TutorNote | null, random: () => number = Math.random): TutorNote | null {
  const from = pool.filter(n => n.midi !== last?.midi)
  if (!from.length) return null
  const weights = from.map(n => (missedLately(answers, noteId(n)) ? 3 : 1))
  let at = random() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < from.length; i++) { at -= weights[i]; if (at < 0) return from[i] }
  return from[from.length - 1]
}

// ── A round ──────────────────────────────────────────────────────────────────
export interface Round {
  note: TutorNote | null       // the note asked (null: none to ask)
  n: number                    // which one of the round, from 1
  right: number                // right at the first try
  missed: TutorNote[]          // the others, for the words at the end
  state: 'ask' | 'right' | 'done'
  slipped: boolean             // this note was missed already: it counts once
  shown: boolean               // its name asked for
  pressed: number | null       // the wrong key last pressed
  chord: boolean               // several keys at once: not an answer
}
export const startRound = (note: TutorNote | null): Round =>
  ({ note, n: 1, right: 0, missed: [], state: 'ask', slipped: false, shown: false, pressed: null, chord: false })

const slip = (r: Round): Round => (r.slipped || !r.note ? r : { ...r, slipped: true, missed: [...r.missed, r.note] })

/** One key played. `kept`: what to remember about the note, the first time it's answered */
export function answer(r: Round, midi: number): { round: Round; kept: boolean | null } {
  if (r.state !== 'ask' || !r.note) return { round: r, kept: null }
  const first = r.slipped ? null : midi === r.note.midi
  if (midi === r.note.midi) return { round: { ...r, state: 'right', right: r.right + (r.slipped ? 0 : 1), pressed: null, chord: false }, kept: first }
  return { round: { ...slip(r), pressed: midi, chord: false }, kept: first }
}
/** Show me: the name, and it counts as missed */
export function showMe(r: Round): { round: Round; kept: boolean | null } {
  if (r.state !== 'ask' || !r.note) return { round: r, kept: null }
  return { round: { ...slip(r), shown: true, pressed: null, chord: false }, kept: r.slipped ? null : false }
}
/** On to the next note, or the end of the round */
export function goOn(r: Round, next: TutorNote | null): Round {
  if (r.n >= ROUND) return { ...r, state: 'done' }
  return { ...startRound(next), n: r.n + 1, right: r.right, missed: r.missed }
}

// ── One key, or several at once? A chord isn't an answer: keys going down
// within a moment of each other count as one. A key still held from the note
// before is no matter: only keys going down are looked at. ──
export const CHORD_MS = 60
export class OneKey {
  private last = -Infinity
  private waiting = false
  /** A key going down at `at` (ms): 'wait' to see whether more come, else part of a chord */
  press(at: number): 'wait' | 'chord' {
    const together = at - this.last < CHORD_MS
    this.last = at
    this.waiting = !together
    return together ? 'chord' : 'wait'
  }
  /** The moment has passed: was it one key? */
  alone(): boolean { const w = this.waiting; this.waiting = false; return w }
}

// ── On the staff: one bar, one whole note, the other staff left empty ────────
export function noteBar(note: TutorNote | null): ScoreBar {
  const empty = (): ScoreEvent[] => [{ pos: 0, len: 48, keys: null, tie: false, time: 0, ghost: true }]
  const asked = (): ScoreEvent[] => [{ pos: 0, len: 48, keys: [note!.midi], names: [vexKey(note!.spelled)], tie: false, time: 0 }]
  return {
    n: 1, num: 4, den: 4, units: 48, start: 0, end: 1, clef: { R: 'treble', L: 'bass' },
    R: note?.clef === 'treble' ? asked() : empty(), L: note?.clef === 'bass' ? asked() : empty(),
  }
}
/** The outermost notes there can be: the page is measured on these, so it never moves */
export const OUTERMOST: ScoreBar[] = (['treble', 'bass'] as const).flatMap(clef => [LIMITS[clef].low, LIMITS[clef].high]
  .map(midi => noteBar({ midi, clef, spelled: spellKey(midi, 'sharp') })))

// ── Read back from the settings file, anything odd dropped ───────────────────
export function readChoices(raw: unknown): TutorChoices {
  const out: TutorChoices = { ...FIRST_CHOICES, ranges: { ...FIRST_CHOICES.ranges } }
  if (!raw || typeof raw !== 'object') return out
  const r = raw as Record<string, any>
  if (r.clef === 'treble' || r.clef === 'bass' || r.clef === 'both') out.clef = r.clef
  if (r.signs === 'naturals' || r.signs === 'sharps' || r.signs === 'flats' || r.signs === 'both') out.signs = r.signs
  if (typeof r.showName === 'boolean') out.showName = r.showName
  for (const k of ['treble', 'bass', 'both'] as const) {
    const all = whites(LIMITS[k]), low = all.indexOf(r.ranges?.[k]?.low), high = all.indexOf(r.ranges?.[k]?.high)
    if (low >= 0 && high - low >= LEAST) out.ranges[k] = { low: all[low], high: all[high] }
  }
  return out
}
export function readAnswers(raw: unknown): TutorAnswers {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return Object.fromEntries(Object.entries(raw).filter(([k, v]) => /^(treble|bass):[a-g][#b]?\/\d$/.test(k) && typeof v === 'string' && /^[01]+$/.test(v)).map(([k, v]) => [k, (v as string).slice(-KEEP)]))
}
