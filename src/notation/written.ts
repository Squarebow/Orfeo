import type { ScoreEvent, ScoreNote, Clef } from './score'
import { beatAt, timeAt, fifthsOf, TPW } from './score'

// ── The notation a file came with ───────────────────────────────────────────
// A MusicXML (or Guitar Pro, Capella) file says how its music is WRITTEN: which
// value each note has, sharp or flat, voices, triplets, grace notes, clefs,
// keys. Orfeo plays MIDI, which holds none of that, so the import used to throw
// it away and the score was worked out again from the sounding notes. Now:
// - extractWritten() takes the writing from the import library's score, as
//   small as it can be made (WrittenScore);
// - writtenTexts() / readWritten() keep it inside the converted MIDI file, in
//   text marks (ORFEO_SCORE:…), so every saved version still has it;
// - matchWritten() lays it over the song as it is NOW, bar by bar and hand by
//   hand: a bar whose notes still match is drawn as written, one changed since
//   (edited, arranged, moved to the other hand) by Orfeo's own rules (score.ts).
// Everything the library reads is kept, also what isn't drawn yet (slurs,
// dynamics, 8va lines). The file's own fingering goes onto the notes themselves
// at import (writtenFingers), like fingers set in Orfeo. Pure: no store, no drawing.

export const SCORE_PREFIX = 'ORFEO_SCORE:'
const VERSION = 1
const Q = 960   // the import library's ticks in a quarter note

/** What's marked on a note */
export const MARK = { tieIn: 1, tieOut: 2, staccato: 4, accent: 8, strongAccent: 16, tenuto: 32, slurFrom: 64, slurTo: 128, ornament: 256, ring: 512 } as const
/** [MIDI key, sharps (+) or flats (−) or null where the file doesn't say, marks, finger 1–5 or 0] */
export type WNote = [number, number | null, number, number?]
export interface WBeat {
  d: number               // 1 whole, 2 half, 4 quarter … 128; −2 a double whole
  o?: number              // dots
  t?: [number, number, number]   // tuplet: n in the time of m, and which group in the voice
  g?: 1 | 2               // a grace note: 1 on the beat, 2 before it
  r?: 1                   // a rest
  l?: number              // its real length in ticks, where that isn't its value's (a gap before a voice comes in)
  e?: 1                   // a gap: takes time, nothing written
  n?: WNote[]
  dy?: number; ot?: number; fe?: 1; cr?: number; br?: number; tx?: string   // dynamics, 8va, fermata, crescendo, rolled chord, words
}
export interface WBar { n: number; d: number; k: number; m?: 1; tf?: 1; rs?: 1; rc?: number; ae?: number }   // time, key (minor), swung, repeats, endings
export interface WPart { name: string; bars: { c: number; v: WBeat[][]; p?: [number, number][] }[] }
export interface WrittenScore {
  v: number
  play: number[]          // which written bar each played bar is (repeats are played out)
  len: number[]           // each played bar's length, ticks
  noKey?: 1               // the file never set its key (Guitar Pro says C then): Orfeo finds it
  bars: WBar[]
  parts: WPart[]          // one per staff
}

// ── At import ────────────────────────────────────────────────────────────────
const ALTER: Record<number, number> = { 2: 0, 3: 1, 4: 2, 5: -1, 6: -2 }   // NoteAccidentalMode
const NATURAL = [0, 2, 4, 5, 7, 9, 11]
const mod = (a: number, n: number) => ((a % n) + n) % n

function noteOf(n: any, transposing: boolean): WNote {
  const midi = n.realValue as number
  let alter: number | null = transposing ? null : ALTER[n.accidentalMode] ?? null
  if (alter !== null && !NATURAL.includes(mod(midi - alter, 12))) alter = null
  const marks = (n.isTieDestination ? MARK.tieIn : 0) | (n.isTieOrigin ? MARK.tieOut : 0) | (n.isStaccato ? MARK.staccato : 0)
    | (n.accentuated === 1 ? MARK.accent : 0) | (n.accentuated === 2 ? MARK.strongAccent : 0) | (n.accentuated === 3 ? MARK.tenuto : 0)
    | (n.isSlurOrigin ? MARK.slurFrom : 0) | (n.isSlurDestination ? MARK.slurTo : 0) | (n.isTrill || n.ornament ? MARK.ornament : 0) | (n.isLetRing ? MARK.ring : 0)
  const f = n.leftHandFinger >= 0 ? n.leftHandFinger : n.rightHandFinger
  return f >= 0 && f <= 4 ? [midi, alter, marks, f + 1] : [midi, alter, marks]
}

