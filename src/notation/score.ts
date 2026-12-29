import { spellNote, vexKey, type AccidentalMode } from './spelling'
import type { FileBars } from './written'

// ── From MIDI to a readable score (practice stage 8) ─────────────────────────
// A MIDI file says when each key goes down and up, in seconds; a score says
// which note values, on which staff, in which bar. This turns one into the
// other:
// - every note's place is read in beats (so tempo changes don't matter);
// - a swung song (off-beats late, two to one) is written in straight eighths
//   with a swing mark, the way it's printed;
// - a beat whose notes fall in three is written as a triplet, the rest are
//   rounded to sixteenths (or eighths, for a file played in by hand);
// - notes starting together in one hand become one chord; a note held on
//   under moving notes above it gets a voice of its own (stems down), the
//   rest is one voice;
// - lengths are written as note values that keep the beats visible, tied
//   over beats and bar lines;
// - the right hand on the upper staff, the left on the lower; the sustain
//   pedal under it; the chord names above, each with a weight (how long it
//   lasts, and whether it falls on a strong beat), so a crowded line can keep
//   only the main harmony.
// A song from MusicXML brings its own writing: its bars are drawn as the file has
// them where the notes still match (written.ts), the rest by these rules.
// Each of these can be switched off (Settings › Score). Positions are in 48ths
// of a whole note, so sixteenths (3) and triplet eighths (4) both fit. Pure: no
// store, no drawing (draw.ts).

export interface ScoreNote { midi: number; time: number; dur: number; hand: 'L' | 'R'; finger?: number }
/** A suggested finger (Orfeo's, not the player's) travels as its number plus this, so it can be drawn apart */
export const SUGGESTED_FINGER = 10
export interface ScoreInput {
  notes: ScoreNote[]           // as they should be played (the key change already added)
  beatTimes: number[]          // every beat of the song, seconds
  barStarts: number[]          // every bar's start, seconds
  timeSigs: { num: number; den: number; time: number }[]
  duration: number
  keyFifths: number            // the key signature: sharps (+) or flats (−)
  grid?: 1 | 2                 // the finest straight value: 1 sixteenths, 2 eighths
  pedal?: { down: number; up: number }[]   // sustain pedal, seconds
  chords?: { time: number; name: string }[] // chord names where they change
  triplets?: boolean           // beats in three as triplets (default yes)
  swing?: boolean              // a swung song in straight eighths (default yes)
  voices?: boolean             // held notes under moving ones as a second voice (default yes)
  keyTonic?: number            // the key's tonic 0–11 (otherwise the major key of keyFifths)
  keyMinor?: boolean
  harmony?: { time: number; notes: string[] }[]   // the chords sounding, root first: for sharps and flats
  accidentals?: AccidentalMode // sharps and flats: by the harmony (default), always sharps, always flats
  syncopation?: 'common' | 'beats'   // common syncopations as one note (default), or every beat shown
  fromFile?: FileBars | null   // the file's own writing, bar by bar (written.ts)
  clefChanges?: boolean        // a clef change where a hand moves high or low for a while (default yes)
}

export const TPW = 48          // ticks in a whole note
export interface ScoreEvent {
  pos: number                  // in the bar, 48ths of a whole note
  len: number                  // 48ths: 48 whole, 24 half, 12 quarter, 6 eighth, 3 sixteenth (36, 18, 9 dotted); in a triplet 8 or 4
  keys: number[] | null        // the notes (MIDI), or null for a rest
  tie: boolean                 // tied over to the next event
  time: number                 // where in the song it starts, seconds
  triplet?: number             // the triplet it belongs to (same number = same bracket)
  ghost?: boolean              // a gap in the second voice: takes time, draws nothing
  fingers?: (number | undefined)[]   // the player's fingering, one per key (where a note starts, not on a tie)
  // only in a bar written as its file has it (written.ts):
  value?: { d: string; dots: number }   // its value as written (32nds, double dots), else from `len`
  tuplet?: { n: number; m: number }     // n in the time of m, else 3 in the time of 2
  tied?: number[]              // which of its keys are tied on, else every one the next event shares
  graces?: { keys: number[]; names?: string[]; value: string; slash: boolean }[]   // grace notes before it
  marks?: string[]             // staccato, tenuto, accent, strongAccent, fermata
  names?: string[]             // each key as written ("f#/4"), by the key and the harmony (spelling.ts)
}
export interface ScoreBar {
  n: number                    // 1-based
  num: number; den: number     // time signature
  units: number                // its length in 48ths
  start: number; end: number   // seconds
  R: ScoreEvent[]; L: ScoreEvent[]
  R2?: ScoreEvent[]; L2?: ScoreEvent[]   // a second voice (held notes under moving ones)
  R3?: ScoreEvent[]; L3?: ScoreEvent[]   // a third, only where the file has one (written.ts)
  pedal?: { time: number; down: boolean }[]
  chords?: { pos: number; name: string; time: number; weight: number }[]
  pickup?: boolean             // the upbeat before bar 1, shorter than a full bar
  shown?: { num: number; den: number }   // the time printed, where it isn't the bar's own (a pickup's)
  fifths?: number              // the key signature here, where the file changes key
  clef?: { R: Clef; L: Clef }   // each staff's clef in this bar (clefPlan)
}
export type Clef = 'treble' | 'bass'
export interface Score { bars: ScoreBar[]; keyFifths: number; grid: 1 | 2; swing: boolean }

