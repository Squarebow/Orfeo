// ── Fix timing: finds the beats, the bars and beat 1 from the notes alone ─────
// Pure: sees only the notes (seconds, pitch, velocity, drum/bass), never the file's
// own tempo, time signature or bar lines. Three steps, so the other choices
// (choices.ts) can share them: listen → track → layOut. How sure it is comes from
// sure.ts. Every number here was measured on hundreds of songs: don't tune by ear.

import { beatSigns, phaseSigns, barLines } from './beatSigns'
import { BAR1_W as BAR1 } from './weights'
import { speedSigns, atSpeeds } from './speedSigns'
import { SPEED_W as SPEED } from './weights'

export interface FNote { t: number; d: number; p: number; v: number; drum: boolean; bass: boolean }
export interface FinderOpts {
  fps?: number            // envelope frames per second
  centreBpm?: number      // tempo prior centre
  priorOct?: number       // tempo prior width (octaves)
  range?: number          // period may sway to P0/range … P0*range
  stepPct?: number        // tempo state step
  jitter?: number         // frames a beat may sit off its period
  jitterCost?: number
  changeCost?: number     // per tempo-state step between beats
  bias?: number           // cost of a beat on silence (× mean envelope)
  driftCost?: number      // per beat, (log2(p/P0))² × this
  prefer4?: number        // 3 must beat 4 by this factor
  prefer4over2?: number   // 2 must beat 4 by this factor
  addW?: number           // how much the extra notes of a chord add
  capW?: number
  offbeat?: number        // a beat whose half-way point is as busy as itself scores less
  cands?: number          // tempo candidates tracked
  speedBy?: number        // how many times likelier half or double speed must be (Infinity = never)
  moveCost?: number       // how clear it must be that beat 1 moves (Infinity = never)
  freeAt?: number         // how clear a free opening must be (Infinity = never look)
  priorPick?: number      // weight of the tempo prior when picking between candidates
  threeComb?: number      // a beat may also come back in threes (0 = only twos and fours)
}
export interface Stretch { from: number; to: number; sure: number }
export interface FinderResult {
  beats: number[]
  beatsPerBar: number
  phase: number             // index of the first downbeat in beats
  downbeats: number[]
  bpm: number               // median
  sure: number              // 0..1, the whole song
  metreSure: number         // 0..1
  speeds: number[]          // how likely: half, this, double speed
  bar1: number[]            // for each place beat 1 could be, how likely (sums to 1); the second best is the first thing to try
  meterScores: Record<number, number>
  stretches: Stretch[]
  free?: { from: number; to: number; bars: number }   // a free opening: its bars are a guess ("check this"), the steady part starts at `to`
}

const DEF: Required<FinderOpts> = {
  fps: 100, centreBpm: 100, priorOct: 1.0, range: 1.45, stepPct: 2.5, jitter: 4, jitterCost: 0.04,
  changeCost: 0.15, bias: 0.6, driftCost: 0.3, prefer4: 1.08, prefer4over2: 1.25, addW: 0.25, capW: 0.8, offbeat: 0, cands: 3, priorPick: 1, freeAt: 0.8, moveCost: 50, speedBy: 2, threeComb: 0,
}

interface Onset { t: number; w: number; low: number | null; notes: FNote[] }

function noteW(n: FNote): number {
  let w: number
  if (n.drum) w = n.p === 35 || n.p === 36 ? 1 : n.p === 38 || n.p === 40 ? 0.8 : n.p === 42 || n.p === 44 || n.p === 46 ? 0.35 : 0.4
  else w = n.bass || n.p < 48 ? 0.9 : 0.45
  return w * (0.4 + 0.6 * Math.max(0, Math.min(1, n.v)))
}

export function onsetsOf(notes: FNote[], merge = 0.035, addW = 0.4, capW = 2): Onset[] {
  const s = [...notes].sort((a, b) => a.t - b.t)
  const out: Onset[] = []
  for (const n of s) {
    const last = out[out.length - 1]
    if (last && n.t - last.t < merge) { last.notes.push(n); continue }
    out.push({ t: n.t, w: 0, low: null, notes: [n] })
  }
  for (const o of out) {
    let max = 0, sum = 0, low: number | null = null
    for (const n of o.notes) { const w = noteW(n); sum += w; if (w > max) max = w; if (!n.drum && (low === null || n.p < low)) low = n.p }
    o.w = Math.min(max + addW * (sum - max), max + capW)
    o.low = low
  }
  return out
}