/** The writing of an imported score. `played`: its bars in the order they're played, with their length. */
export function extractWritten(score: any, played: { bar: number; len: number }[]): WrittenScore {
  const out: WrittenScore = { v: VERSION, play: played.map(p => p.bar), len: played.map(p => p.len), bars: [], parts: [] }
  const staves = score.tracks.flatMap((t: any) => t.staves.map((s: any) => ({ t, s }))).filter(({ t, s }: any) => !t.isPercussion && !s.isPercussion)
  const keys = staves.find(({ s }: any) => !s.transpositionPitch && !s.displayTranspositionPitch)?.s ?? staves[0]?.s
  score.masterBars.forEach((mb: any, i: number) => {
    const b: WBar = { n: mb.timeSignatureNumerator, d: mb.timeSignatureDenominator, k: keys?.bars[i]?.keySignature ?? 0 }
    if (keys?.bars[i]?.keySignatureType === 1) b.m = 1
    if (mb.tripletFeel) b.tf = 1
    if (mb.isRepeatStart) b.rs = 1
    if (mb.repeatCount) b.rc = mb.repeatCount
    if (mb.alternateEndings) b.ae = mb.alternateEndings
    out.bars.push(b)
  })
  for (const { t, s } of staves) {
    // a guitar's staff (tuned strings, written an octave up): its clef and names aren't the piano's
    const transposing = !!(s.transpositionPitch || s.displayTranspositionPitch || s.isStringed)
    out.parts.push({ name: String(t.name ?? '').slice(0, 60), bars: s.bars.map((bar: any) => {
      const v: WBeat[][] = bar.voices.map((voice: any) => {
        const groups: unknown[] = []
        return voice.beats.map((bt: any) => {
          const w: WBeat = { d: bt.duration }
          if (bt.dots) w.o = bt.dots
          if (bt.hasTuplet) {
            let g = groups.indexOf(bt.tupletGroup)
            if (g < 0) g = groups.push(bt.tupletGroup) - 1
            w.t = [bt.tupletNumerator, bt.tupletDenominator, g]
          }
          if (bt.graceType) w.g = bt.graceType === 1 ? 1 : 2
          if (bt.isEmpty) w.e = 1
          else if (!bt.notes.length) w.r = 1
          else w.n = bt.notes.map((n: any) => noteOf(n, transposing))
          if (!w.g && Math.abs(bt.displayDuration - beatLen(w) * Q) > 1.5) w.l = bt.displayDuration
          if (bt.ottava !== 2) w.ot = bt.ottava
          if (bt.fermata) w.fe = 1
          if (bt.crescendo) w.cr = bt.crescendo
          if (bt.brushType) w.br = bt.brushType
          if (bt.showDynamics || bt.dynamics !== bt.previousBeat?.dynamics) w.dy = bt.dynamics
          if (bt.text) w.tx = String(bt.text).slice(0, 80)
          return w
        })
      }).filter((beats: WBeat[]) => beats.some(b => !b.e))   // the library pads a bar with empty voices
      const clef = transposing ? 0 : bar.clef   // 0: Orfeo chooses
      const p = (bar.sustainPedals ?? []).map((m: any) => [m.pedalType, Math.round(m.ratioPosition * 1000) / 1000] as [number, number])
      return p.length ? { c: clef, v, p } : { c: clef, v }
    }) })
  }
  return out
}

/** The time signature a bar of this length needs, so an upbeat (or a bar split by a repeat) has its bar line where it's written */
export function timeForLength(n: number, d: number, len: number): { n: number; d: number } {
  if (Math.abs(n * 4 * Q / d - len) < 1) return { n, d }
  for (const den of [d, 4, 8, 16, 32, 64]) {
    const num = len * den / (4 * Q)
    if (num >= 1 && num < 128 && Math.abs(num - Math.round(num)) < 1e-6) return { n: Math.round(num), d: den }
  }
  return { n, d }
}

