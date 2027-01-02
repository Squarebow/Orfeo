import { useStore } from '../store'
import { usePractice } from './practiceMode'
import { useReview } from './reviewState'
import { currentMatcher, rebuildListening } from './listen'
import { currentSession, useSession, practiseBars } from './session'
import { leadInStart, loopPlayStart } from './leadIn'
import type { ParsedMidi } from '../types'

// The loop's lead-in bar, from the playhead to what the session keeps
export function runLeadInTest(): number {
  console.group('[leadIn] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  // five bars of 2 s, one right-hand note a second
  const notes = Array.from({ length: 10 }, (_, i) => ({ midi: 60 + i, time: i, duration: 0.5, velocity: 0.8 }))
  const midi = { duration: 10, tracks: [{ index: 0, notes }] } as unknown as ParsedMidi
  useStore.setState({ midi, barStarts: [0, 2, 4, 6, 8], bpm: 120, originalBpm: 120, playbackState: 'stopped', currentTime: 0, detectedKey: null, loopLeadIn: true,
    tracks: [{ index: 0, practicePart: true, practiceHand: 'R' }] as never })
  check(leadInStart() === null, 'outside practice mode: none')
  usePractice.setState({ active: true, way: 'practise', hand: 'B', waitOn: false, ramp: true })
  rebuildListening()
  const song = () => useStore.getState()
  song().setLoopRegion(4, 8); song().setLoopRegionActive(true)
  check(leadInStart() === 2 && loopPlayStart() === 2, 'bars 3–4 looped: a round starts at bar 2')
  useReview.setState({ open: true }); check(loopPlayStart() === 4, 'the review plays its passage as it is'); useReview.setState({ open: false })

  const m = () => currentMatcher()!
  const takes = () => currentSession().session!.takes
  // the clock as usePlayback moves it: small steps, then back to the loop's start
  const walk = (from: number, to: number) => { for (let t = from; t < to; t += 0.1) { useStore.setState({ currentTime: t }) } }
  const round = (wrongInLead: boolean, missInLoop: boolean) => {
    if (!wrongInLead) for (const i of [2, 3]) m().play({ midi: 60 + i, time: i })
    for (const i of [4, 5, 6, 7]) if (!(missInLoop && i === 6)) m().play({ midi: 60 + i, time: i })
    walk(song().currentTime, 7.95)
    useStore.setState({ currentTime: loopPlayStart()! })
  }
  useStore.setState({ currentTime: 2 })
  useStore.setState({ playbackState: 'playing' })
  const n0 = takes().length
  round(true, false)
  let k = takes()[takes().length - 1]
  check(takes().length === n0 + 1 && k?.end === 'loop', 'a round is kept as a round of the loop')
  check(k?.counts.hit === 4 && k.counts.missed === 0, 'two notes missed in the lead-in: the round is still clean')
  check(k?.from === 4 && k.fromBar === 3 && k.toBar === 4, 'the round is bars 3–4, without the lead-in')
  check(useSession.getState().ramp.streak === 1, 'and counts towards Speed up')
  round(false, true)
  k = takes()[takes().length - 1]
  check(k?.counts.missed === 1 && useSession.getState().ramp.streak === 0, 'a note missed in the loop itself: not clean')
  // switched off: bar 3 starts the round again, everything counts
  song().setLoopLeadIn(false)
  useStore.setState({ playbackState: 'paused' })
  check(loopPlayStart() === 4, 'switched off: the loop starts on its own first bar')
  song().setLoopLeadIn(true)
  check(practiseBars(5, 5) === 6, 'Revisit bar 5 starts from bar 4 as well')
  check(practiseBars(1, 1) === 0, 'bar 1 has no bar before it')
  usePractice.setState({ active: false, ramp: false })
  useStore.setState({ midi: null, loopLeadIn: false })
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