// ── Free opening: the tracker has to lay beats from the first note on, so a slow, free
// intro gets the later tempo forced onto it. Its beats then fall on silence and its chords
// between beats, usually with a held note before the steady part. Looks at the first few
// bar lines for the one that divides the two; returns its beat index, or -1. ──────────
const SUBDIV = [0, 0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1]
const FREE_BARS = 6, NEAR = 0.045, EDGE = 0.04
function steadyStart(ons: Onset[], beats: number[], phase: number, M: number, need: number): number {
  const near = (t: number) => {
    let lo = 0, hi = ons.length
    while (lo < hi) { const m = (lo + hi) >> 1; if (ons[m].t < t) lo = m + 1; else hi = m }
    return Math.min(lo < ons.length ? ons[lo].t - t : Infinity, lo ? t - ons[lo - 1].t : Infinity) <= NEAR
  }
  // backed: share of beats with a note on them · loose: how far notes sit from any even division of the beat
  const look = (a: number, b: number) => {
    let hit = 0, off = 0, w = 0
    for (let i = a; i < b; i++) {
      const p = beats[i + 1] - beats[i]
      if (near(beats[i])) hit++
      for (const on of ons) {
        if (on.t < beats[i] - EDGE) continue
        if (on.t >= beats[i + 1] - EDGE) break
        const x = (on.t - beats[i]) / p, ww = Math.sqrt(on.notes.length)
        off += ww * Math.min(1, Math.min(...SUBDIV.map(g => Math.abs(x - g))) * p / 0.05); w += ww
      }
    }
    return { backed: hit / Math.max(1, b - a), loose: w ? off / w : 0 }
  }
  let best = -1, bestScore = need
  for (let k = 0; k <= FREE_BARS; k++) {
    const j = phase + k * M
    if (j < 2 || j + 4 * M >= beats.length || !near(beats[j])) continue
    const pre = ons.filter(x => x.t < beats[j] - 0.05)
    if (pre.length < 4) continue
    const a = look(0, j), z = look(j, j + 4 * M)
    if (z.backed - a.backed < 0.15 || a.loose - z.loose < 0.05) continue
    const held = (beats[j] - pre[pre.length - 1].t) / (beats[j + 1] - beats[j])
    const score = z.backed - a.backed + a.loose - z.loose + 0.2 * Math.min(2, held)
    if (score > bestScore) { bestScore = score; best = j }
  }
  return best
}

// Bars for the free opening: as many whole bars as fit at the steady tempo (a free opening
// is slower, so never rounded up), at least one, beats spread evenly and pulled to a close note.
function freeBeats(ons: Onset[], T: number, period: number, M: number): { beats: number[]; bars: number } {
  // a single short note just before the first chord or bass is a pickup
  const from = ons.length > 1 && ons[0].notes.length === 1 && ons[1].notes.length > 1 && ons[1].t - ons[0].t < period ? ons[1].t : ons[0].t
  const bars = Math.max(1, Math.floor((T - from) / (period * M) + 0.05)), n = bars * M, step = (T - from) / n
  const beats: number[] = []
  for (let i = 0; i < n; i++) {
    const t = from + i * step
    let pull = t, d = 0.2 * step
    for (const on of ons) if (Math.abs(on.t - t) < d) { d = Math.abs(on.t - t); pull = on.t }
    beats.push(pull)
  }
  return { beats, bars }
}

