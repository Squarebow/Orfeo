// ── The arranger: a rebuild of the song's piano part, easy to play ─────────
// The song's own piano part is always the base (5. 12., the user: not everybody
// likes how Orfeo arranges; Prepare keeps the piano as written, the arranger is
// an optional rebuild):
//   easier  the piano part thinned to what two hands manage comfortably: no
//           doubled notes, no stretch past an octave, at most three keys at once
//           per hand; the top of the right hand and the bottom of the left kept
//   tune    the same, with the song's tune (a voice, a lead instrument) on top of
//           the right hand; the right hand's notes that collide with it give way,
//           the chord under it stays; nothing added when the piano plays the tune
// A song with no piano: built from the band (the tune on top of the right hand
// with `tune`, the bass at the bottom of the left, the chord's notes only where
// the chord changes). Pure: no store, no files. Build plan, update 5. 12.

import { readParts, LEADS_IN_RESTS, tuneScore, type PartReading, type PartRole, type RoleNote, type RoleTrack } from './partRoles'

export type ArrangedPart = 'tune' | 'bass' | 'piano' | 'harmony'
export interface ArrangedNote extends RoleNote { hand: 'L' | 'R'; part: ArrangedPart; from: number; velocity: number }
export type ArrangeMode = 'easier' | 'tune'
/** the song's piano part as Prepare reads it: its tracks and every note's hand */
export interface PianoBase { tracks: number[]; notes: (RoleNote & { hand: 'L' | 'R'; track: number; velocity?: number })[] }

export interface Arrangement {
  notes: ArrangedNote[]
  parts: PartReading[]
  /** built from the song's piano part, or (no piano) from the band */
  base: 'piano' | 'band'
  /** with the tune: added on top, already in the piano part (nothing added), or none found */
  tune: 'added' | 'in-piano' | 'none'
  /** what Orfeo did, part by part, for the Lesson check to say in words (A6) */
  used: { track: number; role: PartReading['role']; as: 'piano' | 'tune' | 'tune-in-rests' | 'tune-in-piano' | 'bass' | 'chords' | 'chord-changes' | 'left-out'; shift: number; notes: number; kept?: number }[]
}

// ── Limits: measured 5. 12. on 42 human piano scores of pop songs in the
// library (scripts/arranger-audit/limits.ts --scores-only) ──
/** the right hand's top line sits around B4 (median over the scores; 10–90 %: F4–F#5) */
export const TUNE_CENTRE = 71
/** the left hand's lowest notes sit around A2 (10–90 %: C2–F3) */
export const BASS_CENTRE = 45
/** keys struck at once by one hand: 3 or fewer in 95 % of the scores' moments */
export const HAND_KEYS = 3
/** first reading, not measured yet: a chord note under the tune sits at least a
 *  minor third below it (a second under the tune muddies it) and within an octave */
const UNDER_MIN = 3, UNDER_MAX = 12
/** notes this close together are one moment */
const TOGETHER = 0.03
/** the same key in one hand again within this: one of the two goes (the more
 *  important stays): no hand re-strikes that fast (songCheck › TOO_FAST is 0.06) */
const RESTRIKE = 0.1
const WINDOW = 2
/** a chord held at most this long (a pad or an organ can sit on one for bars) */
const HOLD_MAX = 2.5

/** easier to play: one hand's keys at once span at most an octave */
const EASY_SPAN = 12
/** a part already in the piano: this share of its notes struck by the piano's
 *  right hand (any octave) at the same moment. First reading, to measure */
const IN_PIANO = 0.6
/** the tune placed over the piano's right hand: its middle at most this far under
 *  the middle of the right hand's top line, and never above C6 */
const OVER_RIGHT = 2, TUNE_HIGHEST = 84
/** the same key struck again faster than this, in a piano part as written, is
 *  a fault, not a repeat (songCheck.ts › TOO_FAST) */
const PIANO_RESTRIKE = 0.06