// ── In the file ──────────────────────────────────────────────────────────────
const CHUNK = 8000   // characters in one mark: MIDI readers choke on one very long text
export function writtenTexts(w: WrittenScore): string[] {
  // plain ASCII: MIDI text is one byte a character
  const json = JSON.stringify(w).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
  const n = Math.max(1, Math.ceil(json.length / CHUNK))
  return Array.from({ length: n }, (_, i) => `${SCORE_PREFIX}${i}/${n}:${json.slice(i * CHUNK, (i + 1) * CHUNK)}`)
}
export function readWritten(meta: { text?: string }[] | undefined): WrittenScore | undefined {
  const parts: string[] = []
  let n = 0
  for (const m of meta ?? []) {
    if (typeof m.text !== 'string' || !m.text.startsWith(SCORE_PREFIX)) continue
    const colon = m.text.indexOf(':', SCORE_PREFIX.length)
    const [i, of] = m.text.slice(SCORE_PREFIX.length, colon).split('/').map(Number)
    if (colon < 0 || !Number.isInteger(i) || !Number.isInteger(of)) return undefined
    parts[i] = m.text.slice(colon + 1); n = of
  }
  if (!n || parts.length !== n || Array.from(parts).some(p => p === undefined)) return undefined
  try {
    const w = JSON.parse(parts.join('')) as WrittenScore
    return w?.v === VERSION && Array.isArray(w.play) && Array.isArray(w.bars) && Array.isArray(w.parts) ? w : undefined
  } catch { return undefined }
}

/** Notation read again from the original of a song converted before Orfeo kept it, by the converted file's path */
const attached = new Map<string, WrittenScore>()
const pathKey = (p: string) => p.replace(/\\/g, '/').toLowerCase()
export const attachWritten = (path: string, w: WrittenScore) => { attached.set(pathKey(path), w) }
export const attachedWritten = (path: string) => attached.get(pathKey(path))

// ── Laying it over the song ──────────────────────────────────────────────────
export interface FileBars {
  R: (FileBar | undefined)[]; L: (FileBar | undefined)[]     // per bar of the song: as written, where the notes still match
  fifths: (number | undefined)[]                             // the key signature of each bar
  shown: ({ num: number; den: number } | undefined)[]        // the time signature written
  why: { R: Record<string, number>; L: Record<string, number> }   // bars left to Orfeo's rules, and why
}
export interface FileBar { events: ScoreEvent[]; second?: ScoreEvent[]; third?: ScoreEvent[]; clef?: Clef }

const beatLen = (b: WBeat) => {   // in quarters
  if (b.l !== undefined) return b.l / Q
  const base = b.d < 0 ? 4 * -b.d : 4 / b.d
  return base * (2 - 2 ** -(b.o ?? 0)) * (b.t ? b.t[1] / b.t[0] : 1)
}

interface Expected { midi: number; q: number; len: number; bar: number; loose: number; free: boolean; trill: boolean; finger?: number }
/** A staff's sounding notes, bar by bar as played, in quarters from the start */
function expected(w: WrittenScore, part: WPart, starts: number[]): Expected[] {
  const out: Expected[] = []
  const open = new Map<number, Expected>()   // tied on
  const last: Expected[][] = []              // each voice's last notes: a grace note takes its time from them
  w.play.forEach((wb, p) => {
    const tf = w.bars[wb]?.tf ? 0.2 : 0
    ;(part.bars[wb]?.v ?? []).forEach((voice, vi) => {
      let at = 0, afterGrace = false
      for (const b of voice) {
        const len = b.g ? 0 : beatLen(b)
        if (b.g) for (const e of last[vi] ?? []) e.free = true
        else last[vi] = []
        for (const [midi, , marks, finger] of b.n ?? []) {
          const o = open.get(midi)
          if (marks & MARK.tieIn && o) { o.len += len; if (!(marks & MARK.tieOut)) open.delete(midi); continue }
          const e: Expected = { midi, q: starts[p] + at, len, bar: p, loose: b.g ? 1.05 : Math.max(afterGrace ? 0.5 : p === 0 && at === 0 ? 0.3 : 0.07, tf, b.br || marks & MARK.ornament ? 0.5 : 0), free: !!(b.g || afterGrace || b.br || tf || marks & (MARK.staccato | MARK.ornament | MARK.ring)), trill: !!(marks & MARK.ornament), finger }
          out.push(e)
          if (!b.g) last[vi].push(e)
          if (marks & MARK.tieOut) open.set(midi, e)
        }
        afterGrace = !!b.g
        at += len
      }
    })
  })
  return out
}