/** The notes as a curve of how strongly each moment sounds, the likely tempos, and a tracker that follows one */
export function listen(notes: FNote[], opts: FinderOpts = {}) {
  const o = { ...DEF, ...opts }
  const ons = onsetsOf(notes, 0.035, o.addW, o.capW)
  if (ons.length < 16) return null
  const fps = o.fps
  const first = ons[0].t, last = ons[ons.length - 1].t
  const N = Math.ceil((last + 2) * fps)
  // envelope: impulses, lightly smoothed
  const imp = new Float32Array(N)
  for (const on of ons) { const f = Math.round(on.t * fps); if (f >= 0 && f < N) imp[f] += on.w }
  const env = new Float32Array(N)
  const K = [0.25, 0.6, 1, 0.6, 0.25]
  for (let f = 0; f < N; f++) { if (!imp[f]) continue; for (let k = -2; k <= 2; k++) { const g = f + k; if (g >= 0 && g < N) env[g] += imp[f] * K[k + 2] } }
  let mean = 0; for (let f = 0; f < N; f++) mean += env[f]; mean /= N

  // ── tempo candidates: autocorrelation peaks (helped by 2x and 4x lags = bars)
  const lagMin = Math.round(0.25 * fps), lagMax = Math.round(1.6 * fps)
  const far = (o.threeComb ? 6 : 4) * lagMax + 1
  const R = new Float64Array(far + 1)
  for (let L = Math.round(lagMin / 2); L <= far; L++) { let s = 0; for (let f = 0; f + L < N; f++) s += env[f] * env[f + L]; R[L] = s }
  const pc = 60 / o.centreBpm
  const prior = (P: number) => { const x = Math.log2(P / pc) / o.priorOct; return Math.exp(-0.5 * x * x) }
  const comb = new Float64Array(lagMax + 1)
  for (let L = lagMin; L <= lagMax; L++) comb[L] = R[L] + Math.max(0.5 * R[2 * L] + 0.25 * R[4 * L], o.threeComb ? o.threeComb * (0.5 * R[3 * L] + 0.25 * R[6 * L]) : 0)
  const peaks: number[] = []
  for (let L = lagMin + 1; L < lagMax; L++) if (comb[L] >= comb[L - 1] && comb[L] >= comb[L + 1]) peaks.push(L)
  peaks.sort((x, y) => comb[y] * prior(y / fps) - comb[x] * prior(x / fps))
  const cands: number[] = []
  for (const L of peaks) { if (cands.every(c => Math.abs(Math.log(L / c)) > 0.1)) cands.push(L); if (cands.length >= o.cands) break }
  if (!cands.length) cands.push(Math.round(pc * fps))

  // ── beats: dynamic programming over (frame, tempo state), once per candidate
  const loc = new Float32Array(N)
  for (let f = 0; f < N; f++) loc[f] = env[f] - o.bias * mean
  const track = (P0: number): number[] => {
    const states: number[] = []
    for (let p = P0 / o.range; p <= P0 * o.range + 1e-9; p *= 1 + o.stepPct / 100) states.push(Math.round(p * fps))
    const S = states.length
    const D = new Float32Array(N * S).fill(-Infinity)
    const back = new Int32Array(N * S).fill(-1)
    const driftPen = states.map(p => o.driftCost * Math.log2(p / (P0 * fps)) ** 2)
    const startMax = Math.round((first + 2 * P0 * o.range) * fps)
    for (let f = 0; f < N; f++) {
      for (let k = 0; k < S; k++) {
        let best = f <= startMax ? 0 : -Infinity, arg = -1
        const p = states[k]
        for (let kk = Math.max(0, k - 1); kk <= Math.min(S - 1, k + 1); kk++) {
          const cc = o.changeCost * Math.abs(kk - k)
          for (let j = -o.jitter; j <= o.jitter; j++) {
            const g = f - p + j
            if (g < 0) continue
            const v = D[g * S + kk] - cc - o.jitterCost * j * j
            if (v > best) { best = v; arg = g * S + kk }
          }
        }
        if (best === -Infinity) continue
        const half = f - (p >> 1)
        D[f * S + k] = best + loc[f] - driftPen[k] - (half >= 0 ? o.offbeat * env[half] : 0)
        back[f * S + k] = arg
      }
    }
    let end = -1, endV = -Infinity
    const endFrom = Math.max(0, Math.round((last - P0) * fps))
    for (let f = endFrom; f < N; f++) for (let k = 0; k < S; k++) { const v = D[f * S + k]; if (v > endV) { endV = v; end = f * S + k } }
    const out: number[] = []
    for (let c = end; c >= 0; c = back[c]) out.push(Math.floor(c / S) / fps)
    return out.reverse()
  }
  const sal = (bs: number[]) => { let s = 0; for (const b of bs) { const f = Math.round(b * fps); let m = 0; for (let k = -3; k <= 3; k++) { const g = f + k; if (g >= 0 && g < N && env[g] > m) m = env[g] } s += m } return bs.length ? s / bs.length : 0 }
  return { o, ons, env, mean, N, fps, lagMin, lagMax, comb, cands, prior, track, sal }
}

