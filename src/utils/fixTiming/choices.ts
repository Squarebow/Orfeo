// ── "Hear another": the other beats a song could have, likeliest first ───────
// The finder's own tempos and their twos and threes, each followed through the
// song and laid out in bars. Automatic picking doesn't beat the finder's first
// answer, but the right beat is nearly always among the first two or three here.
import { listen, layOut, type FNote, type FinderResult } from './finder'
import { speedSigns } from './speedSigns'
import { metreSigns } from './metreSigns'
import { match } from './sure'
import { METRE_W, CHOICE_W } from './weights'

const SAME = 0.8          // two counts sharing this many beats are the same choice
const MAX_CHOICES = 3     // more than that is quicker to tap

export function otherChoices(notes: FNote[], res: FinderResult): FinderResult[] {
  const heard = listen(notes, { fps: 50, jitter: 2, threeComb: 1 }), full = listen(notes)
  if (!heard || !full) return []
  const { fps, lagMin, lagMax, comb, cands, prior, track, sal } = heard
  const lags: number[] = []
  const add = (L: number) => { if (L >= lagMin && L <= lagMax && lags.every(c => Math.abs(Math.log(L / c)) > 0.06)) lags.push(L) }
  cands.forEach(add)
  for (const c of cands.slice(0, 2)) for (const q of [2, 0.5, 1.5, 2 / 3, 3, 1 / 3]) add(Math.round(c * q))
  const pool = lags.map(L => { const beats = track(L / fps); return { beats, sal: sal(beats), prior: prior(L / fps), comb: comb[L] / comb[cands[0]] } }).filter(c => c.beats.length >= 8)
  const top = Math.max(...pool.map(c => c.sal))
  const scored = pool.map(c => {
    let uneven = 0
    for (let k = 2; k < c.beats.length; k++) uneven += Math.abs(Math.log((c.beats[k] - c.beats[k - 1]) / (c.beats[k - 1] - c.beats[k - 2])))
    const m = metreSigns(notes, c.beats), inThree = 1 / (1 + Math.exp(-(METRE_W.b + m.reduce((a, v, k) => a + v * METRE_W.w[k], 0))))
    const same = match(c.beats, res.beats)
    const x = [...speedSigns(notes, c.beats), c.sal / top, Math.log(c.prior), c.comb, Math.min(0.3, uneven / (c.beats.length - 1)) * 3, inThree, Math.abs(inThree - 0.5), m[6], m[7], same]
    return { beats: c.beats, same, score: x.reduce((a, v, k) => a + v * CHOICE_W[k], 0) }
  }).sort((a, b) => b.score - a.score)

  const out: FinderResult[] = []
  for (const c of scored) {
    if (out.length >= MAX_CHOICES) break
    if (c.same < SAME && out.every(r => match(r.beats, c.beats) < SAME)) out.push(layOut(notes, c.beats, full))
  }
  // the beat can be right and the bar length wrong: last, as it's rare (2 of 133 measured songs)
  out.push(layOut(notes, res.free ? res.beats.slice(res.beats.findIndex(b => b >= res.free!.to - 1e-6)) : res.beats, full, res.speeds, otherMetre(res)))
  return out
}

function otherMetre(res: FinderResult): number {
  const s = res.meterScores
  if (res.beatsPerBar === 3) return s[2] > s[4] * 1.25 ? 2 : 4
  return 3
}