interface Played { midi: number; q: number; len: number; note: ScoreNote }
const near = (list: Played[] | undefined, q: number, tol: number, taken?: Set<Played>): Played | undefined => {
  if (!list) return undefined
  let lo = 0, hi = list.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].q < q - tol) lo = m + 1; else hi = m }
  let best: Played | undefined
  for (; lo < list.length && list[lo].q <= q + tol; lo++) if (!taken?.has(list[lo]) && (!best || Math.abs(list[lo].q - q) < Math.abs(best.q - q))) best = list[lo]
  return best
}

/** The file's own fingering for each track's notes (`q`: quarters from the
 *  start). Every staff with finger numbers goes to the track that plays it, a
 *  repeat gets them each time. Empty for a track without any. */
export function writtenFingers(w: WrittenScore, tracks: { midi: number; q: number }[][]): (number | undefined)[][] {
  const out: (number | undefined)[][] = tracks.map(() => [])
  const starts: number[] = []
  w.len.reduce((at, l, i) => { starts[i] = at; return at + l / Q }, 0)
  const played = tracks.map(notes => {
    const byKey = new Map<number, (Played & { i: number })[]>()
    notes.forEach((n, i) => { const p = { midi: n.midi, q: n.q, len: 0, note: null as never, i }, l = byKey.get(n.midi); if (l) l.push(p); else byKey.set(n.midi, [p]) })
    for (const l of byKey.values()) l.sort((a, b) => a.q - b.q)
    return byKey
  })
  const taken = new Set<number>()
  for (const part of w.parts) {
    const exp = expected(w, part, starts)
    // the track with the most of this staff's notes, the first of equals not yet given to another staff
    let track = -1, most = 0
    if (exp.length) played.forEach((byKey, t) => {
      if (taken.has(t)) return
      const fit = exp.filter(e => near(byKey.get(e.midi), e.q, e.loose)).length / Math.max(exp.length, tracks[t].length)
      if (fit > most) { most = fit; track = t }
    })
    if (track < 0 || most < 0.5) continue
    taken.add(track)
    if (!exp.some(e => e.finger)) continue
    const used = new Set<Played>()
    for (const e of exp) {
      const p = near(played[track].get(e.midi), e.q, e.loose, used) as (Played & { i: number }) | undefined
      if (!p) continue
      used.add(p)
      if (e.finger) out[track][p.i] = e.finger
    }
    if (out[track].length) out[track] = Array.from(tracks[track], (_, i) => out[track][i])
  }
  return out
}

// Letters along the circle of fifths: F C G D A E B, a sharp is seven further
const FIFTHS = ['f', 'c', 'g', 'd', 'a', 'e', 'b'], FIFTHS_PC = [5, 0, 7, 2, 9, 4, 11]
function nameOf(midi: number, alter: number, delta: number, sounding: number): string {
  let pos = FIFTHS_PC.indexOf(mod(midi - alter, 12)) + 7 * alter + delta
  while (pos > 14) pos -= 12          // past a double sharp or flat: the other name
  while (pos < -8) pos += 12
  const l = mod(pos, 7), a = Math.floor(pos / 7)
  return `${FIFTHS[l]}${a > 0 ? '#'.repeat(a) : 'b'.repeat(-a)}/${Math.floor((sounding - a) / 12) - 1}`
}
const staffStep = (name: string) => { const [n, o] = name.split('/'); return Number(o) * 7 + 'cdefgab'.indexOf(n[0]) + (n.length - 1) * (n[1] === '#' ? 0.1 : -0.1) }