const LOWEST = 21, HIGHEST = 108
const onPiano = (k: number) => k >= LOWEST && k <= HIGHEST
/** a key moved by octaves onto the piano's 88 */
const ontoPiano = (k: number) => k < LOWEST ? k + 12 * Math.ceil((LOWEST - k) / 12) : k > HIGHEST ? k - 12 * Math.ceil((k - HIGHEST) / 12) : k
/** the highest key at or below `from` with this note name (0 = C … 11 = B) */
const atOrBelow = (from: number, pc: number) => from - (((from - pc) % 12) + 12) % 12
/** the lowest key at or above `from` with this note name */
const atOrAbove = (from: number, pc: number) => from + (((pc - from) % 12) + 12) % 12
const octaveTo = (keys: number[], centre: number) => {
  if (!keys.length) return 0
  const s = [...keys].sort((a, b) => a - b), med = s[s.length >> 1]
  return Math.round((centre - med) / 12) * 12
}
const momentsOf = (notes: RoleNote[]): RoleNote[][] => {
  const ns = [...notes].sort((a, b) => a.time - b.time || a.midi - b.midi)
  const out: RoleNote[][] = []
  for (let i = 0; i < ns.length;) { let j = i; while (j < ns.length && ns[j].time - ns[i].time <= TOGETHER) j++; out.push(ns.slice(i, j)); i = j }
  return out
}
/** one note at a time: the top (tune) or the bottom (bass) of each moment, each held at most to the next */
function line(notes: RoleNote[], pick: 'top' | 'bottom'): RoleNote[] {
  const ms = momentsOf(notes).map(m => m.reduce((a, b) => (pick === 'top' ? b.midi > a.midi : b.midi < a.midi) ? b : a))
  return ms.map((n, i) => ({ ...n, duration: Math.max(0.05, Math.min(n.duration, (ms[i + 1]?.time ?? Infinity) - n.time - 0.01)) }))
}
/** the 2-second windows a part is sounding in (held notes count, not just where they start) */
const sounding = (notes: RoleNote[]) => {
  const w = new Set<number>()
  for (const n of notes) for (let k = Math.floor(n.time / WINDOW); k <= Math.floor((n.time + Math.max(0, n.duration - 0.01)) / WINDOW); k++) w.add(k)
  return w
}

/** The tune: the melody, and where it rests a line that plays there. `centre`
 *  gives where each part's middle goes (by whole octaves); parts in `skip` (the
 *  piano's own tracks) are never the tune's source. */
function buildTune(parts: PartReading[], notesOf: (i: number) => RoleNote[], used: Arrangement['used'], skip: Set<number>, centre: (keys: number[]) => number): ArrangedNote[] {
  const melody = parts.find(p => p.role === 'melody' && !skip.has(p.track))
  const tune: ArrangedNote[] = []
  const covered = new Set<number>()
  if (melody) {
    const ns = line(notesOf(melody.track), 'top'), shift = centre(ns.map(n => n.midi))
    for (const n of ns) tune.push({ ...n, midi: n.midi + shift, hand: 'R', part: 'tune', from: melody.track, velocity: 0.8 })
    for (const w of sounding(ns)) covered.add(w)
    used.push({ track: melody.track, role: melody.role, as: 'tune', shift, notes: ns.length })
  }
  const leaders = parts.filter(p => p.role === 'line' && p !== melody && !skip.has(p.track) && (p.rests ?? 0) >= LEADS_IN_RESTS)
    .sort((a, b) => (b.rests ?? 0) - (a.rests ?? 0) || tuneScore(b.stats) - tuneScore(a.stats))
  for (const l of leaders) {
    const all = line(notesOf(l.track), 'top')
    const free = all.filter(n => !covered.has(Math.floor(n.time / WINDOW)))
    if (!free.length) continue
    const shift = centre(all.map(n => n.midi))
    for (const n of free) tune.push({ ...n, midi: n.midi + shift, hand: 'R', part: 'tune', from: l.track, velocity: 0.75 })
    for (const w of sounding(free)) covered.add(w)
    used.push({ track: l.track, role: 'line', as: 'tune-in-rests', shift, notes: free.length })
  }
  tune.sort((a, b) => a.time - b.time)
  // a tune handed from one part to another never overlaps itself
  for (let i = 0; i + 1 < tune.length; i++) tune[i].duration = Math.max(0.05, Math.min(tune[i].duration, tune[i + 1].time - tune[i].time - 0.01))
  return tune
}

