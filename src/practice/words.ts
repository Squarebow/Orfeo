import { t } from '../utils/i18n'
import { rightShare, loopRounds, type TakeRecord } from './take'

// ── How it went, in words (practice stage 4; the Session panel's Overview, 20. 12.) ──
// A headline for where you are with it, a sentence or two on what happened, and
// one thing to do next. Encouraging and understated: never a grade, no cheering
// (principle 1: never punish, only encourage). Comparisons with earlier takes are
// said only when they're good news. Whole sentences, each its own translatable
// string (gotcha G13).

export type Situation = 'first' | 'improving' | 'timing' | 'missed' | 'excellent' | 'repeated' | 'steady'
export interface HowItWent {
  situation: Situation
  headline: string
  lines: string[]                              // what happened
  next: string | null                          // NEXT UP
  focus: { from: number; to: number } | null   // the bars it's about
}

const waited = (k: TakeRecord) => k.wait || k.way === 'wait'

/** The stretch of up to four bars that gave the most trouble: missed and extra
 *  notes, and the places the song had to wait (longer waits count more) */
export function troubleBars(k: TakeRecord, span = 4): { from: number; to: number; weight: number } | null {
  const w = new Map<number, number>()
  for (const [bar, , missed, extra, waits, waitSec] of k.bars) {
    const v = missed + extra + (waits ? waits + Math.min(waitSec, 4) / 2 : 0)
    if (v > 0) w.set(bar, v)
  }
  if (!w.size) return null
  let best: { from: number; to: number; weight: number } | null = null
  for (let a = k.fromBar; a <= k.toBar; a++) {
    if (!w.has(a)) continue
    let sum = 0, last = a
    for (let b = a; b < a + span && b <= k.toBar; b++) if (w.has(b)) { sum += w.get(b)!; last = b }
    if (!best || sum > best.weight + 1e-9) best = { from: a, to: last, weight: sum }
  }
  return best
}

/** The most recent earlier take played the same way, over much the same bars */
export function comparable(k: TakeRecord, earlier: TakeRecord[]): TakeRecord | null {
  for (let i = earlier.length - 1; i >= 0; i--) {
    const e = earlier[i]
    if (e.way !== k.way || e.hand !== k.hand || e.level !== k.level || waited(e) !== waited(k)) continue
    const overlap = Math.min(e.toBar, k.toBar) - Math.max(e.fromBar, k.fromBar) + 1
    if (overlap >= Math.max(1, (k.toBar - k.fromBar + 1) / 2)) return e
  }
  return null
}

function headlineFor(s: Situation): string {
  switch (s) {
    case 'first': return t`A good first attempt. Keep building on it.`
    case 'improving': return t`You're getting more consistent with each pass.`
    case 'timing': return t`Focus on timing. Try slowing things down and building accuracy.`
    case 'missed': return t`A few notes need attention. Revisit this section.`
    case 'excellent': return t`Nicely done. Your timing and accuracy are coming together.`
    case 'repeated': return t`This section deserves a little more attention. Take it one phrase at a time.`
    default: return t`Good start. Keep going.`
  }
}

/** The same bars gave trouble in at least two of the earlier takes of them */
function stillTricky(f: { from: number; to: number }, earlier: TakeRecord[]): boolean {
  let times = 0
  for (const e of earlier) {
    let notes = 0, trouble = 0
    for (const [b, hit, missed, extra, waits] of e.bars) if (b >= f.from && b <= f.to) { notes += hit + missed; trouble += missed + extra + waits }
    if (notes >= 2 && trouble / notes >= 0.2) times++
  }
  return times >= 2
}