export function matchWritten(w: WrittenScore, song: {
  notes: ScoreNote[]; beatTimes: number[]
  bars: { start: number; num: number; den: number }[]
  shift?: number              // the key change that's on, semitones
}): FileBars | null {
  const { bars, beatTimes } = song
  // where bars and notes are, in quarters from the start: the same whatever the tempo
  const barBeat = bars.map(b => beatAt(beatTimes, b.start))
  const barQ: number[] = []
  bars.reduce((at, b, i) => { barQ[i] = at; return at + b.num * 4 / b.den }, 0)
  const starts: number[] = []
  w.len.reduce((at, l, i) => { starts[i] = at; return at + l / Q }, 0)
  // empty bars at the start may be skipped in the player (Settings › skip the
  // empty intro): then the song starts with a later bar of the file
  const lead = w.play.findIndex(b => w.parts.some(p => p.bars[b]?.v.some(v => v.some(x => x.n))))
  if (lead < 0) return null
  const quarter = (t: number) => {
    const b = beatAt(beatTimes, t)
    let lo = 0, hi = bars.length - 1
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (barBeat[m] <= b + 1e-6) lo = m; else hi = m - 1 }
    return barQ[lo] + (b - barBeat[lo]) * 4 / bars[lo].den
  }
  if (!bars.length || !song.notes.length) return null
  const hands = { R: [] as Played[], L: [] as Played[] }
  for (const n of song.notes) { const q = quarter(n.time); hands[n.hand].push({ midi: n.midi, q, len: quarter(n.time + n.dur) - q, note: n }) }
  const byKey = { R: new Map<number, Played[]>(), L: new Map<number, Played[]>() }
  for (const h of ['R', 'L'] as const) {
    hands[h].sort((a, b) => a.q - b.q)
    for (const p of hands[h]) { const l = byKey[h].get(p.midi); if (l) l.push(p); else byKey[h].set(p.midi, [p]) }
  }
  let staves = w.parts.map(p => expected(w, p, starts))

  // which staff each hand plays, and how far the song has been moved in key:
  // whichever fits most notes (tracks can be renumbered, so not by their place)
  if (lead > 0) {
    const first = Math.min(...song.notes.map(n => quarter(n.time))), away = Math.min(...staves.flatMap(s => s.slice(0, 1).map(e => e.q))) - first
    const cut = starts.findIndex(q => Math.abs(q - away) < 0.05)
    if (cut > 0) { const by = starts[cut]; starts.forEach((q, i) => { starts[i] = q - by }); staves = w.parts.map(p => expected(w, p, starts)) }
  }
  const fit = (h: 'R' | 'L', s: number, shift: number) => { let n = 0; for (const e of staves[s]) if (near(byKey[h].get(e.midi + shift), e.q, e.loose)) n++; return n / Math.max(1, staves[s].length, hands[h].length) }
  let best = { score: 0, shift: 0, R: -1, L: -1 }
  const shifts = [...new Set([song.shift ?? 0, 0, ...Array.from({ length: 49 }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2))])]
  for (const shift of shifts) {
    const pick = { R: staves.map((_, s) => fit('R', s, shift)), L: staves.map((_, s) => fit('L', s, shift)) }
    for (let r = -1; r < staves.length; r++) for (let l = -1; l < staves.length; l++) {
      if (r === l) continue
      const score = (pick.R[r] ?? 0) * hands.R.length + (pick.L[l] ?? 0) * hands.L.length
      if (score > best.score + 1e-9) best = { score, shift, R: r, L: l }
    }
    if (best.score >= 0.6 * song.notes.length) break
  }
  if (best.score < 0.1 * song.notes.length) return null

  // the key it's in now: every name moves the same way round the circle of fifths
  const first = w.bars[w.play[0]]?.k ?? 0
  const delta = mod(best.shift, 12) === 0 ? 0 : fifthsOf(mod(first * 7 + best.shift, 12), false) - first
  const keyIn = (wb: number) => { let d = delta; const k = w.bars[wb].k; while (k + d > 7) d -= 12; while (k + d < -7) d += 12; return { fifths: k + d, d } }

  // the bar of the song that is played bar p, where the bar lines agree
  const songBar = starts.map((q, p) => { const i = barQ.findIndex(b => Math.abs(b - q) < 0.01); return i >= 0 && Math.abs(bars[i].num * 4 / bars[i].den - w.len[p] / Q) < 0.01 ? i : -1 })
  const out: FileBars = { R: [], L: [], fifths: [], shown: [], why: { R: {}, L: {} } }
  songBar.forEach((i, p) => {
    if (i < 0) return
    const wb = w.bars[w.play[p]]
    if (!w.noKey) out.fifths[i] = keyIn(w.play[p]).fifths
    if (wb.n !== bars[i].num || wb.d !== bars[i].den) out.shown[i] = { num: wb.n, den: wb.d }
  })

  // two voices (or both hands) on one key: a piano has only one of it, so the
  // sounding note is cut or carried on by the other, whatever's written
  const sameKey = new Map<number, Expected[]>()
  for (const s of new Set([best.R, best.L])) if (s >= 0) for (const e of staves[s]) { const l = sameKey.get(e.midi); if (l) l.push(e); else sameKey.set(e.midi, [e]) }
  const shared = (e: Expected) => sameKey.get(e.midi)!.some(o => o !== e && o.q < e.q + e.len - 0.01 && o.q + o.len > e.q + 0.01)

  for (const h of ['R', 'L'] as const) {
    if (best[h] < 0) continue
    const part = w.parts[best[h]], exp = staves[best[h]]
    const bad = new Map<number, string>()       // played bar → why not
    const used = new Set<Played>(), finger = new Map<string, number>()
    const busy: { midi: number; q: number; end: number }[] = []   // under a trill or turn: more notes sound than are written
    for (const e of exp) {
      // its own note first (a grace note on the same key as its main note has another)
      const p = near(byKey[h].get(e.midi + best.shift), e.q, e.loose, used) ?? (shared(e) ? near(byKey[h].get(e.midi + best.shift), e.q, e.loose) : undefined)
      if (!p) { bad.set(e.bar, 'note missing'); continue }
      if (!e.free && !shared(e) && (p.len > e.len * 1.3 + 0.15 || p.len < e.len * 0.35)) bad.set(e.bar, 'length changed')
      used.add(p)
      if (p.note.finger) finger.set(`${e.bar}:${e.midi}:${Math.round((e.q - starts[e.bar]) * 100)}`, p.note.finger)
      if (e.trill) busy.push({ midi: e.midi + best.shift, q: e.q - 0.1, end: e.q + Math.max(e.len, 0.1) + 0.1 })
    }
    let p = 0
    for (const n of hands[h]) {
      while (p + 1 < starts.length && starts[p + 1] <= n.q + 0.03) p++
      if (used.has(n)) continue
      if (near(byKey[h].get(n.midi), n.q, 0.02) !== n || busy.some(b => n.q >= b.q && n.q <= b.end && Math.abs(n.midi - b.midi) <= 3 && (n.len <= 0.5 || n.midi === b.midi))) continue   // the same key twice at once, or part of an ornament
      bad.set(p, 'note added')
    }
    w.play.forEach((wi, pb) => {
      const i = songBar[pb]
      const no = (why: string) => { out.why[h][why] = (out.why[h][why] ?? 0) + 1 }
      if (i < 0) return no('bar lines differ')
      if (bad.has(pb)) return no(bad.get(pb)!)
      const made = fileBar(part.bars[wi], w.len[pb] / Q, { shift: best.shift, delta: keyIn(wi).d, group: i * 1000,
        time: q => timeAt(beatTimes, barBeat[i] + q * bars[i].den / 4), finger: (midi, q) => finger.get(`${pb}:${midi}:${Math.round(q * 100)}`) })
      if (typeof made === 'string') return no(made)
      out[h][i] = made
    })
  }
  return out
}