/** The band tracks an arrangement is made from, by job (the Lesson arranger's *Made from*) */
export function madeFrom(a: Arrangement): { chords: number[]; bass: number[]; tune: number[] } {
  const of = (as: Arrangement['used'][number]['as'][]) => [...new Set(a.used.filter(u => as.includes(u.as)).map(u => u.track))]
  return { chords: of(['chords', 'chord-changes']), bass: of(['bass']), tune: of(['tune', 'tune-in-rests']) }
}

/** `roles`: a job per track chosen by hand (the Lesson arranger's *change*), in
 *  place of Orfeo's reading; 'colour' leaves a track out of the piano part */
export function arrange(tracks: RoleTrack[], o: { duration: number; lyricTimes?: number[]; parts?: PartReading[]; piano?: PianoBase | null; mode?: ArrangeMode; roles?: Record<number, PartRole> }): Arrangement {
  const parts = (o.parts ?? readParts(tracks, o)).map(p => (o.roles?.[p.track] ? { ...p, role: o.roles[p.track] } : p))
  const mode = o.mode ?? 'tune'
  // plain copies: a note's time and length can be getters (a MIDI library's
  // note objects), which a spread copy loses. Only the piano's 88 keys: karaoke
  // files mark cue points with notes on key 0 (5. 12.: one hung the arranger)
  const plain = new Map(tracks.map(t => [t.index, t.notes.filter(n => onPiano(n.midi)).map(n => ({ midi: n.midi, time: n.time, duration: n.duration }))]))
  const notesOf = (i: number) => plain.get(i) ?? []
  if (o.piano && o.piano.notes.some(n => onPiano(n.midi))) return fromPiano(o.piano, parts, notesOf, mode)
  const used: Arrangement['used'] = []
  const out: ArrangedNote[] = []

  // ── the tune (only with `tune`): the melody, and where it rests a line that plays there ──
  const tune = mode === 'tune' ? buildTune(parts, notesOf, used, new Set(), keys => octaveTo(keys, TUNE_CENTRE)) : []
  out.push(...tune)

  // ── the bass: the bass part, or the lowest note of each chord change ──
  const bassPart = parts.filter(p => p.role === 'bass').sort((a, b) => b.stats.notes - a.stats.notes)[0]
  let bass: ArrangedNote[] = []
  if (bassPart) {
    const ns = line(notesOf(bassPart.track), 'bottom'), shift = octaveTo(ns.map(n => n.midi), BASS_CENTRE)
    bass = ns.map(n => ({ ...n, midi: n.midi + shift, hand: 'L' as const, part: 'bass' as const, from: bassPart.track, velocity: 0.7 }))
    used.push({ track: bassPart.track, role: 'bass', as: 'bass', shift, notes: ns.length })
  }

  // ── the chords: where the harmony changes (by note names, not keys: a strum
  // voices the same chord differently stroke by stroke) ──
  const harmonyParts = parts.filter(p => p.role === 'chords' || p.role === 'strum')
  const harmonyNotes = harmonyParts.flatMap(p => notesOf(p.track))
  const changes: { time: number; pcs: number[]; low: number }[] = []
  let last = ''
  const byStart = [...harmonyNotes].sort((a, b) => a.time - b.time)
  let next = 0, held: RoleNote[] = []
  for (const m of momentsOf(harmonyNotes)) {
    const t = m[0].time
    // every chord note sounding now, from every chords part, weighed by how many times it's there
    while (next < byStart.length && byStart[next].time <= t + TOGETHER) held.push(byStart[next++])
    held = held.filter(n => n.time + n.duration > t + TOGETHER)
    const now = held
    const count = new Map<number, number>()
    for (const n of now) count.set(n.midi % 12, (count.get(n.midi % 12) ?? 0) + 1)
    const pcs = [...count].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([pc]) => pc).sort((a, b) => a - b)
    const key = pcs.join(',')
    if (!pcs.length || key === last) continue
    last = key
    changes.push({ time: t, pcs, low: Math.min(...now.map(n => n.midi)) })
  }
  for (const p of harmonyParts) {
    const own = momentsOf(notesOf(p.track)).length
    used.push({ track: p.track, role: p.role, as: p.role === 'strum' ? 'chord-changes' : 'chords', shift: 0, notes: own })
  }
  // no bass part: the lowest note of each chord change, in the bass's register
  if (!bassPart && changes.length) {
    const lows = changes.map(c => c.low), shift = octaveTo(lows, BASS_CENTRE)
    bass = changes.map((c, i) => ({ midi: c.low + shift, time: c.time, duration: Math.min(HOLD_MAX, (changes[i + 1]?.time ?? c.time + HOLD_MAX) - c.time - 0.01), hand: 'L' as const, part: 'bass' as const, from: -1, velocity: 0.7 }))
  }
  out.push(...bass)

  const soundingAt = (ns: ArrangedNote[], t: number) => ns.find(n => n.time <= t + 0.05 && n.time + n.duration > t)
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i]
    const dur = Math.max(0.1, Math.min(HOLD_MAX, (changes[i + 1]?.time ?? c.time + HOLD_MAX) - c.time) - 0.02)
    // right hand: chord notes just under the tune (or a chord around middle C where there's no tune)
    const top = soundingAt(tune, c.time)
    const right: number[] = []
    if (top) {
      for (const pc of c.pcs) {
        if (pc === top.midi % 12) continue
        const p = atOrBelow(top.midi - UNDER_MIN, pc)
        if (top.midi - p <= UNDER_MAX) right.push(p)
      }
      right.sort((a, b) => b - a).splice(HAND_KEYS - 1)
    } else {
      for (const pc of c.pcs) right.push(atOrAbove(60, pc))
      right.sort((a, b) => a - b).splice(HAND_KEYS)
    }
    // left hand: one chord note over the bass, the fifth when the chord has it
    const b = soundingAt(bass, c.time)
    const left: number[] = []
    if (b) {
      const fifth = (b.midi + 7) % 12
      const pc = c.pcs.includes(fifth) ? fifth : c.pcs.find(x => x !== b.midi % 12)
      if (pc !== undefined) left.push(atOrAbove(b.midi + 3, pc))
    }
    const rightLow = Math.min(...right, top?.midi ?? Infinity)
    for (const p of right) out.push({ midi: p, time: c.time, duration: dur, hand: 'R', part: 'harmony', from: -1, velocity: 0.55 })
    for (const p of left) if (p < rightLow - 1) out.push({ midi: p, time: c.time, duration: dur, hand: 'L', part: 'harmony', from: -1, velocity: 0.5 })
  }
  for (const p of parts) if (!used.some(u => u.track === p.track) && p.role !== 'drums') used.push({ track: p.track, role: p.role, as: 'left-out', shift: 0, notes: p.stats.notes })
  return { notes: tidy(apart(out.map(n => onPiano(n.midi) ? n : { ...n, midi: ontoPiano(n.midi) })), RESTRIKE), parts, base: 'band', tune: tune.length ? 'added' : 'none', used }
}

