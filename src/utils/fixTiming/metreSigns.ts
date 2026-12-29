// ── Is it in 3? What comes back every third beat, against every second or fourth. ──
import type { FNote } from './finder'
import { beatSigns, phaseSigns } from './beatSigns'
import { BAR1_W as BAR1 } from './weights'
export const METRE_SIGNS = ['bass', 'low', 'harm', 'count', 'long', 'hold', 'rhythm', 'notes', 'drums', 'clear', 'clearVs2', 'six', 'bassRun'] as const
export function metreSigns(notes: FNote[], beats: number[]): number[] {
  const rows = beatSigns(notes, beats), B = beats.length
  const s = [...notes].sort((a, b) => a.t - b.t), rhy: number[][] = [], pcs: number[][] = [], low: number[] = []
  let i0 = 0
  for (let i = 0; i < B; i++) {
    const b = beats[i], nb = beats[i + 1] ?? 2 * b - beats[i - 1], r = new Array(12).fill(0), c = new Array(12).fill(0); let lo = 0
    while (i0 < s.length && s[i0].t < b - 0.05) i0++
    for (let j = i0; j < s.length && s[j].t < nb - 0.05; j++) {
      const n = s[j]; r[Math.max(0, Math.min(11, Math.round((n.t - b) / (nb - b) * 12)))] += n.drum || n.bass || n.p < 55 ? 1 : 0.5
      if (!n.drum) { c[n.p % 12]++; if (n.t < b + 0.06) lo = Math.max(lo, (72 - n.p) / 48) }
    }
    rhy.push(r); pcs.push(c); low.push(Math.max(0, lo))
  }
  const ac = (x: number[], d: number) => { const m = x.reduce((a, v) => a + v, 0) / B, v = x.reduce((a, y) => a + (y - m) ** 2, 0) / B; if (v < 1e-6) return 0; let t = 0; for (let i = 0; i + d < B; i++) t += (x[i] - m) * (x[i + d] - m); return t / Math.max(1, B - d) / v }
  const like = (x: number[][], d: number) => { let t = 0, n = 0; for (let i = 0; i + d < B; i++) { let p = 0, a = 0, b = 0; for (let k = 0; k < 12; k++) { p += x[i][k] * x[i + d][k]; a += x[i][k] ** 2; b += x[i + d][k] ** 2 } if (a && b) { t += p / Math.sqrt(a * b); n++ } } return n ? t / n : 0 }
  // back after 3 (and 6) beats, against 2 and 4
  const three = (f: (d: number) => number) => (f(3) + f(6)) / 2 - (f(2) + f(4)) / 2
  const col = (k: number) => rows.map(r => r[k])
  const best = (M: number) => Math.max(...phaseSigns(rows, beats, notes, M).map(x => x.slice(0, 11).reduce((a, v, k) => a + v * BAR1[k], 0)))
  const z2 = best(2), z3 = best(3), z4 = best(4)
  return [three(d => ac(col(4), d)), three(d => ac(low, d)), three(d => ac(col(5), d)), three(d => ac(col(7), d)), three(d => ac(col(8), d)), three(d => ac(col(10), d)),
    three(d => like(rhy, d)), three(d => like(pcs, d)), three(d => ac(rows.map(r => r[0] - r[1]), d)), (z3 - z4) / 5, (z3 - z2) / 5, like(rhy, 6) - like(rhy, 8), three(d => ac(col(3), d))]
}
