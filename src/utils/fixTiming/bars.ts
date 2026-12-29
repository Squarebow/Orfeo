// ── The found bars as the panel works on them: every beat, which of them are a 1,
// and the places to check. Pure. Turned into a TempoSegment (tempoCorrection.ts)
// for hearing and keeping: only the beat layer changes, never the notes. ──────
import { fileGridOf, sigAt, type GridMap, type TempoSegment, type SongTempoCorrection, type TimeSigEvent } from '../tempoCorrection'
import type { ParsedMidi, TempoEvent } from '../../types'
import { onsetsOf, type FNote, type FinderResult } from './finder'

export interface Place { from: number; to: number; done?: boolean }
export interface FoundBars {
  beats: number[]
  ones: number[]       // index in `beats` of every 1
  perBar: number
  den?: number         // the lower number of the time signature, when it isn't 4
  places: Place[]      // where Orfeo isn't sure, in song seconds
}

export const SURE = 0.9        // measured: a stretch this sure is right 19 times in 20
const PULL = 0.045             // a found beat this close to a note belongs on it
const TAP_PULL = 0.09          // a tap is looser than that
const STRAIGHTEN = 0.06        // a beat with no note may move this far to sit evenly between its neighbours
const DOUBLE_TAP = 0.12
export const MIN_PLACE_TAPS = 4

type Hit = { t: number; w: number }
export const hitsOf = (notes: FNote[]): Hit[] => onsetsOf(notes).map(o => ({ t: o.t, w: o.w }))

export function notesFor(midi: ParsedMidi): FNote[] {
  const out: FNote[] = []
  for (const tr of midi.tracks) {
    const bass = /bass/i.test(tr.group ?? '')
    for (const n of tr.notes) out.push({ t: n.time, d: n.duration, p: n.midi, v: n.velocity ?? 0.8, drum: !!tr.isDrum, bass })
  }
  return out
}

function nearestHit(hits: Hit[], t: number, reach: number): number | null {
  let lo = 0, hi = hits.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m].t < t - reach) lo = m + 1; else hi = m }
  let best: number | null = null, top = 0
  for (; lo < hits.length && hits[lo].t <= t + reach; lo++) {
    const v = hits[lo].w * (1.2 - Math.abs(hits[lo].t - t) / reach)
    if (v > top) { top = v; best = hits[lo].t }
  }
  return best
}

/** The finder counts in hundredths of a second: put each beat on the note it belongs to */
export function settle(beats: number[], hits: Hit[], reach = PULL): number[] {
  const on = beats.map(b => nearestHit(hits, b, reach))
  const out = beats.map((b, i) => on[i] ?? b)
  let a = -1
  for (let i = 0; i < beats.length; i++) {
    if (on[i] === null) continue
    if (a >= 0 && i - a > 1 && i - a <= 8) for (let k = a + 1; k < i; k++) {
      const even = out[a] + (out[i] - out[a]) * (k - a) / (i - a)
      if (Math.abs(even - beats[k]) <= STRAIGHTEN) out[k] = even
    }
    a = i
  }
  for (let i = 1; i < out.length; i++) if (out[i] - out[i - 1] < 0.1) out[i] = beats[i] > out[i - 1] + 0.05 ? beats[i] : out[i - 1] + 0.05
  return out
}

export function barsOf(res: FinderResult, hits: Hit[], marked: boolean): FoundBars {
  const at = new Map(res.beats.map((b, i) => [b, i]))
  const beats = settle(res.beats, hits)
  const places: Place[] = []
  if (marked) {
    const st = res.stretches, sure = st.map(s => s.sure >= SURE)
    // one sure stretch between two unsure ones isn't worth a stop of its own
    const ask = sure.map((ok, i) => !ok || (i > 0 && i + 1 < sure.length && !sure[i - 1] && !sure[i + 1]))
    st.forEach((_, i) => {
      if (!ask[i]) return
      const from = beats[at.get(st[i].from)!], to = i + 1 < st.length ? beats[at.get(st[i + 1].from)!] : beats[beats.length - 1]
      const last = places[places.length - 1]
      if (last && Math.abs(last.to - from) < 1e-6) last.to = to
      else if (to > from) places.push({ from, to })
    })
  }
  return { beats, ones: res.downbeats.map(d => at.get(d)!), perBar: res.beatsPerBar, places }
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1]
const gapsOf = (b: number[]) => b.slice(1).map((t, i) => t - b[i])
export const bpmOf = (f: FoundBars) => 60 / median(gapsOf(f.beats))