/** The rebuild from the song's own piano part (see the top of the file) */
function fromPiano(piano: PianoBase, parts: PartReading[], notesOf: (i: number) => RoleNote[], mode: ArrangeMode): Arrangement {
  const used: Arrangement['used'] = []
  // a piano part over three tracks or more (a band with every part on a piano
  // sound, 5. 12.: Fairytale's singer and whistle among them): a track carrying
  // the tune, or the lead where the tune rests, is the tune, not accompaniment.
  // Easier leaves it out; with the tune it goes on top. Two tracks or one are a
  // piano's hands: a tune in them stays where it is.
  const tuneTracks = new Set(piano.tracks.length >= 3 ? parts.filter(p => piano.tracks.includes(p.track) && (p.role === 'melody' || (p.role === 'line' && (p.rests ?? 0) >= LEADS_IN_RESTS))).map(p => p.track) : [])
  const own = new Set(piano.tracks.filter(t => !tuneTracks.has(t)))
  let plainP = piano.notes.filter(n => onPiano(n.midi) && own.has(n.track)).map(n => ({ midi: n.midi, time: n.time, duration: n.duration, hand: n.hand, track: n.track, velocity: n.velocity ?? 0.7 }))
  // the same band: a strummed part (the same chord struck over and over) is only
  // its chord changes, as on the band path. A piano's two hands keep their rhythm.
  if (piano.tracks.length >= 3) for (const p of parts) if (p.role === 'strum' && own.has(p.track)) plainP = [...plainP.filter(n => n.track !== p.track), ...chordChanges(plainP.filter(n => n.track === p.track))]
  const asNote = (n: typeof plainP[number]): ArrangedNote => ({ midi: n.midi, time: n.time, duration: n.duration, hand: n.hand, part: 'piano', from: n.track, velocity: n.velocity })
  let R = thin(plainP.filter(n => n.hand === 'R').map(asNote), 'R')
  let L = thin(plainP.filter(n => n.hand === 'L').map(asNote), 'L')

  let tune: ArrangedNote[] = []
  let tuneIs: Arrangement['tune'] = 'none'
  // the song's tune read in the piano itself (with lyrics: the piano sings them): nothing to add
  if (mode === 'tune' && parts.some(p => p.role === 'melody' && own.has(p.track))) tuneIs = 'in-piano'
  else if (mode === 'tune') {
    // the middle of the right hand's top line: the tune goes over it
    const top = line(R, 'top').map(n => n.midi).sort((a, b) => a - b)
    const rTop = top.length ? top[top.length >> 1] : TUNE_CENTRE
    const centre = (keys: number[]) => {
      if (!keys.length) return 0
      const med = [...keys].sort((a, b) => a - b)[keys.length >> 1]
      let s = octaveTo(keys, TUNE_CENTRE)
      while (med + s < rTop - OVER_RIGHT && med + s + 12 <= TUNE_HIGHEST) s += 12
      return s
    }
    const tuneUsed: Arrangement['used'] = []
    const t = buildTune(parts, notesOf, tuneUsed, own, centre)
    // the piano already plays it: nothing added
    if (t.length && playedBy(t, R) >= IN_PIANO) {
      tuneIs = 'in-piano'
      for (const u of tuneUsed) used.push({ ...u, as: 'tune-in-piano', shift: 0 })
    } else if (t.length) {
      tune = t
      tuneIs = 'added'
      used.push(...tuneUsed)
      // where the right hand collides with the tune, its notes give way; the chord under it stays
      R = R.filter(n => !tune.some(x => overlaps(x, n) && n.midi > x.midi - UNDER_MIN))
      // and far under the tune (the hand would stretch past a tenth, 5. 12.: 204
      // songs in the library): up by octaves into the octave under the tune, the
      // chord kept; where no octave fits under every tune note it sounds with, it goes
      R = R.flatMap(n => {
        const over = tune.filter(x => overlaps(x, n))
        if (!over.length) return [n]
        const fits = (k: number) => over.every(x => k <= x.midi - UNDER_MIN && k >= x.midi - UNDER_MAX)
        for (let k = n.midi; k <= HIGHEST; k += 12) if (fits(k)) return [k === n.midi ? n : { ...n, midi: k }]
        return []
      })
      // and the hand still plays at most three keys at once, the tune one of them
      R = capUnder(R, tune)
      // a left-hand note at or over the tune: the bass goes down an octave, any other note goes
      L = L.flatMap(n => {
        const over = tune.filter(x => overlaps(x, n))
        if (!over.length) return [n]
        const low = Math.min(...over.map(x => x.midi))
        if (n.midi < low) return [n]
        let k = n.midi; while (k >= low && k - 12 >= LOWEST) k -= 12
        return k < low && isLowest(n, L) ? [{ ...n, midi: k }] : []
      })
    }
  }
  const notes = tidy([...tune, ...R, ...L], PIANO_RESTRIKE)
  for (const tr of [...own].reverse()) {
    const before = plainP.filter(n => n.track === tr).length
    used.unshift({ track: tr, role: parts.find(p => p.track === tr)?.role ?? 'chords', as: 'piano', shift: 0, notes: before, kept: notes.filter(n => n.part === 'piano' && n.from === tr).length })
  }
  for (const p of parts) if (!used.some(u => u.track === p.track) && p.role !== 'drums') used.push({ track: p.track, role: p.role, as: 'left-out', shift: 0, notes: p.stats.notes })
  return { notes, parts, base: 'piano', tune: tuneIs, used }
}

