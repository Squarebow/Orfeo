import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { DragGrip } from '../DragGrip'
import { useDragAnywhere } from '../Practice/practiceBar'
import { startCountIn } from '../../utils/countInRunner'
import { cancelTap, registerTap, toggleListenMetronome } from '../../utils/tapTempoSession'
import {
  asKept, finishPlace, goToNextPlace, keepFix, hearAnother, matchesFile, mostlyUnsure, moveTheOne, placeIsRight, playFromStart, readBars, seekInSong, tapHere, tapInstead,
} from '../../utils/fixTimingSession'
import { bpmOf, startsOnOne, type Place } from '../../utils/fixTiming/bars'

// ── The Fix timing panel, under the red FIX button ───────────────────────────
// Every row keeps its height and place, whatever it says, so nothing moves
// under the mouse. Buttons never take the focus: Space plays, or taps. ────────
const WIDTH = 356
const keepFocus = (e: ReactMouseEvent) => e.preventDefault()
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

const btn: CSSProperties = {
  background: 'var(--bg-tile)', border: '1px solid var(--border2)', borderRadius: 'var(--radius-sm)', color: 'var(--text-default)',
  fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', height: 28, padding: '0 6px', cursor: 'pointer', minWidth: 0,
  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
}
const amber: CSSProperties = { border: '1px solid var(--accent-amber-strong)', color: 'var(--text-amber)' }
const filled: CSSProperties = { background: 'var(--accent-fill)', border: '1px solid var(--accent-fill)', color: 'var(--text-near-black)', fontWeight: 600 }
const row: CSSProperties = { display: 'grid', gridTemplateColumns: '80px minmax(0,1fr) minmax(0,1fr)', gap: 6, alignItems: 'center' }
const two: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 6 }

function Btn({ children, onClick, off, look }: { children: React.ReactNode; onClick: () => void; off?: boolean; look?: CSSProperties }) {
  return <button onMouseDown={keepFocus} onClick={onClick} disabled={off} style={{ ...btn, ...look, ...(off ? { opacity: 0.4, cursor: 'default' } : {}) }}>{children}</button>
}

