// ── Is the beat counted at the right speed? For a count of beats: how it sounds
// if this were the beat a musician taps. Compared between half, same and double speed. ──
import type { FNote } from './finder'
import { beatSigns, phaseSigns } from './beatSigns'
import { BAR1_W as BAR1 } from './weights'
export const SPEED_SIGNS = ['bpm', 'bpm2', 'backbeat', 'snareEvery', 'kickSnare', 'hats', 'dense', 'chordsPerBar', 'bassPerBeat', 'bar1', 'backed', 'halfBacked', 'melody'] as const
export function speedSigns(notes: FNote[], beats: number[]): number[] {
  const B = beats.length, rows = beatSigns(notes, beats), per = (beats[B - 1] - beats[0]) / (B - 1), lb = Math.log2(60 / per / 105)
  const col = (k: number) => rows.map(r => r[k]), mean = (x: number[]) => x.reduce((a, v) => a + v, 0) / (x.length || 1)
  const sn = col(1), ki = col(0), drums = mean(sn) > 0.03
  // the snare sounds on every second beat: agreement at distance 2 against distance 1 and 4
  const ac = (x: number[], d: number) => { const m = mean(x), v = mean(x.map(a => (a - m) ** 2)); if (v < 1e-6) return 0; let s = 0; for (let i = 0; i + d < x.length; i++) s += (x[i] - m) * (x[i + d] - m); return s / (x.length - d) / v }
  const has = (t: number, w: number, f: (n: FNote) => boolean) => { let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m].t < t - w) lo = m + 1; else hi = m } for (; lo < s.length && s[lo].t <= t + w; lo++) if (f(s[lo])) return true; return false }
  const s = [...notes].sort((a, b) => a.t - b.t), any = () => true
  const mids = beats.slice(1).map((b, i) => (b + beats[i]) / 2)
  let last = -1; const mel: number[] = []; for (const n of s) if (!n.drum && n.p >= 60) { if (n.t - last > 0.04) { if (last >= 0) mel.push((n.t - last) / per); last = n.t } }
  mel.sort((a, b) => a - b)
  const ons = new Set(s.map(n => Math.round(n.t / 0.04))).size
  const z = phaseSigns(rows, beats, notes, 4).map(x => x.slice(0, 11).reduce((a, v, k) => a + v * BAR1[k], 0)).sort((a, b) => b - a)
  return [
    lb, lb * lb, drums ? ac(sn, 2) - ac(sn, 1) : 0, drums ? mean(sn) : 0.5, drums ? mean(ki.map((k, i) => (k && !sn[i] ? 1 : 0))) : 0.5,
    mean(mids.map(t => (has(t, 0.04, n => n.drum && [42, 44, 46, 51, 59].includes(n.p)) ? 1 : 0))),
    Math.min(2, ons / B / 4), mean(col(5)), mean(col(4)), Math.min(3, z[0] - z[1]) / 3,
    mean(beats.map(t => (has(t, 0.045, any) ? 1 : 0))), mean(mids.map(t => (has(t, 0.045, any) ? 1 : 0))), mel.length ? Math.min(3, mel[mel.length >> 1]) : 1,
  ]
}
/** the same beats at half (two ways to start), the same and double speed */
export function atSpeeds(notes: FNote[], beats: number[]): { speed: number; beats: number[] }[] {
  const dbl: number[] = []; beats.forEach((b, i) => { dbl.push(b); if (i + 1 < beats.length) dbl.push((b + beats[i + 1]) / 2) })
  const w = (p: number) => { const h = beats.filter((_, i) => i % 2 === p); const r = beatSigns(notes, h); return { h, v: r.reduce((a, x) => a + x[0] + x[1] + x[3] + x[4] + x[5], 0) / r.length } }
  const a = w(0), b = w(1)
  return [{ speed: 0.5, beats: a.v >= b.v ? a.h : b.h }, { speed: 1, beats }, { speed: 2, beats: dbl }]
}