const overlaps = (a: RoleNote, b: RoleNote) => a.time < b.time + b.duration - TOGETHER && b.time < a.time + a.duration - TOGETHER
/** the lowest key struck at that note's moment */
const isLowest = (n: RoleNote, hand: RoleNote[]) => !hand.some(o => Math.abs(o.time - n.time) <= TOGETHER && o.midi < n.midi)

/** A strummed part's notes, only where its chord (the note names struck) changes,
 *  each held until the next change (at most HOLD_MAX) */
function chordChanges<T extends RoleNote>(notes: T[]): T[] {
  const out: T[] = []
  let last = ''
  const ms = momentsOf(notes) as T[][]
  const kept: T[][] = []
  for (const m of ms) { const key = [...new Set(m.map(n => n.midi % 12))].sort((a, b) => a - b).join(','); if (key !== last) { kept.push(m); last = key } }
  for (let i = 0; i < kept.length; i++) {
    const end = kept[i + 1]?.[0].time ?? kept[i][0].time + HOLD_MAX
    for (const n of kept[i]) out.push({ ...n, duration: Math.max(0.1, Math.min(HOLD_MAX, end - n.time) - 0.02) })
  }
  return out
}

/** Share of the tune's notes the piano's right hand plays on top too (its top
 *  note at that moment, any octave). The top note only: a busy strum strikes the
 *  tune's notes by chance, being chord notes (5. 12., Fairytale: 60 % and more) */
