// ── Practice-only note moves, kept in step (practice/handsApart.ts) ─────────
// Hands apart and Octave in move notes only while practising a ready song,
// outside the Note Editor and the Playback Editor; otherwise the song is put
// back as written. A switch flipped moves them at once (pausing a run, as
// Hands apart always has). A different keyboard, or its keys measured, or the
// song transposed, while the song plays waits for the next stop, so a run is
// never cut short (the same rule as Orfeo's listening, listen.ts).
import { useStore } from '../store'
import { useMidiSettings } from '../store/midiSettings'
import { rangeOf } from '../hooks/useMidiInput'
import { usePractice, practiceGate } from './practiceMode'
import { wantedMoves, movesPending, syncPracticeMoves } from './handsApart'

function want() {
  const p = usePractice.getState()
  const gate = p.active && p.songReady ? practiceGate() : null
  const hands = gate?.ok ? gate.hands : null
  const r = rangeOf(useMidiSettings.getState().activeDevice) ?? null
  return { w: wantedMoves(!!gate?.ok, hands, r, useStore.getState().detectedKey?.transpose ?? 0), hands }
}

let busy = false
let waiting = false     // a keyboard or transpose change, held until the song stops
export function syncMoves(): void {
  if (busy) return
  const { w, hands } = want()
  if (!movesPending(w)) return
  busy = true
  void syncPracticeMoves(w, hands).finally(() => { busy = false; if (movesPending(want().w)) syncMoves() })
}
function syncWhenStopped(): void {
  if (useStore.getState().playbackState === 'playing') { waiting = true; return }
  syncMoves()
}

useStore.subscribe((s, prev) => {
  if (s.handsApart !== prev.handsApart || s.octaveIn !== prev.octaveIn || s.noteEditorActive !== prev.noteEditorActive
    || s.midiEditorOpen !== prev.midiEditorOpen || s.midi !== prev.midi) syncMoves()
  else if ((s.detectedKey?.transpose ?? 0) !== (prev.detectedKey?.transpose ?? 0)) syncWhenStopped()
  if (waiting && prev.playbackState === 'playing' && s.playbackState !== 'playing') { waiting = false; syncMoves() }
})
usePractice.subscribe((p, prev) => { if (p.active !== prev.active || p.songReady !== prev.songReady) syncMoves() })
let lastRange = ''
useMidiSettings.subscribe(() => {
  const r = rangeOf(useMidiSettings.getState().activeDevice)
  const k = r ? `${r.low}-${r.high}` : ''
  if (k === lastRange) return
  lastRange = k
  syncWhenStopped()
})
