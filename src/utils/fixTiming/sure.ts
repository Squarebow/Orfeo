// ── How sure is the finder, per 8-beat stretch? The finder listens four more times,
// each time a little differently (and once with 40 % of the notes missing). Where they
// all put the beats in the same places the result is nearly always right; where they
// disagree it needs checking. ──
import { findTiming, type FNote, type FinderResult, type FinderOpts } from './finder'
import { SURE_W as W } from './weights'

const TOL = 0.07
export const match = (e: number[], r: number[]) => {
  if (!e.length || !r.length) return 0
  let a = 0, b = 0, h = 0
  while (a < e.length && b < r.length) { const d = e[a] - r[b]; if (Math.abs(d) <= TOL) { h++; a++; b++ } else if (d < 0) a++; else b++ }
  return 2 * h / (e.length + r.length)
}
// the same beat counted twice or three times as fast or slow is not a disagreement
const speeds = (r: number[], wide = false) => {
  const dbl: number[] = [], tri: number[] = []
  r.forEach((x, i) => { dbl.push(x); tri.push(x); if (i + 1 < r.length) { const d = r[i + 1] - x; dbl.push(x + d / 2); tri.push(x + d / 3, x + 2 * d / 3) } })
  const out = [r, dbl, tri, ...[0, 1].map(p => r.filter((_, i) => i % 2 === p)), ...[0, 1, 2].map(p => r.filter((_, i) => i % 3 === p))]
  // …nor, for a choice the player picked, two against three
  if (wide) for (const p of [0, 1, 2]) out.push(dbl.filter((_, i) => i % 3 === p))
  if (wide) for (const p of [0, 1]) out.push(tri.filter((_, i) => i % 2 === p))
  return out
}
const cut = (x: number[], a: number, b: number) => x.filter(t => t >= a && t <= b)
const GRID = [0, 0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1]
const LOCAL = ['hit', 'mid', 'bas', 'loose', 'drift', 'a0', 'a1', 'a2', 'a3', 's'] as const
const SONG = ['a0', 'a1', 'a2', 'a3', 's', 'loose', 'hit'] as const
type Signs = Record<string, number>

/** Listens four more times: the beats each one heard. Slow, so once per song. */
export function listenAgain(notes: FNote[]): (number[] | null)[] {
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
  const Q: FinderOpts = { fps: 50, jitter: 2 }
  return [
    findTiming(notes, { ...Q, offbeat: 0.5 }), findTiming(notes, { ...Q, addW: 0.8, bias: 0.3 }),
    findTiming(notes, { ...Q, changeCost: 0.5, driftCost: 1 }), findTiming(notes.filter(() => rnd() > 0.4), Q),
  ].map(r => r && r.beats)
}

/** What each stretch looks like; null where it's too short to judge */
function stretchSigns(notes: FNote[], res: FinderResult, heard: (number[] | null)[], wide: boolean): (Signs | null)[] {
  const alts = heard.map(b => b && speeds(b, wide))
  const on: { t: number; n: number; bass: boolean }[] = []
  for (const n of [...notes].sort((a, b) => a.t - b.t)) {
    const l = on[on.length - 1], bass = n.bass || n.p < 48
    if (l && n.t - l.t < 0.035) { l.n++; l.bass ||= bass } else on.push({ t: n.t, n: 1, bass })
  }
  const med = 60 / res.bpm
  const out = res.stretches.map((s): Signs | null => {
    const B = cut(res.beats, s.from - 1e-6, s.to + 1e-6)
    if (B.length < 5) return null
    const O = on.filter(o => o.t >= s.from - 0.1 && o.t <= s.to + 0.1), by = (t: number) => O.some(o => Math.abs(o.t - t) <= 0.045)
    const mids = B.slice(1).filter((b, k) => by((b + B[k]) / 2)).length
    let off = 0, w = 0, nb = 0, bas = 0
    for (const o of O) {
      let k = 0; while (k + 2 < B.length && B[k + 1] <= o.t + 0.04) k++
      const p = B[k + 1] - B[k], x = (o.t - B[k]) / p, ww = Math.sqrt(o.n)
      off += ww * Math.min(1, Math.min(...GRID.map(g => Math.abs(x - g))) * p / 0.05); w += ww
      if (o.bass) { nb++; if (Math.min(...B.map(b => Math.abs(b - o.t))) <= 0.05) bas++ }
    }
    const f: Signs = {
      hit: B.filter(by).length / B.length, mid: mids / (B.length - 1), bas: nb ? bas / nb : 0.5, loose: w ? off / w : 1,
      drift: Math.min(1, Math.abs(Math.log2((B[B.length - 1] - B[0]) / (B.length - 1) / med))), s: 0,
    }
    alts.forEach((A, i) => {
      f['a' + i] = A ? Math.max(...A.map(v => match(B, cut(v, s.from - TOL, s.to + TOL)))) : 0
      f.s += (A ? match(B, cut(A[0], s.from - TOL, s.to + TOL)) : 0) / 4
    })
    return f
  })
  const have = out.filter((f): f is Signs => !!f)
  for (const k of SONG) { const m = have.reduce((a, f) => a + f[k], 0) / (have.length || 1); for (const f of have) f['S' + k] = m }
  return out
}
const SIGNS: string[] = [...LOCAL, ...SONG.map(k => 'S' + k)]

/** The same result with honest `sure` marks: the chance (0–1) that a stretch's beats are right */
export function withSureMarks(notes: FNote[], res: FinderResult, heard = listenAgain(notes), wide = false): FinderResult {
  const signs = stretchSigns(notes, res, heard, wide)
  let last = 0
  const stretches = res.stretches.map((s, i) => {
    const f = signs[i]
    if (f) { let z = W.b; SIGNS.forEach((k, j) => { z += W.w[j] * (f[k] - W.mu[j]) / W.sg[j] }); last = 1 / (1 + Math.exp(-z)) }
    return { ...s, sure: res.free && s.from < res.free.to - 1e-6 ? 0 : last }   // a short last stretch goes with the one before; a free opening is a guess
  })
  const all = stretches.reduce((a, s) => a + s.to - s.from, 0) || 1
  return { ...res, stretches, sure: stretches.reduce((a, s) => a + s.sure * (s.to - s.from), 0) / all }
}