// ── Clefs: each hand on its own staff (right treble, left bass), with a clef
// change where a hand moves well away for at least two bars: notes far above
// or below the staff, not a few ledger lines. One high bar keeps its clef (no
// flipping back and forth); an empty bar keeps the clef it's in. ────────────
export function clefPlan(bars: ScoreBar[], hand: 'R' | 'L', on = true): Clef[] {
  const home: Clef = hand === 'R' ? 'treble' : 'bass', away: Clef = hand === 'R' ? 'bass' : 'treble'
  if (!on) return bars.map(() => home)
  const keysIn = (b: ScoreBar) => [...b[hand], ...(b[hand === 'R' ? 'R2' : 'L2'] ?? [])].flatMap(e => e.keys ?? []).sort((a, z) => a - z)
  // which clef each bar's notes ask for, given the clef it's in (a little give
  // before going back, so a passage near the edge doesn't flip)
  const wants = (keys: number[], cur: Clef): Clef => {
    const lo = keys[0], hi = keys[keys.length - 1], mid = keys[keys.length >> 1]
    if (hand === 'L') return cur === 'bass' ? (lo >= 60 && mid >= 64 ? 'treble' : 'bass') : (lo < 57 || mid < 62 ? 'bass' : 'treble')
    return cur === 'treble' ? (hi <= 60 && mid <= 55 ? 'bass' : 'treble') : (hi > 64 || mid >= 60 ? 'treble' : 'bass')
  }
  const keys = bars.map(keysIn)
  const out: Clef[] = []
  let cur: Clef = home
  for (let i = 0; i < bars.length; i++) {
    if (keys[i].length && wants(keys[i], cur) !== cur) {
      // the next bar with notes must ask for the same (or the song ends here)
      let j = i + 1
      while (j < bars.length && !keys[j].length) j++
      const other: Clef = cur === home ? away : home
      if (j >= bars.length || wants(keys[j], other) === other) cur = other
    }
    out.push(cur)
  }
  return out
}

/** The time signature printed for a bar */
export const shownTime = (bar: ScoreBar): { num: number; den: number } => bar.shown ?? { num: bar.num, den: bar.den }
/** Does bar `i` print a time signature: the first bar, and wherever the printed time changes */
export function timeChangesAt(bars: ScoreBar[], i: number): boolean {
  if (i <= 0) return true
  const a = shownTime(bars[i - 1]), b = shownTime(bars[i])
  return a.num !== b.num || a.den !== b.den
}

// ── Reading seconds as beats ─────────────────────────────────────────────────
export function beatAt(beats: number[], t: number): number {
  if (beats.length < 2) return 0
  let lo = 0, hi = beats.length - 1
  if (t <= beats[0]) return (t - beats[0]) / (beats[1] - beats[0])
  if (t >= beats[hi]) return hi + (t - beats[hi]) / (beats[hi] - beats[hi - 1])
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (beats[m] <= t) lo = m; else hi = m }
  return lo + (t - beats[lo]) / (beats[lo + 1] - beats[lo])
}
export function timeAt(beats: number[], b: number): number {
  if (beats.length < 2) return 0
  const i = Math.max(0, Math.min(beats.length - 2, Math.floor(b)))
  return beats[i] + (b - i) * (beats[i + 1] - beats[i])
}
const frac = (b: number) => b - Math.floor(b)

/** How many of the notes start right on a sixteenth or a triplet eighth (in
 *  beats, so any tempo): close to 1 for a file written in a program */
export function onTheGrid(notes: ScoreNote[], beatTimes: number[], den = 4): number {
  if (!notes.length) return 1
  const per = 16 / den
  let on = 0
  for (const n of notes) {
    const b = beatAt(beatTimes, n.time), u = b * per, f = frac(b)
    if (Math.abs(u - Math.round(u)) <= 0.12 || (den === 4 && Math.min(Math.abs(f - 1 / 3), Math.abs(f - 2 / 3)) <= 0.04)
      || [1.5, 2].some(g => Math.abs(f * TPW / den - Math.round(f * TPW / den / g) * g) <= 0.15)) on++   // thirty-seconds, sixteenth triplets
  }
  return on / notes.length
}

