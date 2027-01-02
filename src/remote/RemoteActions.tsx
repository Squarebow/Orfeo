// ── Runs presses from a tablet or phone with the practice bar's own functions ──
// Mounted once in Orfeo's window (App.tsx) while "Second screen" is on. Draws nothing.
import { useEffect } from 'react'
import { useStore } from '../store'
import { usePractice } from '../practice/practiceMode'
import { usePracticeControls } from '../practice/practiceControls'
import { loopOfBars, barAt } from '../practice/loopBars'
import { loopPlayStart } from '../practice/leadIn'
import { useSession } from '../practice/session'
import { toggleSession } from '../components/Practice/SessionPanel'
import { useReview } from '../practice/reviewState'
import { useProgress } from '../components/Practice/PracticeProgress'
import { setActionRunner, allowedNow, barStartBefore, songGoingOn } from './actions'
import { useWaiting } from '../practice/listen'
import type { RemoteAction } from './protocol'

const sessionOpen = () => useReview.getState().open || useProgress.getState().open || useSession.getState().cardOpen

export default function RemoteActions() {
  const { playPause, back, stepTempo, seek, seekAndPlay } = usePracticeControls()

  useEffect(() => {
    setActionRunner((a: RemoteAction) => {
      const p = usePractice.getState()
      if (!allowedNow(a, p)) return
      const s = useStore.getState()
      const playing = songGoingOn(s.playbackState, useWaiting.getState().holding)
      switch (a.action) {
        case 'togglePlay': return playPause()
        case 'barStart': {
          const to = barStartBefore(s.barStarts, s.currentTime)
          return playing ? seekAndPlay(to) : seek(to)
        }
        case 'tempo': return stepTempo(a.args.step)
        case 'hand': return usePractice.setState({ hand: a.args.hand })
        case 'way': return usePractice.setState({ way: a.args.way })
        case 'wait': return usePractice.setState({ waitOn: a.args.on })
        case 'loop': {
          const hasLoop = s.loopStart !== null && s.loopEnd !== null && s.loopEnd > s.loopStart
          if (!a.args.on) return s.setLoopRegionActive(false)
          if (hasLoop) return s.setLoopRegionActive(true)
          // no loop yet: the four bars from here, as the computer's Loop button offers
          const here = barAt(s.currentTime, s.barStarts)
          return loopBars(here, Math.min(Math.max(1, s.barStarts.length), here + 3))
        }
        case 'loopBars': return loopBars(a.args.startBar, Math.min(a.args.endBar, Math.max(1, s.barStarts.length)))
        case 'session': if (sessionOpen() !== a.args.open) toggleSession(); return
      }
    })
    // the same as the computer's Loop panel (components/Practice/LoopBars.tsx)
    function loopBars(from: number, to: number) {
      const s = useStore.getState()
      const l = loopOfBars(from, to, s.barStarts, s.midi?.duration ?? 0)
      s.setLoopRegion(l.start, l.end)
      s.setLoopRegionActive(true)
      if (!songGoingOn(s.playbackState, useWaiting.getState().holding) && (s.currentTime < l.start - 1e-3 || s.currentTime >= l.end)) seek(loopPlayStart() ?? l.start)
    }
    return () => setActionRunner(null)
  }, [playPause, back, stepTempo, seek, seekAndPlay])

  return null
}
