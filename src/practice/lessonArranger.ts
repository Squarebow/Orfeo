// ── The Lesson arranger's reading of a song (pure) ──────────────────────────
// Which step the arranger opens on, and the song read again with the choices
// made in step 1 (a sound fixed, a track left out, a piano kept in the band)
// before anything is saved, so the screen shows what Next would make.
// Plan: Obsidian "Practice mode/Lesson arranger - plan.md" (7. 12.).
import type { SongPractice } from '../utils/practiceReadiness'
import type { SongCheck, Suggestion, CheckTrack } from './songCheck'
import { getGMGroup } from '../utils/gmInstruments'
import { assignHands, type HandAssignOptions } from '../utils/handAssignment'

export type ArrangerStep =
  | { step: 1; why: 'pianos' | 'no-piano' | 'messy' | 'chopped' }
  /** split: the piano isn't two hand tracks yet (Split into two hands first) */
  | { step: 2; split: boolean }
  /** 3 · Listen is step 2 with nothing left to check (the arranger decides it, it needs the roll) */
  | { step: 4 }

/** The step a song needs: the piano part first, then the hands (and listening
 *  through, step 3), then ready (16. 12.: four steps) */
export function arrangerStep(st: SongPractice, check: SongCheck): ArrangerStep {
  if (st.state === 'ready' || st.state === 'one-hand') return { step: 4 }
  if (st.state === 'cant') return { step: 1, why: st.reason === 'too-many' ? 'pianos' : st.reason }
  // something to merge, leave out or give another sound: the piano part first
  if (check.suggestions.length) return { step: 1, why: check.pianos.length ? 'pianos' : 'no-piano' }
  // two hands whose long notes are chopped: joined in the piano part's step
  // before anyone listens (one piano track: joined with the split, step 2)
  if (st.state === 'check' && check.chopped?.length) return { step: 1, why: 'chopped' }
  if (st.state === 'check') return { step: 2, split: false }
  return { step: 2, split: true }
}

/** The steps a song goes through, from the step it opens on (17. 12., the user:
 *  only the steps this song takes, numbered from 1). A song with no piano is
 *  arranged with every note in its hand already: no hands step. A ready lesson
 *  shows the steps it most likely came by. */
export function arrangerFlow(where: ArrangerStep, arranged: boolean): number[] {
  if (where.step === 1) return where.why === 'no-piano' ? [1, 3, 4] : [1, 2, 3, 4]
  if (where.step === 2) return [2, 3, 4]
  return arranged ? [1, 3, 4] : [2, 3, 4]
}

/** A step's number as shown, in this song's flow */
export function stepNumber(flow: number[], id: number): number {
  const i = flow.indexOf(id)
  return i >= 0 ? i + 1 : id
}

export type Role = 'piano' | 'band' | 'out'
/** step 1's choices, not saved yet: a new sound per track, a role per track */
export interface Staged { program: Record<number, number>; role: Record<number, Role>
  /** chopped notes left as the file has them (they're joined unless the tick is taken out) */
  asWritten?: boolean }
export const NOTHING_STAGED: Staged = { program: {}, role: {} }

/** The tracks as step 1's choices would save them: sounds changed (and their
 *  instrument group with them), tracks left out gone, a piano kept in the
 *  band no longer a piano part */
export function stagedTracks<T extends CheckTrack>(tracks: T[], staged: Staged): T[] {
  const out: T[] = []
  for (const t of tracks) {
    const role = staged.role[t.index]
    if (role === 'out') continue
    const program = staged.program[t.index]
    let next: T = program !== undefined && !t.isDrum ? { ...t, program, group: getGMGroup(program, false) } : t
    if (role === 'band' && next.group === 'piano') next = { ...next, group: 'band' }
    out.push(next)
  }
  return out
}

/** The tracks playing a piano sound that their name and notes say is another
 *  instrument (a file with no instrument set plays every track as a piano) */
export function wrongSounds(check: SongCheck): Extract<Suggestion, { kind: 'instrument' }>[] {
  return check.suggestions.filter((s): s is Extract<Suggestion, { kind: 'instrument' }> => s.kind === 'instrument' && !s.keys)
}

/** The sound a track with no instrument of its own should get: the sound of a
 *  track sharing its channel (one channel has one sound: Everywhere's second
 *  flute sits on the first flute's channel), else the one its name says */
export function channelSound(tracks: { index: number; channel?: number; program?: number; isDrum?: boolean; group?: string }[], track: number, named: number, others: Set<number>): number {
  const t = tracks.find(x => x.index === track)
  if (t?.channel === undefined) return named
  const mate = tracks.find(x => x.index !== track && !others.has(x.index) && !x.isDrum && x.channel === t.channel && x.group !== 'piano' && x.program !== undefined)
  return mate?.program ?? named
}

/** A piano part that is only one hand's notes, as Orfeo reads it (a track the
 *  file wrote as the right hand alone, kept without its left hand): no lesson
 *  for two hands can be split from it. The hand it is, or null (17. 12.) */
export function oneHandOnly(notes: { midi: number; time: number; duration: number }[], options: HandAssignOptions = {}): 'L' | 'R' | null {
  if (notes.length < 8) return null
  const guess = assignHands(notes.map(n => ({ midi: n.midi, time: n.time, duration: n.duration })), options).assignments
  const left = guess.filter(g => g.hand === 'L').length
  const other = Math.min(left, guess.length - left)
  if (other / guess.length > 0.02) return null
  return left > guess.length / 2 ? 'L' : 'R'
}