/** Swung: most off-beats land two thirds into the beat, not half way, and
 *  there aren't many notes on the first third (that would be triplets) */
export function isSwung(notes: ScoreNote[], beatTimes: number[]): boolean {
  let half = 0, twoThirds = 0, third = 0
  for (const n of notes) {
    const f = frac(beatAt(beatTimes, n.time))
    if (Math.abs(f - 0.5) < 0.06) half++
    else if (Math.abs(f - 2 / 3) < 0.07) twoThirds++
    else if (Math.abs(f - 1 / 3) < 0.06) third++
  }
  return twoThirds >= 8 && twoThirds >= 2 * half && third < twoThirds * 0.35
}

// ── Writing a length as note values ──────────────────────────────────────────
// Biggest value first that starts where such a value may start, so the beats
// stay visible: a half note on beat 1 or 3, a quarter on a beat, and so on.
// (In sixteenths, like the rest of the score's straight values.)
const VALUES = [16, 12, 8, 6, 4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25]   // down to a sixty-fourth
const ALIGN: Record<number, number> = { 16: 16, 8: 8, 4: 4, 2: 2, 1: 1, 0.5: 0.5, 0.25: 0.25 }
function fits(v: number, pos: number, barUnits: number, compound: boolean, common: boolean): boolean {
  if (pos + v > barUnits) return false
  if (ALIGN[v] && pos % ALIGN[v] === 0) return true
  if (v === 12 && pos === 0 && barUnits === 12) return true
  if (v < 2 && !ALIGN[v]) return pos % ((v / 3) * 4) === 0
  if (compound) return !ALIGN[v] && v !== 12 && pos % v === 0
  if (!ALIGN[v] && v !== 12 && pos % ((v / 3) * 4) === 0) return true
  if (!common) return false
  // the common syncopations (Behind Bars): a note may cross a beat as long as
  // the middle of a 4/4 bar stays visible: eighth–quarter–eighth, eighth then a
  // dotted quarter, sixteenth–eighth–sixteenth inside a beat, a dotted half on
  // beat 1, and in 3/4 a half note on beat 2
  const group = barUnits <= 12 ? barUnits : barUnits % 8 === 0 ? 8 : 4
  const inside = (size: number) => Math.floor(pos / size) === Math.floor((pos + v - 0.01) / size)
  if (v === 1) return pos % 0.5 === 0 && inside(2)
  if (v === 2) return pos % 1 === 0 && inside(4)
  if (v === 3) return pos % 1 === 0 && inside(4)     // sixteenth–dotted eighth
  if (v === 4 || v === 6) return pos % 2 === 0 && inside(group)
  if (v === 8) return pos % 4 === 0 && inside(group)
  if (v === 12) return pos === 0 && barUnits === 16
  return false
}
function split(pos: number, len: number, barUnits: number, compound: boolean, common: boolean): number[] {
  const out: number[] = []
  while (len > 0) {
    const v = VALUES.find(v => v <= len && fits(v, pos, barUnits, compound, common)) ?? Math.min(0.25, len)
    out.push(v); pos += v; len -= v
  }
  return out
}
/** `common`: the common syncopations as one note (Settings › Score), used only
 *  where it means fewer tied notes; otherwise every beat shows */
export function splitLength(pos: number, len: number, barUnits: number, compound = false, common = false): number[] {
  const strict = split(pos, len, barUnits, compound, false)
  if (!common) return strict
  const loose = split(pos, len, barUnits, compound, true)
  return loose.length < strict.length ? loose : strict
}

export function keySpecOf(fifths: number): string {
  return ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'][Math.max(-7, Math.min(7, fifths)) + 7]
}
/** The key signature of a key: tonic 0–11 and minor or not */
export function fifthsOf(tonic: number, minor: boolean): number {
  const major = ((minor ? tonic + 3 : tonic) % 12 + 12) % 12
  return [0, -5, 2, -3, 4, -1, -6, 1, -4, 3, -2, 5][major]
}
const SHARP = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b']
const FLAT = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b']
/** A key as the score writes it ("f#/4"), sharps or flats by the key */
export function spell(midi: number, fifths: number): string {
  const name = (fifths < 0 ? FLAT : SHARP)[midi % 12]
  return `${name}/${Math.floor(midi / 12) - 1}`
}

// ── The score ────────────────────────────────────────────────────────────────
interface Q { s: number; e: number; midi: number; finger?: number; graces?: ScoreNote[] }
type VoiceKey = 'R' | 'L' | 'R2' | 'L2'

