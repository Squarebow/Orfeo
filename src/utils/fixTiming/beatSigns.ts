// ── What each beat sounds like, for finding beat 1. One row per beat. ──
import type { FNote } from './finder'
export const BEAT_SIGNS = ['kick', 'snare', 'crash', 'bass', 'bassNew', 'harm', 'acc', 'count', 'long', 'chord', 'hold'] as const
const KICK = new Set([35, 36]), SNARE = new Set([37, 38, 39, 40]), CRASH = new Set([49, 52, 55, 57])
export function beatSigns(notes: FNote[], beats: number[]): number[][] {
  const s = [...notes].sort((a, b) => a.t - b.t), B = beats.length, out: number[][] = [], chroma: number[][] = []
  let i0 = 0, prevLow = -1
  for (let i = 0; i < B; i++) {
    const b = beats[i], nb = beats[i + 1] ?? 2 * b - beats[i - 1], P = nb - b
    while (i0 < s.length && s[i0].t < b - 0.06) i0++
    const r = { kick: 0, snare: 0, crash: 0, bass: 0, bassNew: 0, acc: 0, count: 0, long: 0, chord: 0, hold: 0 }
    const pcs = new Set<number>(); let low = 999
    for (let j = i0; j < s.length && s[j].t <= b + 0.06; j++) {
      const n = s[j]
      if (n.drum) { if (KICK.has(n.p)) r.kick = 1; else if (SNARE.has(n.p)) r.snare = 1; else if (CRASH.has(n.p)) r.crash = 1; continue }
      r.count++; r.acc = Math.max(r.acc, n.v); r.long += Math.min(4, n.d / P); pcs.add(n.p % 12); r.hold = Math.max(r.hold, Math.min(4, n.d / P) / 4)
      if (n.p < low) low = n.p
      if (n.bass || n.p < 48) r.bass = 1
    }
    if (low < 999) { r.bassNew = prevLow >= 0 && low % 12 === prevLow ? 0 : 1; prevLow = low % 12 }
    r.long = Math.min(1, r.long / 12); r.count = Math.min(1, r.count / 8); r.chord = pcs.size >= 3 ? 1 : 0
    const c = new Array(12).fill(0)
    for (let j = i0; j < s.length && s[j].t < nb - 0.06; j++) if (!s[j].drum) c[s[j].p % 12] += (0.3 + s[j].v) * Math.min(P, s[j].d)
    chroma.push(c)
    let harm = 0
    if (i > 1) { // the two beats before against this one and the next would need the future: one beat back, two beats' worth
      const q = chroma[i - 1].map((x, k) => x + chroma[i - 2][k]); let d = 0, a = 0, e = 0
      for (let k = 0; k < 12; k++) { d += q[k] * c[k]; a += q[k] * q[k]; e += c[k] * c[k] }
      harm = a && e ? 1 - d / Math.sqrt(a * e) : 0
    }
    out.push([r.kick, r.snare, r.crash, r.bass, r.bassNew, harm, r.acc, r.count, r.long, r.chord, r.hold])
  }
  return out
}
/** For each place beat 1 could be (0…M−1): how those beats differ from the rest, plus where the song starts and ends */
export function phaseSigns(rows: number[][], beats: number[], notes: FNote[], M: number): number[][] {
  const K = BEAT_SIGNS.length, all = new Array(K).fill(0); for (const r of rows) for (let k = 0; k < K; k++) all[k] += r[k] / rows.length
  const st = notes.reduce((a, n) => Math.min(a, n.t), Infinity), en = notes.reduce((a, n) => Math.max(a, n.t), 0)
  const near = (t: number) => { let b = 0; for (let i = 1; i < beats.length; i++) if (Math.abs(beats[i] - t) < Math.abs(beats[b] - t)) b = i; return Math.abs(beats[b] - t) < 0.12 ? b : -1 }
  const f = near(st), l = near(en), full = rows.findIndex(r => r[3] && r[7] >= 0.25)
  return Array.from({ length: M }, (_, ph) => {
    const m = new Array(K).fill(0); let n = 0
    for (let i = ph; i < rows.length; i += M) { n++; for (let k = 0; k < K; k++) m[k] += rows[i][k] }
    return [...m.map((x, k) => (x / Math.max(1, n) - all[k]) / (0.08 + Math.sqrt(all[k] * (1 - Math.min(1, all[k]))))), f >= 0 && f % M === ph ? 1 : 0, l >= 0 && l % M === ph ? 1 : 0, full >= 0 && full % M === ph ? 1 : 0]
  })
}

/** Beat 1 along the song: it may move (a shorter or longer bar slipped in) where the beats after it
 *  clearly say so. `cost` = how much clearer they must be, summed over the bars that follow.
 *  Returns the index of every beat 1. */
export function barLines(rows: number[][], M: number, w: number[], start: number, cost: number): number[] {
  const K = BEAT_SIGNS.length, B = rows.length, all = new Array(K).fill(0)
  for (const r of rows) for (let k = 0; k < K; k++) all[k] += r[k] / B
  const d = rows.map(r => r.reduce((a, x, k) => a + w[k] * (x - all[k]) / (0.08 + Math.sqrt(all[k] * (1 - Math.min(1, all[k])))), 0))
  // state = the beat's place in the bar; a new place costs `cost`
  let S = Array.from({ length: M }, (_, p) => p === ((-start % M) + M) % M ? 0 : -cost)
  const back: number[][] = []
  for (let i = 0; i < B; i++) {
    const at = S.map((v, p) => v + (p === 0 ? d[i] : 0)), top = at.indexOf(Math.max(...at)), from: number[] = [], next: number[] = []
    for (let p = 0; p < M; p++) { const go = (p + M - 1) % M, stay = at[go], jump = at[top] - cost; from.push(stay >= jump ? go : top); next.push(Math.max(stay, jump)) }
    back.push(from); S = next
  }
  // `S` now belongs to beat B; walk back
  let p = S.indexOf(Math.max(...S)); const out: number[] = []
  for (let i = B - 1; i >= 0; i--) { p = back[i][p]; if (p === 0) out.push(i) }
  return out.reverse()
}