export function findTiming(notes: FNote[], opts: FinderOpts = {}): FinderResult | null {
  const heard = listen(notes, opts)
  if (!heard) return null
  const { o, cands, fps, track, sal, prior } = heard
  let beats: number[] = [], bestPick = -Infinity
  for (const L of cands) {
    const bs = track(L / fps)
    if (bs.length < 8) continue
    const pick = sal(bs) * prior(L / fps) ** o.priorPick
    if (pick > bestPick) { bestPick = pick; beats = bs }
  }
  if (beats.length < 8) return null

  // ── the right speed: half, same or double, whichever sounds most like the beat a musician
  // taps. Many songs are written both ways, so it only changes when that is clearly better.
  let speeds = [0, 1, 0]
  if (o.speedBy < Infinity) {
    const L = atSpeeds(notes, beats).map(l => l.beats)
    const z = L.map((b, i) => b.length < 8 ? -99 : [...speedSigns(notes, b), i === 0 ? 1 : 0, i === 2 ? 1 : 0].reduce((a, x, k) => a + x * SPEED[k], 0))
    const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), t = e.reduce((a, b) => a + b, 0)
    speeds = e.map(v => v / t)
    const other = speeds[0] > speeds[2] ? 0 : 2
    if (speeds[other] > o.speedBy * speeds[1]) { beats = L[other]; speeds = other === 2 ? [speeds[1], speeds[2], 0] : [0, speeds[0], speeds[1]] }
  }

  return layOut(notes, beats, heard, speeds)
}

/** Bars on given beats: the metre, beat 1 along the song, a free opening, and how clear each stretch is.
 *  `metre` asks for that many beats a bar instead of the likeliest. */