/** Every 1 one beat earlier or later */
export function moveOne(f: FoundBars, dir: 1 | -1): FoundBars {
  const ones = f.ones.map(i => i + dir).filter(i => i >= 0 && i < f.beats.length)
  while (ones.length && ones[0] - f.perBar >= 0) ones.unshift(ones[0] - f.perBar)
  while (ones.length && ones[ones.length - 1] + f.perBar < f.beats.length) ones.push(ones[ones.length - 1] + f.perBar)
  return { ...f, ones }
}

export function setDone(f: FoundBars, place: number): FoundBars {
  return { ...f, places: f.places.map((p, i) => (i === place ? { ...p, done: true } : p)) }
}

/** Nothing sure before this place, so its bars count from the first tap */
export const startsOnOne = (f: FoundBars, place: number) => !f.ones.some(i => f.beats[i] < f.places[place].from - 1e-6)

/** The player's taps in one place: they are the beats there, one by one, as nobody
 *  keeps a steady tempo in such a place. The sure bars on both sides stay. Null when
 *  there are too few taps. `perBar`: each tap is a 1. */
export function tapPlace(f: FoundBars, place: number, rawTaps: number[], hits: Hit[], perBar = false): FoundBars | null {
  const p = f.places[place]
  if (!p) return null
  const edge = 0.5 * median(gapsOf(f.beats))
  let taps = [...rawTaps].sort((a, b) => a - b).filter((t, i, all) => i === 0 || t - all[i - 1] >= DOUBLE_TAP)
  taps = taps.filter(t => t >= p.from - edge && t <= p.to + edge)
  if (taps.length < (perBar ? 2 : MIN_PLACE_TAPS)) return null
  const reach = Math.min(TAP_PULL, 0.2 * median(gapsOf(taps)))
  taps = taps.map(t => nearestHit(hits, t, reach) ?? t).filter((t, i, all) => i === 0 || t - all[i - 1] >= DOUBLE_TAP)
  const M = f.perBar
  if (perBar) taps = taps.flatMap((t, i) => (i + 1 < taps.length ? Array.from({ length: M }, (_, k) => t + (taps[i + 1] - t) * k / M) : [t]))
  const gap = median(gapsOf(taps)), first = taps[0], last = taps[taps.length - 1]
  const near = Math.min(edge, 0.5 * gap)
  const before = f.beats.filter(t => t < first - near), after = f.beats.filter(t => t > last + near)
  const beats = [...before, ...taps, ...after]
  const firstTap = before.length, lastTap = firstTap + taps.length - 1, moved = lastTap + 1 - (f.beats.length - after.length)
  // Only 1s outside the place are sure. The end of the song isn't one.
  const toTheEnd = p.to >= f.beats[f.beats.length - 1] - 1e-6
  const head = f.ones.filter(i => f.beats[i] < Math.min(p.from, first - near) - 1e-6)
  const tail = toTheEnd ? [] : f.ones.filter(i => f.beats[i] >= p.to - 1e-6 && i >= f.beats.length - after.length).map(i => i + moved)
  // the last tap can stand on the first sure beat after the place: if that's a 1, it still is
  if (!perBar && !toTheEnd && f.ones.some(i => f.beats[i] >= p.to - 1e-6 && Math.abs(f.beats[i] - last) <= near)) tail.unshift(lastTap)
  const from = head.length ? head[head.length - 1] + 1 : 0, to = tail[0] ?? beats.length
  const through = p.to - last <= 2.5 * gap
  // where the bars are counted from: the sure bar before, else the sure bar the taps
  // ran into, else the first tap, which is a 1
  const anchor = perBar ? firstTap : head.length ? head[head.length - 1] : tail.length && through ? tail[0] : firstTap
  const mid: number[] = []
  for (let i = anchor - Math.floor((anchor - from) / M) * M; i < to; i += M) if (i >= from) mid.push(i)
  // a leftover shorter than half a bar joins the bar before it
  if (tail.length && mid.length && to - mid[mid.length - 1] < M / 2) mid.pop()
  // what the taps didn't reach stays to be checked
  const parts: Place[] = []
  if (first - p.from > 2.5 * gap) parts.push({ from: p.from, to: first })
  parts.push({ from: parts.length ? first : p.from, to: p.to - last > 2.5 * gap ? last : p.to, done: true })
  if (p.to - last > 2.5 * gap) parts.push({ from: last, to: p.to })
  return { ...f, beats, ones: [...head, ...mid, ...tail], places: [...f.places.slice(0, place), ...parts, ...f.places.slice(place + 1)] }
}

