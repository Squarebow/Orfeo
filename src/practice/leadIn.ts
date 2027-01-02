import { useStore } from '../store'
import { usePractice } from './practiceMode'
import { useReview } from './reviewState'
import { leadInOf } from './loopBars'

// ── The loop's lead-in bar ───────────────────────────────────────────────────
// Practice mode only: the loop goes round from a bar before the one you chose,
// so your hands come into it at tempo. loopStart stays the first bar that
// counts; everything that sends the song to the loop's start asks here.

/** Where the lead-in bar starts, or null: switched off, no loop on, nothing
 *  before the loop, or the review is playing a passage over */
export function leadInStart(): number | null {
  const s = useStore.getState()
  if (!s.loopLeadIn || !s.loopRegionActive || s.loopStart === null || s.loopEnd === null || s.loopEnd <= s.loopStart) return null
  if (!usePractice.getState().active || useReview.getState().open) return null
  return leadInOf(s.loopStart, s.barStarts)
}

/** Where each round of the loop starts playing (null: no first bar set) */
export const loopPlayStart = (): number | null => leadInStart() ?? useStore.getState().loopStart

/** Playing from `t`: the place your notes count from, when that's later (you start in the lead-in bar) */
export function countsFrom(t: number): number | null {
  const lead = leadInStart(), start = useStore.getState().loopStart
  return lead !== null && start !== null && t >= lead - 0.05 && t < start - 1e-3 ? start : null
}

/** The lead-in bar's start, for drawing it */
export function useLeadInStart(): number | null {
  usePractice(p => p.active)
  useReview(r => r.open)
  return useStore(leadInStart)
}