/** A rolled chord (its notes one after another, up or down, all held on) starts
 *  together on the score: on the first note or the last, whichever is on the beat */
export function rollsTogether(notes: ScoreNote[], beatTimes: number[], den = 4): ScoreNote[] {
  const out = new Map<ScoreNote, number>()
  const tick = (t: number) => beatAt(beatTimes, t) * TPW / den
  const off = (t: number) => { const u = tick(t) / 6; return Math.abs(u - Math.round(u)) }
  const scan = (list: ScoreNote[], least: number) => {
    // the notes struck together, in order (a tune note may sound with the first of the roll)
    const steps: ScoreNote[][] = []
    for (const n of list.filter(n => !out.has(n)).sort((a, b) => a.time - b.time)) {
      const now = steps[steps.length - 1]
      if (now && n.time - now[0].time < 0.012) now.push(n); else steps.push([n])
    }
    const low = steps.map(g => Math.min(...g.map(n => n.midi))), high = steps.map(g => Math.max(...g.map(n => n.midi)))
    const near = (j: number) => { const a = steps[j][0].time, b = steps[j + 1]?.[0].time ?? Infinity; return b - a <= 0.13 && tick(b) - tick(a) <= 1.8 }
    for (let i = 0; i < steps.length;) {
      let up = i, down = i
      while (near(up) && low[up + 1] > low[up]) up++
      while (near(down) && high[down + 1] < high[down]) down++
      const j = Math.max(up, down), roll = steps.slice(i, j + 1).flat(), first = steps[i][0].time, last = steps[j][0].time
      const count = j - i + 1
      const held = Math.max(0.12, (last - first) * 0.5)
      // no more than a hand can hold: a wider sweep is a run
      const reach = (['R', 'L'] as const).every(h => { const k = roll.filter(n => n.hand === h).map(n => n.midi); return !k.length || Math.max(...k) - Math.min(...k) <= 16 })
      if (count >= least && reach && roll.every(n => n.time + n.dur - last >= held && (count > 2 || tick(n.time + n.dur) - tick(last) >= 5.5))) {
        const to = off(last) < off(first) - 0.1 ? last : first
        for (const n of roll) out.set(n, to)
        i = j + 1
      } else i++
    }
  }
  scan(notes, 3)                               // through both hands, then in each
  for (const h of ['R', 'L']) scan(notes.filter(n => n.hand === h), 2)
  return out.size ? notes.map(n => { const t = out.get(n); return t === undefined ? n : { ...n, time: t, dur: n.time + n.dur - t } }) : notes
}