export function howItWent(k: TakeRecord, opts: { earlier?: TakeRecord[]; session?: TakeRecord[]; rampedTo?: number | null; metronome?: boolean } = {}): HowItWent {
  const lines: string[] = []
  const share = rightShare(k.counts)
  const both = k.hand === 'B'
  const earlier = opts.earlier ?? []
  const l = rightShare(k.L), r = rightShare(k.R)
  const weaker = !waited(k) && both && k.L.hit + k.L.missed >= 6 && k.R.hit + k.R.missed >= 6 && Math.max(l, r) >= 0.9 && Math.min(l, r) < 0.75 ? (r >= l ? 'L' : 'R') : null
  const timed = !waited(k) && k.timing.n >= 8
  const offBeat = timed && (Math.abs(k.timing.mean) >= 25 || k.timing.spread >= 80)

  // ── The bars to go over ──
  const tb = troubleBars(k)
  const whole = !!tb && tb.from === k.fromBar && tb.to === k.toBar
  const focus = tb && tb.weight >= 2 && !whole ? { from: tb.from, to: tb.to } : null

  // ── What happened ──
  if (waited(k)) {
    if (k.waits === 0 && k.counts.extra <= 1) lines.push(t`You played straight through: the song never had to wait for you.`)
    else if (k.waits === 1) lines.push(t`The song only had to wait for you once.`)
    else if (k.waits <= 3) lines.push(t`The song only had to wait for you a few times.`)
    else lines.push(t`You found every note, one step at a time.`)
  } else if (weaker) lines.push(weaker === 'L' ? t`Most of the right hand was in place. The left hand needs a little more time.` : t`Most of the left hand was in place. The right hand needs a little more time.`)
  else if (share >= 0.97 && k.counts.extra <= 1) lines.push(t`Nearly every note was right.`)
  else if (share >= 0.85) lines.push(t`Most of the notes were right.`)
  else if (share >= 0.6) lines.push(t`Well over half of the notes were right.`)
  else lines.push(t`Each attempt builds familiarity. A little more practice will help bring the notes together.`)

  if (timed) {
    if (k.timing.mean <= -25) lines.push(t`You tended to play a little ahead of the beat.`)
    else if (k.timing.mean >= 25) lines.push(t`You tended to play a little behind the beat.`)
    else if (k.timing.spread >= 80) lines.push(t`The timing wandered a little in places.`)
    else if (k.timing.spread < 60) lines.push(t`Your timing was steady and right with the beat.`)
  }

  if (waited(k) && (k.to - k.from) * 100 / k.speed >= 4) {
    const own = k.way === 'wait' || k.speed === 100
    const pct = Math.round((k.overTempo - 1) * 10) * 10
    const times = (Math.round(k.overTempo * 2) / 2).toLocaleString()
    if (k.overTempo <= 1.1) lines.push(t`It flowed almost exactly in tempo.`)
    else if (k.overTempo <= 1.6) lines.push(own ? t`It took about ${pct} % longer than the song's own tempo.` : t`It took about ${pct} % longer than the tempo you set.`)
    else lines.push(own ? t`It took about ${times} times as long as the song's own tempo.` : t`It took about ${times} times as long as the tempo you set.`)
  }

  // ── Better than last time (good news only) ──
  let better = false
  const before = comparable(k, earlier)
  if (before) {
    if (!waited(k) && share - rightShare(before.counts) >= 0.05) { lines.push(t`More notes were right than last time.`); better = true }
    else if (waited(k)) {
      const perBar = (x: TakeRecord) => x.waits / Math.max(1, x.toBar - x.fromBar + 1)
      if (perBar(k) < perBar(before) * 0.75) { lines.push(t`The song had to wait less than last time.`); better = true }
      else if (k.overTempo <= before.overTempo - 0.1) { lines.push(t`It flowed faster than last time.`); better = true }
    }
  }

  // ── Rounds of the loop, and the speed going up ──
  const { rounds, cleanRun } = loopRounds(opts.session ?? [k])
  if (rounds >= 2) {
    if (cleanRun === rounds) lines.push(t`${rounds} times round the loop, all without a slip.`)
    else if (cleanRun >= 2) lines.push(t`${rounds} times round the loop, the last ${cleanRun} without a slip.`)
    else lines.push(t`${rounds} times round the loop.`)
    if (cleanRun >= 2 && cleanRun < rounds) better = true
  }
  if (opts.rampedTo != null) { lines.push(opts.rampedTo >= 100 ? t`That's the song's own tempo now.` : t`The speed is up to ${opts.rampedTo} % now.`); better = true }

  // ── Where you are with it ──
  const excellent = !focus && (waited(k) ? k.waits === 0 && k.counts.extra <= 1 && k.overTempo <= 1.1 : share >= 0.97 && k.counts.extra <= 1 && !offBeat)
  const situation: Situation = excellent ? 'excellent'
    : better ? 'improving'
    : focus && stillTricky(focus, earlier) ? 'repeated'
    : !earlier.length ? 'first'
    : offBeat && share >= 0.85 ? 'timing'
    : focus || (!waited(k) && share < 0.85) ? 'missed'
    : 'steady'

  // ── Next up ──
  let next: string | null = null
  if (focus) {
    const one = focus.from === focus.to
    if (waited(k)) next = one ? t`The song waited longest in bar ${focus.from}. Take it slowly until the notes come by themselves, then move on.`
      : t`The song waited longest in bars ${focus.from}–${focus.to}. Take them slowly until the notes come by themselves, then move on.`
    else next = one ? t`Bar ${focus.from} is worth another attempt. Focus on getting those notes in place before moving on.`
      : t`Bars ${focus.from}–${focus.to} are worth another attempt. Focus on getting those notes in place before moving on.`
  } else if (weaker) next = weaker === 'L' ? t`Play the left hand on its own, then put the hands back together.` : t`Play the right hand on its own, then put the hands back together.`
  else if (offBeat) next = opts.metronome ? t`Play it again a little slower, with the metronome on.` : t`Play it again a little slower, then bring the speed back up.`
  else if (excellent) {
    if (k.way === 'perform') next = null
    else if (waited(k) && k.way !== 'wait') next = t`Turn Wait off and let the song keep going.`
    else if (k.speed < 100) next = t`Raise the speed a little and play it again.`
    else if (!both) next = t`Put both hands together.`
    else next = t`Play it through in Spotlight.`
  } else next = share < 0.85 && !waited(k) ? t`Play it again a little slower.` : t`Play it through once more.`

  return { situation, headline: headlineFor(situation), lines, next, focus }
}

