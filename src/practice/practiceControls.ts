// ── Practice mode's play/pause, back and tempo steps, in one place ──────────
// The practice top bar's buttons and a tablet or phone (remote/actions.ts) call
// these same functions, so counting in, waiting for your notes, the review's
// passages, the loop and each way's tempo limits behave the same from both.
// Everything is read at the moment of the press, never from a render's copy.
import { useCallback } from 'react'
import { useStore } from '../store'
import { usePlayback } from '../hooks/usePlayback'
import { stepDisplayedBpm } from '../utils/bpmStep'
import { isCountingIn, cancelCountIn } from '../utils/countInRunner'
import { useWaiting } from './listen'
import { endHold } from './waiting'
import { reviewing } from './reviewState'
import { togglePassage } from './review'
import { loopPlayStart } from './leadIn'
import { usePractice, speedPercent, setSpeedPercent, tempoLimits } from './practiceMode'

/** The tempo the song is at right now (it may change along the way), before your speed. */
export function fileBpmNow(): number {
  const s = useStore.getState()
  const tempoMap = (s.midi as any)?._tempoMap as { bpm: number; time: number }[] | undefined
  return tempoMap?.length ? tempoMap.reduce((acc, e) => (e.time <= s.currentTime ? e.bpm : acc), tempoMap[0].bpm) : s.bpm
}

export function usePracticeControls() {
  const { play, pause, seek, seekAndPlay } = usePlayback()

  const playPause = useCallback(() => {
    if (isCountingIn()) { cancelCountIn(); return }
    if (useWaiting.getState().holding) { endHold(false); return }
    if (reviewing()) { togglePassage(); return }   // the review: its bars go round
    if (useStore.getState().playbackState === 'playing') pause(); else void play()
  }, [play, pause])

  /** Back to the start of the loop when one is on, else to the start of the song. */
  const back = useCallback(() => {
    const s = useStore.getState()
    const hasLoop = s.loopStart !== null && s.loopEnd !== null && s.loopEnd > s.loopStart
    const to = hasLoop && s.loopRegionActive ? loopPlayStart()! : 0
    const playing = s.playbackState === 'playing' || useWaiting.getState().holding
    if (playing) seekAndPlay(to); else seek(to)
  }, [seek, seekAndPlay])

  const stepTempo = useCallback((dir: 1 | -1) => {
    const s = useStore.getState()
    const asPercent = s.tempoDisplay === 'percent' || (usePractice.getState().ramp && usePractice.getState().way === 'practise')
    if (asPercent) { setSpeedPercent(speedPercent() + dir); return }
    const lim = tempoLimits()
    const next = stepDisplayedBpm(s.bpm, s.originalBpm, fileBpmNow(), dir)
    s.setBpm(Math.max(s.originalBpm * lim.min / 100, Math.min(s.originalBpm * lim.max / 100, next)))
  }, [])

  return { playPause, back, stepTempo, play, pause, seek, seekAndPlay }
}