function playedBy(tune: RoleNote[], right: RoleNote[]): number {
  const byTime = line(right, 'top')
  let hit = 0, j = 0
  for (const t of tune) {
    while (j < byTime.length && byTime[j].time < t.time - 0.1) j++
    for (let k = j; k < byTime.length && byTime[k].time <= t.time + 0.1; k++) if (byTime[k].midi % 12 === t.midi % 12) { hit++; break }
  }
  return tune.length ? hit / tune.length : 0
}

/** Easier to play, one hand: at each moment the top note (right hand) or the
 *  bottom note (left hand) stays, then the others nearest it, each note name
 *  once, within an octave of it, at most three keys */
function thin(notes: ArrangedNote[], hand: 'L' | 'R'): ArrangedNote[] {
  const out: ArrangedNote[] = []
  for (const m of momentsOf(notes) as ArrangedNote[][]) {
    const outer = m.reduce((a, b) => (hand === 'R' ? b.midi > a.midi : b.midi < a.midi) ? b : a)
    const keep = [outer], names = new Set([outer.midi % 12])
    for (const n of [...m].sort((a, b) => Math.abs(a.midi - outer.midi) - Math.abs(b.midi - outer.midi))) {
      if (keep.length >= HAND_KEYS) break
      if (names.has(n.midi % 12) || Math.abs(n.midi - outer.midi) > EASY_SPAN) continue
      keep.push(n); names.add(n.midi % 12)
    }
    out.push(...keep)
  }
  return out
}