export function layOut(notes: FNote[], given: number[], heard: NonNullable<ReturnType<typeof listen>>, speeds: number[] = [0, 1, 0], metre?: number): FinderResult {
  const { o, ons, env, N, fps } = heard
  let beats = given
  // ── per-beat features for metre and bar 1
  const B = beats.length
  const acc = new Float64Array(B), bassCh = new Float64Array(B), harm = new Float64Array(B)
  const chroma: Float64Array[] = []
  let oi = 0, mi = 0, prevLow: number | null = null
  const melodic = notes.filter(n => !n.drum).sort((a, b) => a.t - b.t)
  for (let i = 0; i < B; i++) {
    const b = beats[i], nb = i + 1 < B ? beats[i + 1] : b + (b - beats[i - 1])
    while (oi < ons.length && ons[oi].t < b - 0.06) { if (ons[oi].low !== null) prevLow = ons[oi].low; oi++ }
    let a = 0, low: number | null = null
    for (let j = oi; j < ons.length && ons[j].t <= b + 0.06; j++) { a = Math.max(a, ons[j].w); if (ons[j].low !== null && (low === null || ons[j].low! < low)) low = ons[j].low }
    acc[i] = a
    if (low !== null) { bassCh[i] = prevLow === null || (low % 12) !== (prevLow % 12) ? 1 : 0.2; prevLow = low }
    const c = new Float64Array(12)
    chroma.push(c)
    // notes sounding in [b, nb): overlap × velocity
    while (mi < melodic.length && melodic[mi].t < b - 8) mi++
    for (let q = mi; q < melodic.length; q++) {
      const n = melodic[q]
      if (n.t >= nb) break
      const ov = Math.min(n.t + n.d, nb) - Math.max(n.t, b)
      if (ov > 0) c[n.p % 12] += ov * (0.3 + n.v) * (n.t >= b - 0.06 ? 1.5 : 1)
    }
  }
  const cos = (x: Float64Array, y: Float64Array) => { let s = 0, a = 0, b = 0; for (let k = 0; k < 12; k++) { s += x[k] * y[k]; a += x[k] * x[k]; b += y[k] * y[k] } return a && b ? s / Math.sqrt(a * b) : 1 }
  for (let i = 1; i < B; i++) harm[i] = 1 - cos(chroma[i - 1], chroma[i])
  let accMax = 0; for (let i = 0; i < B; i++) accMax = Math.max(accMax, acc[i])
  const feat = new Float64Array(B)
  for (let i = 0; i < B; i++) feat[i] = 0.3 * (accMax ? acc[i] / accMax : 0) + 0.3 * bassCh[i] + 0.4 * harm[i]
  let fMean = 0; for (let i = 0; i < B; i++) fMean += feat[i]; fMean /= B
  const meterScores: Record<number, number> = {}
  for (const M of [2, 3, 4]) {
    let bs = -Infinity
    for (let ph = 0; ph < M; ph++) {
      let s = 0, n = 0
      for (let i = ph; i < B; i += M) { s += feat[i]; n++ }
      const v = s / n - fMean
      if (v > bs) bs = v
    }
    meterScores[M] = bs
  }
  let M = 4
  if (meterScores[3] > meterScores[4] * o.prefer4 && meterScores[3] > meterScores[2]) M = 3
  else if (meterScores[2] > meterScores[4] * o.prefer4over2) M = 2
  if (metre) M = metre
  const sorted = Object.values(meterScores).sort((a, b) => b - a)
  const metreSure = sorted[0] > 0 ? Math.max(0, Math.min(1, (meterScores[M] - Math.max(...[2, 3, 4].filter(x => x !== M && !(M === 4 && x === 2)).map(x => meterScores[x]))) / meterScores[M])) : 0
  // beat 1: what a musician listens for (bar1signs.ts), weighed by what was right in measured songs
  const z = phaseSigns(beatSigns(notes, beats), beats, notes, M).map(x => x.reduce((a, v, k) => a + v * BAR1[k], 0))
  const zMax = Math.max(...z), e = z.map(v => Math.exp(v - zMax)), eSum = e.reduce((a, b) => a + b, 0)
  let bar1 = e.map(v => v / eSum)
  let phase = z.indexOf(zMax)
  let free: FinderResult['free']
  const steady = steadyStart(ons, beats, phase, M, o.freeAt)
  if (steady > 0) {
    const T = beats[steady], f = freeBeats(ons, T, (beats[steady + 2 * M] - T) / (2 * M), M)
    beats = [...f.beats, ...beats.slice(steady)]
    bar1 = bar1.map((_, k) => bar1[(phase + k) % M])   // counted from the new first beat
    phase = 0
    free = { from: f.beats[0], to: T, bars: f.bars }
  }
  const downbeats: number[] = []
  if (o.moveCost < Infinity) {
    const head = free ? free.bars * M : 0, rows = beatSigns(notes, beats).slice(head)
    for (let i = 0; i < head; i += M) downbeats.push(beats[i])
    for (const i of barLines(rows, M, BAR1, phase, o.moveCost)) downbeats.push(beats[head + i])
  } else for (let i = phase; i < beats.length; i += M) downbeats.push(beats[i])

  // ── how sure, per 8-beat stretch: are the beats clearly stronger than the
  // points half-way between them (else the click may sit on the "and"), and is
  // the tempo steady enough to trust?
  const salAt = (t: number) => { const f = Math.round(t * fps); let m = 0; for (let k = -3; k <= 3; k++) { const g = f + k; if (g >= 0 && g < N && env[g] > m) m = env[g] } return m }
  const stretches: Stretch[] = []
  const nb = beats.length
  for (let i = 0; i < nb; i += 8) {
    const j = Math.min(nb, i + 8)
    let on = 0, mid = 0
    for (let k = i; k < j; k++) { on += salAt(beats[k]); if (k + 1 < nb) mid += salAt((beats[k] + beats[k + 1]) / 2) }
    const contrast = on > 0 ? Math.max(0, (on - mid) / on) : 0
    const iv: number[] = []; for (let k = i + 1; k < j; k++) iv.push(beats[k] - beats[k - 1])
    const m = iv.reduce((x, y) => x + y, 0) / Math.max(1, iv.length)
    const sd = Math.sqrt(iv.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, iv.length)) / (m || 1)
    stretches.push({ from: beats[i], to: beats[j - 1], sure: Math.min(1, contrast * 1.5) * Math.max(0, 1 - 2.5 * sd) * (free && beats[i] < free.to - 1e-6 ? 0 : 1) })
  }
  const sure = stretches.reduce((a, s) => a + s.sure, 0) / stretches.length
  const ivs = beats.slice(1).map((b, i) => b - beats[i]).sort((a, b) => a - b)
  return { beats, beatsPerBar: M, phase, downbeats, bpm: 60 / ivs[ivs.length >> 1], sure, metreSure, speeds, bar1, meterScores, stretches, ...(free ? { free } : {}) }
}