const ms = (t: number) => Math.round(t * 1000) / 1000
const TEMPO_STEP = 0.03        // bars this close in tempo show one number

/** Bar lines, time signatures and tempo numbers for given beats and 1s. `whole`: also
 *  from the very start of the song to its end, else exactly these beats. */
export function gridMap(f: Pick<FoundBars, 'beats' | 'ones' | 'perBar'>, duration: number, den = 4, whole = true): GridMap {
  const M = f.perBar, near = f.beats.slice(0, 9), tail = f.beats.slice(-9)
  const pre = median(gapsOf(near)), post = median(gapsOf(tail))
  const beats = [...f.beats]
  let added = 0
  while (whole && beats[0] - pre > -0.03) { beats.unshift(Math.max(0, beats[0] - pre)); added++; if (beats[0] === 0) break }
  while (whole && beats[beats.length - 1] < duration) beats.push(beats[beats.length - 1] + post)
  const ones = f.ones.map(i => i + added)
  if (!ones.length) ones.push(added)
  if (whole) while (ones[0] - M >= 0) ones.unshift(ones[0] - M)
  if (whole) while (ones[ones.length - 1] + M < beats.length) ones.push(ones[ones.length - 1] + M)

  const sigs: TimeSigEvent[] = [], runs: { from: number; to: number; n: number }[] = []
  ones.forEach((i, k) => {
    const end = ones[k + 1], num = end === undefined ? M : end - i
    if (!sigs.length || sigs[sigs.length - 1].num !== num) sigs.push({ num, den, time: beats[i] })
    if (end === undefined) return
    const r = runs[runs.length - 1], per = (beats[end] - beats[i]) / num
    if (r && Math.abs(per / ((r.to - r.from) / r.n) - 1) <= TEMPO_STEP) { r.to = beats[end]; r.n += num }
    else runs.push({ from: beats[i], to: beats[end], n: num })
  })
  const tempo: TempoEvent[] = runs.length ? runs.map(r => ({ time: r.from, bpm: 60 * r.n / (r.to - r.from) })) : [{ time: 0, bpm: 60 / pre }]
  const fromTop = <T extends { time: number }>(xs: T[]) => xs.map((x, i) => ({ ...x, time: i || !whole ? ms(x.time) : 0 }))
  return { beats: beats.map(ms), bars: ones.map(i => ms(beats[i])), tempo: fromTop(tempo), sigs: fromTop(sigs) }
}

export function segmentOf(f: FoundBars, duration: number): TempoSegment {
  const den = f.den ?? 4, map = gridMap(f, duration, den)
  const check = f.places.filter(p => !p.done).map(p => [ms(p.from), ms(p.to)] as [number, number])
  // the period is only a label here: kept within what a stored tempo may be
  const period = Math.min(3, Math.max(0.15, 60 / bpmOf(f)))
  return { start: 0, anchor: map.bars[0], period, beatsPerBar: f.perBar, den, map, found: true, ...(check.length ? { check } : {}) }
}

/** The bars a song has now, as something the panel can work on */
export function barsNow(midi: ParsedMidi, kept: SongTempoCorrection | null | undefined): FoundBars | null {
  const beats = ((midi as any)._beatTimes ?? fileGridOf(midi).beats) as number[], bars = ((midi as any)._barTimes ?? []) as number[]
  const at = new Map(beats.map((b, i) => [Math.round(b * 1000), i]))
  const ones = bars.map(b => at.get(Math.round(b * 1000))).filter((i): i is number => i !== undefined)
  if (beats.length < 8 || !ones.length) return null
  const lens = gapsOf(ones)
  return { beats, ones, perBar: lens.length ? median(lens) : 4, den: sigAt((midi as any)._timeSigMap ?? [], beats[ones[0]]).den, places: (kept?.segments ?? []).flatMap(s => s.check ?? []).map(([from, to]) => ({ from, to })) }
}