export function FixTimingPanel({ x, y }: { x: number; y: number }) {
  const ses = useStore(s => s.tapSession)
  const playing = useStore(s => s.playbackState === 'playing')
  const perBarTaps = useStore(s => s.tapTempoMode === 'bar')
  const duration = useStore(s => s.midi?.duration ?? 1)
  const keptBpm = useStore(s => (s.songKey && s.tempoCorrections[s.songKey]?.segments[0] ? 60 / s.tempoCorrections[s.songKey].segments[0].period : null))
  const { off, dragProps } = useDragAnywhere('fix-timing')
  const fix = ses?.fix
  if (!ses || !fix) return null

  const cur = fix.choices[fix.cur]
  const tapping = ses.phase !== 'preview'
  const nothing = !cur && fix.stage === 'all'
  const still = !cur || tapping              // nothing to listen to yet, or the hands are busy tapping
  const open = cur?.places.filter(p => !p.done).length ?? 0
  const spot = fix.spot !== null ? cur?.places[fix.spot] : undefined
  const count = fix.choices.length
  const kept = asKept(fix), fixed = kept && fix.tempoOnly
  // not before the places to check are known, or they'd be lost
  const canKeep = !still && (kept || fix.stage === 'marked' || fix.stage === 'all')

  const message = (() => {
    if (nothing) return t`Orfeo can't find a beat here. Tap it yourself, from the start of the song.`
    if (!cur) return t`Listening to the song…`
    if (tapping) return ses.taps.length ? t`Taps: ${ses.taps.length}. Keep going to the end of the marked place.`
      : perBarTaps ? t`Tap Space, a MIDI key or this button on every 1 you hear.`
      : fix.spot !== null && startsOnOne(cur, fix.spot) ? t`Tap Space, a MIDI key or this button on every beat. Start on a 1.` : t`Tap Space, a MIDI key or this button on every beat you hear.`
    if (fix.note === 'few') return t`Too few taps to go on. Press Tap here to try again.`
    if (spot) return t`Check this, from ${mmss(spot.from)}: do the clicks fit the music here?`
    if (fix.note === 'tapped') return t`Your beats are in. Press Play to hear them.`
    if (fix.stage === 'first' && !fix.kept) return t`Listening again, for places to check…`
    if (fix.kept && fix.cur === 0 && !open) return t`These are the bars this song has now.`
    if (!kept && matchesFile(cur)) return t`These are the song's own bars: they already fit.`
    if (mostlyUnsure(cur)) return t`This song moves freely. Try Hear another, or tap the marked places.`
    return open === 0 ? t`Nothing to check. Play it, then keep it.` : open === 1 ? t`One place to check. The rest is sure.` : t`Places to check: ${open}. The rest is sure.`
  })()

  const playPause = () => {
    if (playing) useStore.setState({ playbackState: 'paused' })
    else if (!startCountIn()) useStore.setState({ playbackState: 'playing' })
  }

  return createPortal(
    <div
      {...dragProps}
      className="app-no-drag orfeo-modal-glow"
      role="dialog"
      aria-label={t`Fix timing`}
      style={{
        position: 'fixed', top: y + off.y, left: Math.max(8, Math.min(window.innerWidth - WIDTH - 8, x - WIDTH / 2)) + off.x, width: WIDTH, zIndex: 9400,
        background: 'var(--bg-modal)', border: '1px solid var(--accent-amber-strong)', borderRadius: 'var(--radius-md)', padding: '10px 14px 12px',
        display: 'grid', gap: 6, fontSize: 'var(--text-xs)', color: 'var(--text-default)', cursor: 'grab',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <DragGrip />
        <span style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-amber)' }}>{t`Fix timing`}</span>
      </div>
      <div style={{ height: 24, lineHeight: '24px', fontFamily: 'var(--font-mono)', fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {cur ? readBars(cur, Math.round(fixed ? keptBpm ?? bpmOf(cur) : bpmOf(cur))) : '…'}
      </div>
      <div style={row}>
        <span style={{ color: 'var(--text-muted)' }}>{t`Listen`}</span>
        <Btn onClick={playPause} off={tapping}>{playing ? t`❚❚ Pause` : t`▶ Play`}</Btn>
        <Btn onClick={toggleListenMetronome} off={still} look={ses.listenMetronome !== false ? amber : undefined}>{ses.listenMetronome !== false ? t`Clicks: on` : t`Clicks: off`}</Btn>
      </div>
      <div style={row}>
        <span style={{ color: 'var(--text-muted)' }}>{!cur ? t`Beat` : fix.stage === 'all' ? t`Beat ${fix.cur + 1} of ${count}` : t`Beat ${fix.cur + 1}`}</span>
        <Btn onClick={() => hearAnother(-1)} off={still || fix.cur === 0}>{t`◀ Back`}</Btn>
        <Btn onClick={() => hearAnother(1)} off={still || fix.cur + 1 >= count} look={amber}>{t`Hear another ▶`}</Btn>
      </div>
      <div style={row}>
        <span style={{ color: 'var(--text-muted)' }}>{t`Move the 1`}</span>
        <Btn onClick={() => moveTheOne(-1)} off={still || fixed}>{t`◀ 1 beat`}</Btn>
        <Btn onClick={() => moveTheOne(1)} off={still || fixed}>{t`1 beat ▶`}</Btn>
      </div>
      <SongStrip places={cur?.places ?? []} spot={fix.spot} duration={duration} off={still} />
      <div aria-live="polite" style={{ height: 34, lineHeight: 1.35, display: 'flex', alignItems: 'center', overflow: 'hidden' }}><span>{message}</span></div>
      <div style={two}>
        {tapping ? <>
          <Btn onClick={registerTap} look={amber}>{t`Tap`}</Btn>
          <Btn onClick={finishPlace}>{t`Done`}</Btn>
        </> : nothing ? <>
          <Btn onClick={tapInstead} look={amber}>{t`Tap the tempo`}</Btn>
          <Btn onClick={playFromStart} off>{t`From the start`}</Btn>
        </> : spot ? <>
          <Btn onClick={placeIsRight}>{t`It's right`}</Btn>
          <Btn onClick={tapHere} look={amber}>{t`Tap here`}</Btn>
        </> : <>
          <Btn onClick={goToNextPlace} off={!open} look={open ? amber : undefined}>{t`Go to the next place`}</Btn>
          <Btn onClick={playFromStart} off={still}>{t`From the start`}</Btn>
        </>}
      </div>
      <div style={{ ...two, gridTemplateColumns: 'minmax(0,1.7fr) minmax(0,1fr)', borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }}>
        <Btn onClick={keepFix} off={!canKeep} look={filled}>{t`Keep for this song`}</Btn>
        <Btn onClick={cancelTap}>{t`Cancel`}</Btn>
      </div>
    </div>,
    document.body,
  )
}

// ── The whole song in one strip: striped amber = to check, grey = checked ─────
function SongStrip({ places, spot, duration, off }: { places: Place[]; spot: number | null; duration: number; off: boolean }) {
  const pc = (s: number) => `${Math.max(0, Math.min(100, (s / duration) * 100))}%`
  return (
    <div
      data-no-drag
      aria-label={t`The whole song`}
      onMouseDown={keepFocus}
      onClick={e => {
        if (off) return
        const r = e.currentTarget.getBoundingClientRect()
        seekInSong((e.clientX - r.left) / r.width * duration)
      }}
      style={{ position: 'relative', height: 22, marginTop: 4, borderRadius: 'var(--radius-sm)', background: 'var(--bg-tile)', border: '1px solid var(--border)', overflow: 'hidden', cursor: off ? 'default' : 'pointer' }}
    >
      {places.map((p, i) => (
        <span key={i} aria-hidden style={{
          position: 'absolute', top: 0, bottom: 0, left: pc(p.from), width: pc(p.to - p.from), minWidth: 3,
          background: p.done ? 'var(--text-muted)' : 'repeating-linear-gradient(135deg, var(--accent-fill) 0 5px, var(--accent-amber-strong) 5px 10px)',
          opacity: p.done ? 0.45 : i === spot ? 1 : 0.75,
        }} />
      ))}
      <Playhead duration={duration} />
    </div>
  )
}

function Playhead({ duration }: { duration: number }) {
  const at = useStore(s => Math.round(s.currentTime / duration * 1000) / 10)
  return <span aria-hidden style={{ position: 'absolute', top: 0, bottom: 0, left: `min(calc(100% - 2px), ${at}%)`, width: 2, background: 'var(--text-primary)' }} />
}