export function buildScore(inp: ScoreInput): Score {
  const grid = inp.grid ?? 1
  const beats = inp.beatTimes
  const sigAt = (t: number) => { let s = inp.timeSigs[0] ?? { num: 4, den: 4, time: 0 }; for (const x of inp.timeSigs) if (x.time <= t + 1e-6) s = x; return s }
  const bars: ScoreBar[] = inp.barStarts.map((start, i) => {
    const sig = sigAt(start)
    return { n: i + 1, num: sig.num, den: sig.den, units: Math.max(1, Math.round(sig.num * TPW / sig.den)), start, end: inp.barStarts[i + 1] ?? inp.duration, R: [], L: [] }
  })
  // A pickup written as its own short time (many programs save the upbeat as a
  // bar of 1/8 or 1/4, then the song's 4/4): printed music shows 4/4 from the
  // start and leaves the pickup bar short, so nothing seems to change in bar 2
  if (bars.length > 1 && bars[0].units < bars[1].units && (bars[0].num !== bars[1].num || bars[0].den !== bars[1].den)) {
    bars[0].pickup = true
    bars[0].shown = { num: bars[1].num, den: bars[1].den }
  }
  const notes = rollsTogether(inp.notes, inp.beatTimes, inp.timeSigs[0]?.den ?? 4)
  const swing = inp.swing !== false && isSwung(notes, beats)
  if (!bars.length) return { bars, keyFifths: inp.keyFifths, grid, swing }

  const barBeat = bars.map(b => beatAt(beats, b.start))
  const offsets: number[] = []
  bars.reduce((acc, b, i) => { offsets[i] = acc; return acc + b.units }, 0)
  const total = offsets[bars.length - 1] + bars[bars.length - 1].units
  const barOf = (u: number) => { let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (offsets[m] <= u) lo = m; else hi = m - 1 } return lo }
  const barOfBeat = (b: number) => { let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (barBeat[m] <= b + 1e-6) lo = m; else hi = m - 1 } return lo }
  const beatTicks = (bi: number) => TPW / bars[bi].den
  const tickTime = (u: number) => { const bi = barOf(u); return timeAt(beats, barBeat[bi] + (u - offsets[bi]) / beatTicks(bi)) }
  const beatKey = (u: number) => { const bi = barOf(u); return `${bi}:${Math.floor((u - offsets[bi]) / 12)}` }   // the quarter it's in

  // a swung off-beat (two thirds in) is read as the half
  const unswing = (b: number) => {
    if (!swing) return b
    const f = frac(b)
    return f > 0.56 && f < 0.78 ? Math.floor(b) + 0.5 : b
  }

  for (const hand of ['R', 'L'] as const) {
    const mine = notes.filter(n => n.hand === hand)
    // which beats are in three: their notes sit on thirds much better than on the grid
    const tripletBeats = new Set<string>()
    const byBeat = new Map<string, number[]>()
    for (const n of mine) {
      const b = unswing(beatAt(beats, n.time)), bi = barOfBeat(b)
      if ((bars[bi].den !== 4 && bars[bi].den !== 2) || inp.triplets === false) continue
      const inBar = (b - barBeat[bi]) * beatTicks(bi) / 12 + 1e-6   // in quarters, also in 2/2
      const k = `${bi}:${Math.floor(inBar)}`
      byBeat.set(k, [...(byBeat.get(k) ?? []), frac(inBar)])
    }
    const step = grid === 1 ? 0.25 : 0.5
    for (const [k, fs] of byBeat) {
      const onThird = fs.some(f => Math.min(Math.abs(f - 1 / 3), Math.abs(f - 2 / 3)) < 0.06)
      if (!onThird || new Set(fs.map(f => Math.round(f * 3) % 3)).size < 2) continue
      const err = (g: number) => fs.reduce((a, f) => a + Math.abs(f - Math.round(f / g) * g), 0)
      if (err(1 / 3) < err(step) * 0.6) tripletBeats.add(k)
    }
    // the finest value of each half beat (an eighth): sixteenths, unless its notes
    // sit just as cleanly on a sixteenth triplet, thirty-seconds or sixty-fourths.
    // Strict, so a grace note or a hand-played note never turns into one
    const fine = new Map<string, number>()       // bar:half beat → 2 (triplet), 1.5 or 0.75
    const cells = new Map<string, number[]>()    // where its notes start, in ticks
    if (grid === 1 && !swing) {
      for (const n of mine) {
        const b = beatAt(beats, n.time)
        let bi = barOfBeat(b), at = (b - barBeat[bi]) * beatTicks(bi)
        if (at > bars[bi].units - 0.3 && bi + 1 < bars.length) { bi++; at = 0 }
        const cell = Math.floor((at + 0.3) / 6), k = `${bi}:${cell}`
        if (tripletBeats.has(`${bi}:${cell >> 1}`)) continue
        cells.set(k, [...(cells.get(k) ?? []), at - cell * 6])
      }
      for (const [k, at] of cells) {
        const on = (g: number, tol: number) => at.every(p => Math.abs(p - Math.round(p / g) * g) <= tol), n = new Set(at.map(p => Math.round(p * 4))).size
        if (on(3, 0.35)) continue
        if (inp.triplets !== false && n > 1 && on(2, 0.3)) fine.set(k, 2)
        else if (on(1.5, n > 1 ? 0.25 : 0.05)) fine.set(k, 1.5)
        else if (n > 3 && on(0.75, 0.15)) fine.set(k, 0.75)
      }
    }
    // swung sixteenths (long-short all the way) are written straight, like swung eighths
    const longShort = [...fine].filter(([k, g]) => g === 2 && !cells.get(k)!.some(p => Math.abs(p - 2) < 0.4)).map(([k]) => k)
    if (longShort.length >= 8 && longShort.length >= 2 * ([...fine.values()].filter(g => g === 2).length - longShort.length)) for (const k of longShort) fine.delete(k)
    const fineAt = (u: number) => { const bi = barOf(u); return fine.get(`${bi}:${Math.floor((u - offsets[bi]) / 6)}`) }
    // a place in the song, in ticks from bar 1, rounded to its beat's grid
    const place = (t: number): number => {
      const b = unswing(beatAt(beats, t)), bi = barOfBeat(b)
      const inBar = (b - barBeat[bi]) * beatTicks(bi)
      const g = tripletBeats.has(`${bi}:${Math.floor(inBar / 12 + 1e-6)}`) ? 4 : fine.get(`${bi}:${Math.floor((inBar + 0.3) / 6)}`) ?? 3 * grid
      return offsets[bi] + Math.max(0, Math.round(inBar / g) * g)
    }
    const minLen = 3 * grid
    const placed: Q[] = mine.map(n => {
      const s = Math.min(place(n.time), total - minLen)
      return { s, e: Math.max(s + (tripletBeats.has(beatKey(s)) ? 4 : fineAt(s) ?? minLen), Math.min(place(n.time + n.dur), total)), midi: n.midi, finger: n.finger }
    })

    // a quick slide from the key next door (D♯ into E) that would land on its main
    // note's place is a grace note before it, not one more note in the chord
    const slides = new Set<Q>()
    const order = mine.map((n, i) => ({ n, q: placed[i] })).sort((a, b) => a.n.time - b.n.time)
    for (let i = order.length - 1; i >= 0; i--) {
      const { n, q } = order[i]
      for (let j = i + 1; j < order.length && order[j].n.time - n.time <= 0.16; j++) {
        const { n: m, q: to } = order[j], step = Math.abs(m.midi - n.midi)
        if (slides.has(to) || to.s !== q.s || step < 1 || step > 2 || m.time - n.time < 0.02 || n.time + n.dur > m.time + 0.06 || m.dur < n.dur * 1.4) continue
        to.graces = [n, ...(to.graces ?? [])]
        slides.add(q)
        break
      }
    }

    // a key struck twice at once (doubled in the file) is one note, the longer one
    const longest = new Map<string, Q>()
    for (const q of placed) if (!slides.has(q)) { const k = `${q.s}:${q.midi}`, o = longest.get(k); if (!o || q.e > o.e) longest.set(k, { ...q, finger: q.finger ?? o?.finger, graces: q.graces ?? o?.graces }) }
    const qs = [...longest.values()]
    // and a key struck again has been let go: it can't be held in one voice and played in the other
    const struck = new Map<number, Q>(), rings = new Set<Q>()   // rings: past its own repeat, so its length says nothing
    for (const q of [...qs].sort((a, b) => a.s - b.s)) { const o = struck.get(q.midi); if (o && o.e > q.s) { o.e = q.s; rings.add(o) } struck.set(q.midi, q) }

    // the second voice: notes moving above a held note, or under a tune note held on
    // top. They must really sound together, not just overlap a little in legato
    const lower = new Set<Q>()
    if (inp.voices !== false) for (const q of qs) {
      if (q.e - q.s < 12) continue
      const inside = qs.filter(o => o !== q && o.s > q.s && o.s < q.e)
      if (!inside.length || !inside.every(o => Math.min(o.e, q.e) - o.s >= Math.min(6, o.e - o.s))) continue
      if (inside.every(o => o.midi > q.midi)) lower.add(q)
      else if (inside.every(o => o.midi < q.midi) && !lower.has(q) && !rings.has(q)) {
        for (const o of inside) lower.add(o)
        // what is struck with the tune note and let go before the others move goes with them
        const first = Math.min(...inside.map(o => o.s))
        for (const o of qs) if (o.s === q.s && o.midi < q.midi && o.e < q.e && o.e <= first + 1) lower.add(o)
      }
    }
    // a note struck with the tune and struck again in the second voice starts there too
    for (const o of qs) {
      if (lower.has(o) || !qs.some(t => t.s === o.s && t.midi > o.midi && t.e > o.e && !lower.has(t))) continue
      if ([...lower].some(l => l.midi === o.midi && l.s === o.e) && ![...lower].some(l => l.s < o.e && l.e > o.s)) lower.add(o)
    }
    const upper = qs.filter(q => !lower.has(q))

    const write = (voice: Q[], key: VoiceKey, ghostRests: boolean) => {
      const chords = new Map<number, { keys: Set<number>; end: number }>()
      const fingerAt = new Map<string, number>()   // start:key → finger
      for (const q of voice) { const c = chords.get(q.s) ?? { keys: new Set<number>(), end: q.s }; c.keys.add(q.midi); c.end = Math.max(c.end, q.e); chords.set(q.s, c); if (q.finger) fingerAt.set(`${q.s}:${q.midi}`, q.finger) }
      const slidesAt = new Map<number, ScoreNote[]>()
      for (const q of voice) if (q.graces) slidesAt.set(q.s, [...(slidesAt.get(q.s) ?? []), ...q.graces].sort((a, b) => a.time - b.time))
      const starts = [...chords.keys()].sort((a, b) => a - b)
      const spans: { s: number; e: number; keys: number[] | null }[] = []
      let at = 0
      starts.forEach((s, i) => {
        if (s > at) spans.push({ s: at, e: s, keys: null })
        const c = chords.get(s)!
        const next = starts[i + 1] ?? total
        let e = Math.min(c.end, next)
        // a short note (staccato, or let go early) is printed as a full value, not as
        // half of it and a little rest: up to the next note, or to the end of its eighth
        const inBar = s - offsets[barOf(s)], cell = s - (inBar % 6) + 6, to = inBar % 6 === 0 ? Math.min(next, cell) : next
        if (e < to && to <= cell && e - s >= (to - s) * 0.45) e = to
        spans.push({ s, e, keys: [...c.keys].sort((a, b) => a - b) })
        at = e
      })
      if (at < total) spans.push({ s: at, e: total, keys: null })
      for (const bar of bars) bar[key] = bar[key] ?? []
      for (const sp of spans) {
        let u = sp.s
        while (u < sp.e) {
          const bi = barOf(u), bar = bars[bi], bt = 12
          const barEnd = offsets[bi] + bar.units
          const pos = u - offsets[bi]
          const beatNo = Math.floor(pos / bt)
          let upto: number, parts: number[], trip: number | undefined
          const end = sp.e - offsets[bi]
          const inThree = (b: number) => tripletBeats.has(`${bi}:${b}`), half = Math.floor(pos / 6)
          // a group of three is only written where the note starts or ends inside it
          const cuts = (from: number, size: number) => pos > from || (end > from && end < from + size)
          if (fine.get(`${bi}:${half}`) === 2 && !inThree(beatNo) && cuts(half * 6, 6)) {
            upto = Math.min(sp.e, offsets[bi] + (half + 1) * 6)
            const len = upto - u
            parts = len === 4 ? [4] : Array.from({ length: Math.max(1, Math.round(len / 2)) }, () => 2)
            trip = bi * 1000 + 500 + half
          } else if (inThree(beatNo) && cuts(beatNo * bt, bt)) {
            // inside a beat in three: triplet eighths, or a quarter of the triplet
            upto = Math.min(sp.e, offsets[bi] + (beatNo + 1) * bt)
            const len = upto - u, at3 = pos % bt
            parts = len === bt && at3 === 0 ? [bt] : len === 8 && at3 !== 8 ? [8] : Array.from({ length: Math.max(1, Math.round(len / 4)) }, () => 4)
            trip = parts.length === 1 && parts[0] === bt ? undefined : bi * 1000 + beatNo
          } else {
            // straight values up to the next beat in three (or the bar line)
            let stop = barEnd
            for (let b = beatNo; offsets[bi] + b * bt < barEnd; b++) if (inThree(b) && end > b * bt && end < (b + 1) * bt) { stop = offsets[bi] + b * bt; break }
            const last = Math.floor(end / 6)
            if (end > last * 6 && end < bar.units && last > half && fine.get(`${bi}:${last}`) === 2 && !inThree(last >> 1)) stop = Math.min(stop, offsets[bi] + last * 6)
            upto = Math.min(sp.e, stop)
            parts = splitLength(pos / 3, (upto - u) / 3, bar.units / 3, bar.den === 8 && bar.num % 3 === 0, !!sp.keys && inp.syncopation !== 'beats').map(x => x * 3)   // rests always show the beats
          }
          let p = pos
          parts.forEach((len, j) => {
            const last = j === parts.length - 1 && upto === sp.e
            const ev: ScoreEvent = { pos: p, len, keys: sp.keys, tie: !!sp.keys && !last, time: tickTime(offsets[bi] + p) }
            if (sp.keys && u === sp.s && j === 0) { const f = sp.keys.map(k => fingerAt.get(`${sp.s}:${k}`)); if (f.some(Boolean)) ev.fingers = f }
            if (sp.keys && u === sp.s && j === 0 && slidesAt.has(sp.s)) {
              const groups: ScoreNote[][] = []
              for (const n of slidesAt.get(sp.s)!) { const g = groups[groups.length - 1]; if (g && n.time - g[0].time < 0.02) g.push(n); else groups.push([n]) }
              ev.graces = groups.map(g => ({ keys: [...new Set(g.map(n => n.midi))].sort((a, b) => a - b), value: groups.length > 1 ? '16' : '8', slash: true }))
            }
            if (trip !== undefined) ev.triplet = trip
            if (!sp.keys && ghostRests) ev.ghost = true
            bar[key]!.push(ev)
            p += len
          })
          u = upto
        }
      }
    }
    write(upper, hand, false)
    const second: VoiceKey = hand === 'R' ? 'R2' : 'L2'
    if (lower.size) {
      write([...lower], second, true)
      // the second voice only in bars where it plays
      for (const bar of bars) if (bar[second]?.every(e => !e.keys)) delete bar[second]
    }
    for (const bar of bars) if (bar[hand].every(e => !e.keys)) bar[hand] = [{ pos: 0, len: bar.units, keys: null, tie: false, time: bar.start }]
  }

  // the file's own writing, wherever the song still plays it
  const file = inp.fromFile
  if (file) bars.forEach((b, i) => {
    if (file.fifths[i] !== undefined) b.fifths = file.fifths[i]
    if (file.shown[i]) b.shown = file.shown[i]
    for (const hand of ['R', 'L'] as const) {
      const f = file[hand][i], second = hand === 'R' ? 'R2' : 'L2'
      if (!f) continue
      b[hand] = f.events
      if (f.second) b[second] = f.second; else delete b[second]
      if (f.third) b[hand === 'R' ? 'R3' : 'L3'] = f.third
    }
  })

  // sharps and flats: every key written by the key, the chord and where it goes next
  const ctx = { fifths: inp.keyFifths, tonic: inp.keyTonic ?? (((inp.keyFifths * 7) % 12) + 12) % 12, minor: !!inp.keyMinor, mode: inp.accidentals ?? 'harmony' }
  const harmony = (inp.harmony ?? []).slice().sort((a, b) => a.time - b.time)
  const chordAt = (t: number) => { let c: string[] | undefined; for (const h of harmony) { if (h.time <= t + 0.03) c = h.notes; else break } return c }
  for (const key of ['R', 'L', 'R2', 'L2', 'R3', 'L3'] as const) {
    const evs = bars.flatMap(b => b[key] ?? []).filter(e => e.keys && !e.ghost)
    const keyAt = new Map(bars.flatMap(b => (b[key] ?? []).map(e => [e, b.fifths] as const)))
    evs.forEach((ev, i) => {
      if (ev.names) return   // named by the file
      const prev = evs[i - 1]
      if (prev?.tie && prev.names && prev.keys!.join() === ev.keys!.join()) { ev.names = prev.names; return }   // tied on: as it began
      let j = i + 1
      while (j < evs.length && evs[j - 1].tie && evs[j].keys!.join() === evs[j - 1].keys!.join()) j++
      const chord = chordAt(ev.time)
      const f = keyAt.get(ev), here = f === undefined || f === inp.keyFifths ? ctx : { ...ctx, fifths: f, tonic: ((f * 7 + (ctx.minor ? 9 : 0)) % 12 + 12) % 12 }
      for (const g of ev.graces ?? []) g.names ??= g.keys.map(k => vexKey(spellNote(k, here, { next: ev.keys! })))
      ev.names = ev.keys!.map(k => vexKey(spellNote(k, here, { chord, next: evs[j]?.keys ?? undefined, prev: prev?.keys ?? undefined })))
    })
  }

  // each staff's clef, bar by bar
  const clefR = clefPlan(bars, 'R', inp.clefChanges !== false), clefL = clefPlan(bars, 'L', inp.clefChanges !== false)
  bars.forEach((b, i) => { b.clef = { R: file?.R[i]?.clef ?? clefR[i], L: file?.L[i]?.clef ?? clefL[i] } })

  // the sustain pedal, bar by bar
  for (const p of inp.pedal ?? []) {
    for (const [time, down] of [[p.down, true], [p.up, false]] as const) {
      const bi = barOfBeat(beatAt(beats, time))
      if (bars[bi]) (bars[bi].pedal ??= []).push({ time, down })
    }
  }
  // chord names where they change, on the nearest eighth; the weight says how
  // much each one carries: how long it lasts, more on beat 1, some on a beat
  const changes: { tick: number; name: string; time: number }[] = []
  for (const c of inp.chords ?? []) {
    if (!c.name || c.name === changes[changes.length - 1]?.name) continue
    const b = beatAt(beats, c.time), bi = barOfBeat(b)
    if (!bars[bi]) continue
    const pos = Math.min(bars[bi].units - 1, Math.max(0, Math.round((b - barBeat[bi]) * beatTicks(bi) / 6) * 6))
    changes.push({ tick: offsets[bi] + pos, name: c.name, time: c.time })
  }
  changes.forEach((c, k) => {
    const bi = barOf(c.tick), pos = c.tick - offsets[bi]
    const lasts = (changes[k + 1]?.tick ?? total) - c.tick
    const weight = lasts + (pos === 0 ? 24 : pos % beatTicks(bi) === 0 ? 6 : 0)
    ;(bars[bi].chords ??= []).push({ pos, name: c.name, time: c.time, weight })
  })
  // written as the file has it: no swing mark of Orfeo's, unless its own bars need it
  const ours = !file || bars.some((b, i) => (['R', 'L'] as const).some(h => !file[h][i] && b[h].some(e => e.keys)))
  return { bars, keyFifths: bars[0]?.fifths ?? inp.keyFifths, grid, swing: swing && ours }
}
