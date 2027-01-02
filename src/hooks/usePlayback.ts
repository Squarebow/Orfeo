import { useEffect, useRef, useCallback } from 'react'
import { useStore } from '../store'
import { startCountIn } from '../utils/countInRunner'
import { gmJumped } from './useAudioEngine'
import { loopPlayStart } from '../practice/leadIn'
// the screen's refresh, with a backup tick while a tablet or phone follows (remote/)
import { nextFrame, cancelFrame } from '../utils/frameClock'

export function usePlayback() {
  const rafRef = useRef<number | null>(null)
  const isRunningRef = useRef(false)
  // Fallback clock when JZZ player not available yet
  const fallbackStartPerfRef = useRef(0)
  const fallbackStartTimeRef = useRef(0)
  // the speed the clock runs at; a tempo change while playing (the tempo
  // arrows, Speed up gradually) re-anchors it, so the piano roll and the
  // metronome follow the sound instead of keeping the old pace
  const ratioRef = useRef(1)

  const stopRaf = useCallback(() => {
    if (rafRef.current) cancelFrame(rafRef.current)
    rafRef.current = null
    isRunningRef.current = false
  }, [])

  const startRaf = useCallback(() => {
    stopRaf()
    isRunningRef.current = true
    const { bpm, originalBpm, currentTime } = useStore.getState()
    fallbackStartPerfRef.current = performance.now()
    fallbackStartTimeRef.current = currentTime
    ratioRef.current = originalBpm > 0 ? bpm / originalBpm : 1

    const tick = () => {
      if (!isRunningRef.current) return
      const { playbackState, midi } = useStore.getState()
      if (playbackState !== 'playing') { stopRaf(); return }

      const player = (window as any).__orfeoPlayer
      if (player) {
        // Sync from JZZ player clock
        try {
          const ms = player.positionMS()
          if (typeof ms === 'number' && ms >= 0) {
            const secs = ms / 1000
            const duration = midi?.duration ?? 0
            const { loopRegionActive, loopStart, loopEnd } = useStore.getState()

            // ── Loop region seek — fires before end-of-file check ──────────────
            // (a loop reaching past the song's end turns at the end: 17. 12., a
            // place at the last bars played on into the song's start)
            if (loopRegionActive && loopStart !== null && loopEnd !== null && secs >= Math.min(loopEnd, duration > 0 ? duration : Infinity)) {
              const from = loopPlayStart() ?? loopStart   // practice mode may come in a bar early
              try { player.play(); player.jumpMS(Math.floor(from * 1000)) } catch {}
              fallbackStartPerfRef.current = performance.now()
              fallbackStartTimeRef.current = from
              useStore.setState({ currentTime: from })
              gmJumped()   // the key lights start over with the music
              rafRef.current = nextFrame(tick)
              return
            }

            if (secs >= duration && duration > 0) {
              // ── Entire-file loop when active with no region set ────────────
              if (loopRegionActive) {
                try { player.play(); player.jumpMS(0) } catch {}
                fallbackStartPerfRef.current = performance.now()
                fallbackStartTimeRef.current = 0
                useStore.setState({ currentTime: 0 })
                gmJumped()   // the key lights start over with the music
                rafRef.current = nextFrame(tick)
                return
              }
              useStore.setState({ currentTime: duration, playbackState: 'stopped', songEndedAt: Date.now() }) // played to its end (the queue listens)
              stopRaf(); return
            }
            useStore.setState({ currentTime: secs })
            rafRef.current = nextFrame(tick)
            return
          }
        } catch {}
      }

      // Fallback: performance.now() based clock
      const elapsed = (performance.now() - fallbackStartPerfRef.current) / 1000
      const newTime = fallbackStartTimeRef.current + elapsed * ratioRef.current
      const duration = midi?.duration ?? 0
      const { loopRegionActive, loopStart, loopEnd } = useStore.getState()

      // ── Loop region seek (fallback/samples path) ─────────────────────────
      if (loopRegionActive && loopStart !== null && loopEnd !== null && newTime >= Math.min(loopEnd, duration > 0 ? duration : Infinity)) {
        stopRaf()
        useStore.setState({ currentTime: loopPlayStart() ?? loopStart, playbackState: 'paused' })
        Promise.resolve().then(() => useStore.setState({ playbackState: 'playing' }))
        return
      }

      if (newTime >= duration && duration > 0) {
        // ── Entire-file loop (fallback/samples path) ────────────────────────
        if (loopRegionActive) {
          stopRaf()
          useStore.setState({ currentTime: 0, playbackState: 'paused' })
          Promise.resolve().then(() => useStore.setState({ playbackState: 'playing' }))
          return
        }
        useStore.setState({ currentTime: duration, playbackState: 'stopped', songEndedAt: Date.now() }) // played to its end (the queue listens)
        stopRaf(); return
      }
      useStore.setState({ currentTime: newTime })
      rafRef.current = nextFrame(tick)
    }

    rafRef.current = nextFrame(tick)
  }, [stopRaf])

  const play = useCallback(async () => {
    // user-started play: count in first when that's switched on (the runner
    // starts playback itself, exactly one beat after its last click)
    if (startCountIn()) return
    useStore.setState({ playbackState: 'playing' })
    startRaf()
  }, [startRaf])

  const pause = useCallback(() => {
    stopRaf()
    useStore.setState({ playbackState: 'paused' })
  }, [stopRaf])

  const stop = useCallback(() => {
    stopRaf()
    useStore.setState({ playbackState: 'stopped', currentTime: 0 })
  }, [stopRaf])

  const seek = useCallback((timeSec: number) => {
    const clamped = Math.max(0, timeSec)
    const wasPlaying = useStore.getState().playbackState === 'playing'
    stopRaf()
    if (wasPlaying) {
      useStore.setState({ currentTime: clamped, playbackState: 'paused' })
    } else {
      useStore.setState({ currentTime: clamped })
    }
  }, [stopRaf])

  const seekAndPlay = useCallback((timeSec: number) => {
    const clamped = Math.max(0, timeSec)
    stopRaf()
    // useAudioEngine only rebuilds/repositions the actual player on a real
    // playbackState transition INTO 'playing' (ps === 'playing' && pp !==
    // 'playing') — setting playbackState straight to 'playing' while it's
    // already 'playing' (the common case: skip/scrub while mid-playback) is
    // a no-op transition, so the store's currentTime jumps but the real
    // player keeps going from its old position. Force a brief 'paused' blip
    // first so there's always a genuine transition to rebuild from, same
    // trick PianoRoll's wheel-scrub handler already uses (and which is the
    // only reason wheel-scrub-while-playing actually works today).
    useStore.setState({ playbackState: 'paused' })
    setTimeout(() => {
      fallbackStartPerfRef.current = performance.now()
      fallbackStartTimeRef.current = clamped
      useStore.setState({ currentTime: clamped, playbackState: 'playing' })
      startRaf()
    }, 20)
  }, [stopRaf, startRaf])

  // Watch for external state changes
  useEffect(() => {
    const unsub = useStore.subscribe((state, prev) => {
      if (state.playbackState === 'playing' && prev.playbackState !== 'playing') {
        fallbackStartPerfRef.current = performance.now()
        fallbackStartTimeRef.current = state.currentTime
        startRaf()
      }
      if (state.playbackState !== 'playing' && prev.playbackState === 'playing') {
        stopRaf()
      }
      // another tempo mid-play: carry on from here at the new speed
      if (state.playbackState === 'playing' && prev.playbackState === 'playing' && state.bpm !== prev.bpm) {
        fallbackStartPerfRef.current = performance.now()
        fallbackStartTimeRef.current = state.currentTime
        ratioRef.current = state.originalBpm > 0 ? state.bpm / state.originalBpm : 1
      }
    })
    return unsub
  }, [startRaf, stopRaf])

  useEffect(() => () => stopRaf(), [stopRaf])

  return { play, pause, stop, seek, seekAndPlay }
}