/** The right hand under the tune: at most two keys of its own where a tune note
 *  sounds (the highest stay), three elsewhere (already so after thin()) */
function capUnder(right: ArrangedNote[], tune: ArrangedNote[]): ArrangedNote[] {
  const out: ArrangedNote[] = []
  for (const m of momentsOf(right) as ArrangedNote[][]) {
    const t0 = m[0].time
    const sung = tune.some(x => x.time <= t0 + TOGETHER && x.time + x.duration > t0)
    out.push(...[...m].sort((a, b) => b.midi - a.midi).slice(0, sung ? HAND_KEYS - 1 : HAND_KEYS))
  }
  return out
}

/** The hands never cross: where the tune dives below the left hand (5. 12.:
 *  126 of the library's 128 band files that weren't two hands crossed them, game
 *  and instrumental tunes with a wide range), the tune stays as it is and the
 *  left hand makes room, as a pianist would: a chord note under it goes, the
 *  bass drops an octave (or goes, at the bottom of the keyboard). A right-hand
 *  chord note at or below the left hand goes first. */
function apart(notes: ArrangedNote[]): ArrangedNote[] {
  const at = (ns: ArrangedNote[], n: ArrangedNote) => ns.filter(o => Math.abs(o.time - n.time) <= TOGETHER || (o.time < n.time && o.time + o.duration > n.time + TOGETHER))
  let R = notes.filter(n => n.hand === 'R'), L = notes.filter(n => n.hand === 'L')
  R = R.filter(n => n.part !== 'harmony' || !at(L, n).some(l => l.midi >= n.midi))
  const keepL: ArrangedNote[] = []
  for (const n of L) {
    const over = at(R, n)
    if (!over.length) { keepL.push(n); continue }
    const low = Math.min(...over.map(o => o.midi))
    if (n.midi < low) { keepL.push(n); continue }
    if (n.part !== 'bass') continue
    let k = n.midi; while (k >= low && k - 12 >= LOWEST) k -= 12
    if (k < low) keepL.push({ ...n, midi: k })
  }
  return [...R, ...keepL]
}

const RANK: Record<ArrangedPart, number> = { tune: 0, bass: 1, piano: 2, harmony: 3 }
/** The same key never struck twice at once or faster than `restrike`, in either
 *  hand (the more important note stays), and a held key stops where it's struck again */
function tidy(notes: ArrangedNote[], restrike: number): ArrangedNote[] {
  const byKey = new Map<number, ArrangedNote[]>()
  for (const n of notes) { const l = byKey.get(n.midi) ?? []; l.push(n); byKey.set(n.midi, l) }
  const keep: ArrangedNote[] = []
  for (const list of byKey.values()) {
    list.sort((a, b) => a.time - b.time || RANK[a.part] - RANK[b.part])
    const kept: ArrangedNote[] = []
    for (const n of list) {
      const prev = kept[kept.length - 1]
      if (prev && n.time - prev.time < restrike) {
        if (RANK[n.part] < RANK[prev.part]) kept[kept.length - 1] = n
        continue
      }
      if (prev && prev.time + prev.duration > n.time - 0.01) prev.duration = Math.max(0.05, n.time - prev.time - 0.02)
      kept.push(n)
    }
    keep.push(...kept)
  }
  return keep.sort((a, b) => a.time - b.time || a.midi - b.midi)
}