const VALUE: Record<number, string> = { [-2]: '1/2', 1: 'w', 2: 'h', 4: 'q', 8: '8', 16: '16', 32: '32', 64: '64', 128: '128' }
const GAPS: [number, string][] = [[48, 'w'], [24, 'h'], [12, 'q'], [6, '8'], [3, '16'], [1.5, '32'], [0.75, '64']]
/** One staff's bar as score events, or why it can't be */
function fileBar(bar: WPart['bars'][number] | undefined, len: number, o: { shift: number; delta: number; group: number; time: (q: number) => number; finger: (midi: number, q: number) => number | undefined }): FileBar | string {
  if (!bar) return 'no such bar'
  const units = len * TPW / 4
  const clef: Clef | undefined = bar.c === 4 ? 'treble' : bar.c === 3 ? 'bass' : undefined
  let voices = bar.v.filter(v => v.some(b => b.n))
  if (!voices.length) return { events: [{ pos: 0, len: units, keys: null, tie: false, time: o.time(0) }], clef }
  // grace notes with nothing after them in their voice (they lead into a rest)
  const lone = voices.filter(v => v.every(b => !b.n || b.g))
  voices = voices.length > lone.length ? voices.filter(v => !lone.includes(v)) : [[...lone[0].filter(b => b.g), { d: 1, r: 1, l: len * Q }]]
  if (voices.length > 3) return 'more than three voices'
  if (voices.length > 1) {   // the highest on top, stems up, the lowest stems down; a third between them
    const mean = (v: WBeat[]) => { const k = v.flatMap(b => b.n?.map(n => n[0]) ?? []); return k.reduce((a, b) => a + b, 0) / k.length }
    voices = [...voices].sort((a, b) => mean(b) - mean(a))
    if (voices.length === 3) voices = [voices[0], voices[2], voices[1]]
  }
  const made: ScoreEvent[][] = []
  for (const [vi, v] of voices.entries()) {
    const evs: ScoreEvent[] = []
    let at = 0, graces: NonNullable<ScoreEvent['graces']> = []
    for (const b of v) {
      const notes = (b.n ?? []).map(([midi, alter, marks]) => ({ midi: midi + o.shift, src: midi, marks, name: alter === null ? null : nameOf(midi, alter, o.delta, midi + o.shift) }))
      notes.sort((a, z) => a.name && z.name ? staffStep(a.name) - staffStep(z.name) : a.midi - z.midi)
      const names = notes.every(n => n.name) ? notes.map(n => n.name!) : undefined
      if (b.e) {   // a gap: as many empty places as its length needs
        const l = beatLen(b)
        let left = l * TPW / 4, p = at * TPW / 4
        for (const [u, d] of GAPS) while (left >= u - 0.01) { evs.push({ pos: p, len: u, keys: null, tie: false, ghost: true, time: o.time(p * 4 / TPW), value: { d, dots: 0 } }); p += u; left -= u }
        at += l
        continue
      }
      const value = VALUE[b.d]
      if (!value) return 'a value Orfeo cannot draw'
      if (b.g) { if (notes.length) graces.push({ keys: notes.map(n => n.midi), names, value, slash: b.g === 2 }); continue }
      const l = beatLen(b)
      const ev: ScoreEvent = { pos: at * TPW / 4, len: l * TPW / 4, keys: notes.length ? notes.map(n => n.midi) : null, tie: notes.some(n => n.marks & MARK.tieOut), time: o.time(at), value: { d: value, dots: b.o ?? 0 } }
      if (b.t) { ev.triplet = o.group + vi * 500 + b.t[2]; ev.tuplet = { n: b.t[0], m: b.t[1] } }
      if (notes.length) {
        if (names) ev.names = names
        if (ev.tie) ev.tied = notes.filter(n => n.marks & MARK.tieOut).map(n => n.midi)
        const fingers = notes.map(n => o.finger(n.src, at))
        if (fingers.some(Boolean)) ev.fingers = fingers
        const m = notes.reduce((a, n) => a | n.marks, 0)
        const marks = [m & MARK.staccato && 'staccato', m & MARK.tenuto && 'tenuto', m & MARK.accent && 'accent', m & MARK.strongAccent && 'strongAccent'].filter(Boolean) as string[]
        if (b.fe) marks.push('fermata')
        if (marks.length) ev.marks = marks
      }
      if (graces.length) { ev.graces = graces; graces = [] }
      evs.push(ev)
      at += l
    }
    if (at > len + 0.01) return 'more in the bar than its time holds'
    made.push(evs)
  }
  return { events: made[0], second: made[1], third: made[2], clef }
}