// ── The numbers as a table (CSV), one row per take ───────────────────────────
const csvCell = (v: string | number) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
export function takesCsv(takes: TakeRecord[]): string {
  const head = [t`Date`, t`Time`, t`Way`, t`Hand`, t`Level`, t`Waits for you`, t`Speed %`, t`From bar`, t`To bar`,
    t`Right`, t`Missed`, t`Extra`, t`Right, left hand`, t`Missed, left hand`, t`Right, right hand`, t`Missed, right hand`,
    t`Average timing (ms, + late)`, t`Timing spread (ms)`, t`Times it waited`, t`Seconds waited`, t`Time over tempo`]
  const way = (w: string) => (w === 'wait' ? t`Wait for me` : w === 'perform' ? t`Spotlight` : t`Play along`)
  const hand = (h: string) => (h === 'L' ? t`Left` : h === 'R' ? t`Right` : t`Both`)
  const pad = (n: number) => String(n).padStart(2, '0')
  const rows = takes.map(k => {
    const d = new Date(k.at)
    return [`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, `${pad(d.getHours())}:${pad(d.getMinutes())}`,
      way(k.way), hand(k.hand), k.way === 'perform' ? k.level : '', k.wait ? t`Yes` : t`No`, k.speed, k.fromBar, k.toBar,
      k.counts.hit, k.counts.missed, k.counts.extra, k.L.hit, k.L.missed, k.R.hit, k.R.missed,
      k.timing.n ? k.timing.mean : '', k.timing.n ? k.timing.spread : '', k.waits, k.waitSec, k.overTempo]
  })
  return [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
