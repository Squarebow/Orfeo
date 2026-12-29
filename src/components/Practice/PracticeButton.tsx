import { useMemo } from 'react'
import { Piano } from 'lucide-react'
import { useStore } from '../../store'
import { useMidiSettings } from '../../store/midiSettings'
import { t } from '../../utils/i18n'
import Tooltip from '../Tooltip'
import { practiceGate, canEnterPractice, enterPractice, tryInPractice, trialHands, type GateReason } from '../../practice/practiceMode'

// ── The way into practice mode, on the Tracks panel's icon rail ──────────────
// Alive when Practice mode is on in Settings, a USB keyboard is plugged in and
// there's something to practise: the open song, or songs in the practice queue
// (picked inside practice mode). Otherwise greyed out, saying why.
export function reasonText(reason: GateReason | 'no-queue', n?: number): string {
  switch (reason) {
    case 'no-queue': return t`Add songs to your practice queue (right-click a song › Add to practice queue), or open a song that's ready to practise.`
    case 'off': return t`Turn on Practice mode in Settings › Practice.`
    case 'no-keyboard': return t`Connect a USB keyboard to start practising.`
    case 'no-song': return t`Open a song to practise.`
    case 'editing': return t`Close the Note Editor first.`
    case 'no-piano': return t`This song has no piano part yet. The Lesson arranger can arrange it for piano (Playback Editor › Lesson arranger).`
    case 'too-many': return t`This song has ${n ?? 3} piano tracks. A lesson is one piano, as a left-hand and a right-hand track: the Lesson arranger (Playback Editor › Lesson arranger) chooses which to keep.`
    case 'messy': return t`This file's piano notes are doubled, or repeat faster than a hand can play, all through. The Lesson arranger (Playback Editor › Lesson arranger) can arrange the piano part afresh.`
    case 'prepare': return t`The piano needs a track for each hand first. In the Lesson arranger (Playback Editor › Lesson arranger), Orfeo splits it, you listen to the hands, then Approve.`
    case 'check': return t`Orfeo worked out the piano's two hands, but nobody has checked them yet. In the Lesson arranger (Playback Editor › Lesson arranger), listen to the hands, then Approve.`
  }
}

/** The way in, the same for the icon and the button by the play controls */
function usePracticeEntry() {
  // what the gate reads: it goes through the whole song, so it is worked out again
  // only when any of this changes, never with the clock (the top bar draws itself
  // many times a second while a song plays)
  const midi = useStore(s => s.midi), tracks = useStore(s => s.tracks), enabled = useStore(s => s.practiceModeEnabled)
  const editing = useStore(s => s.noteEditorActive), rev = useStore(s => s.handCheckRev)
  const rhMax = useStore(s => s.rhMaxFingers), lhMax = useStore(s => s.lhMaxFingers)
  const playing = useStore(s => s.playbackState === 'playing'), shown = useStore(s => s.practiceButtonEnabled)
  const devices = useMidiSettings(s => s.devices), queued = useStore(s => s.queue.paths.length)

  const { can, gate, trial } = useMemo(() => ({ can: canEnterPractice(), gate: practiceGate(), trial: !!trialHands() }),
    [midi, tracks, enabled, editing, rev, rhMax, lhMax, devices, queued])
  // a song that isn't a lesson yet: practice mode opens to try it as it is
  const tryable = !gate.ok && ['prepare', 'check', 'too-many', 'messy', 'no-piano'].includes(gate.reason) && trial
  const ready = can.ok || tryable
  const why = gate.ok ? t`Practise this song's piano part with your keyboard.`
    : tryable ? `${reasonText(gate.reason, gate.reason === 'too-many' ? gate.pianos : gate.passages)} ${t`Click to play it as it is.`}`
    : can.ok ? t`Practise with your keyboard: pick a song from your practice queue.`
    : reasonText(can.reason, !gate.ok && can.reason === 'too-many' ? gate.pianos : !gate.ok ? gate.passages : undefined)
  const enter = () => { if (gate.ok || (can.ok && !tryable)) enterPractice(); else if (tryable) tryInPractice() }
  // blinks gently while there's something to practise, not over a playing song
  return { ready, why, enter, className: ready && shown && !playing ? 'orfeo-practice-blink' : undefined }
}

export default function PracticeButton({ size, strokeWidth, wrapperStyle }: { size: number; strokeWidth?: number; wrapperStyle?: React.CSSProperties }) {
  const { ready, why, enter, className } = usePracticeEntry()
  return (
    <Tooltip title={t`Practice mode`} description={why} wrapperStyle={wrapperStyle}>
      <button
        onClick={enter}
        className={className}
        aria-disabled={!ready}
        aria-label={t`Practice mode`}
        data-tour="practice-button"
        style={{
          background: 'none', cursor: ready ? 'pointer' : 'default', padding: 3,
          display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 4,
          border: 'none',
          color: ready ? 'var(--text-amber)' : 'var(--state-disabled)', opacity: ready ? 1 : 0.7,
          transition: 'color 0.15s',
        }}
      >
        <Piano size={size} strokeWidth={strokeWidth} />
      </button>
    </Tooltip>
  )
}

// ── The same with its name on it, right of the play controls, until you know
// your way around (Settings › Practice › Practice button). It sits outside the
// centred row, so showing or hiding it moves nothing. ─────────────────────────
export function PracticeBarButton() {
  const { ready, why, enter, className } = usePracticeEntry()
  return (
    <Tooltip title={t`Practice mode`} description={why} placement="bottom">
      <button onClick={enter} aria-disabled={!ready} className={className}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 6, height: 24, padding: '0 9px', borderRadius: 'var(--radius-md)',
          border: `1px solid ${ready ? 'var(--accent-amber-strong)' : 'transparent'}`, background: ready ? 'var(--accent-amber-subtle)' : 'transparent',
          color: ready ? 'var(--text-amber)' : 'var(--state-disabled)', cursor: ready ? 'pointer' : 'default',
          fontFamily: 'var(--font-ui)', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', whiteSpace: 'nowrap',
        }}>
        <Piano size={14} strokeWidth={1.75} />{t`Practice`}
      </button>
    </Tooltip>
  )
}
