import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { confirmDialog } from '../../utils/confirmController'
import { DragGrip } from '../DragGrip'
import Tooltip from '../Tooltip'
import { useDragAnywhere } from '../Practice/practiceBar'
import { startCountIn } from '../../utils/countInRunner'
import { cancelTap, resetSongTempo, toggleListenMetronome } from '../../utils/tapTempoSession'
import {
  asKept, finishPlace, keepFix, hearAnother, matchesFile, mostlyUnsure, moveTheOne, placeIsRight, playFromStart, readBars, seekInSong, stepPlace, tapHere, tapInstead,
} from '../../utils/fixTimingSession'
import { bpmOf, startsOnOne, type Place } from '../../utils/fixTiming/bars'

// ── The Fix timing panel, under the red FIX button ───────────────────────────
// From the top: listen, go through the parts Orfeo isn't sure of, and below a
// line what to try when the clicks are wrong everywhere. Every row keeps its
// height and place, whatever it says, so nothing moves under the mouse. Buttons
// never take the focus: Space plays, or taps. ─────────────────────────────────
const WIDTH = 372
const keepFocus = (e: ReactMouseEvent) => e.preventDefault()
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

const btn: CSSProperties = {
  background: 'var(--bg-tile)', border: '1px solid var(--border2)', borderRadius: 'var(--radius-sm)', color: 'var(--text-default)',
  fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', height: 28, width: '100%', padding: '0 6px', cursor: 'pointer', minWidth: 0,
  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
}
const amber: CSSProperties = { border: '1px solid var(--accent-amber-strong)', color: 'var(--text-amber)' }
const filled: CSSProperties = { background: 'var(--accent-fill)', border: '1px solid var(--accent-fill)', color: 'var(--text-near-black)', fontWeight: 600 }
const row: CSSProperties = { display: 'grid', gridTemplateColumns: '92px minmax(0,1fr) minmax(0,1fr)', gap: 6, alignItems: 'center' }
const line: CSSProperties = { borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 2 }

function Btn({ children, onClick, off, look, tip }: { children: ReactNode; onClick: () => void; off?: boolean; look?: CSSProperties; tip?: [string, string] }) {
  const b = <button onMouseDown={keepFocus} onClick={onClick} disabled={off} style={{ ...btn, ...look, ...(off ? { opacity: 0.4, cursor: 'default' } : {}) }}>{children}</button>
  return tip ? <Tooltip title={tip[0]} description={tip[1]} placement="right" wrapperStyle={{ display: 'grid', minWidth: 0 }}>{b}</Tooltip> : b
}
const Label = ({ children }: { children: ReactNode }) => <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{children}</span>

/** Back to the file's own bars, asked first (here and in FIX's right-click menu) */
export async function askToReset(): Promise<void> {
  const choice = await confirmDialog({
    title: t`Reset tempo`,
    message: t`Go back to this song's own tempo and bar lines?`,
    detail: t`The bars and tempos kept for this song will be removed.`,
    buttons: [t`Reset`, t`Cancel`],
  })
  if (choice !== 0) return
  cancelTap()
  resetSongTempo()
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
  const unsure = cur?.places.map((_, i) => i).filter(i => !cur.places[i].done) ?? []
  const open = unsure.length
  const spot = fix.spot !== null ? cur?.places[fix.spot] : undefined
  const nth = fix.spot !== null ? unsure.indexOf(fix.spot) + 1 : 0
  const count = fix.choices.length
  const kept = asKept(fix), fixed = kept && fix.tempoOnly
  // not before the places to check are known, or they'd be lost
  const canKeep = !still && (kept || fix.stage === 'marked' || fix.stage === 'all')

  const message = (() => {
    if (nothing) return t`Orfeo can't find a beat here. Tap the tempo yourself, below.`
    if (!cur) return t`Listening to the song…`
    if (tapping) return ses.taps.length ? t`Keep tapping to the end of the striped part. It stops by itself.`
      : perBarTaps ? t`Tap on every 1 you hear. A key on your MIDI keyboard works too.`
      : fix.spot !== null && startsOnOne(cur, fix.spot) ? t`Tap on every beat, starting on a 1. A key on your MIDI keyboard works too.` : t`Tap on every beat you hear. A key on your MIDI keyboard works too.`
    if (fix.note === 'few') return t`Too few taps to go on. Press Tap it with Space to try again.`
    if (spot && !spot.done) return t`Orfeo isn't sure from ${mmss(spot.from)} to ${mmss(spot.to)}. Do the clicks fit the music there?`
    if (fix.note === 'tapped') return t`Your beats are in. Press Play to hear them.`
    if (fix.stage === 'first' && !fix.kept) return t`Listening again, for the parts to check…`
    if (fix.kept && fix.cur === 0 && !open) return t`These are the bars this song has now.`
    if (!kept && matchesFile(cur)) return t`These are the song's own bars: they already fit.`
    if (mostlyUnsure(cur)) return t`This song moves freely, so most of it is striped: Orfeo isn't sure there. Play it, or go from part to part.`
    return open ? t`Orfeo isn't sure of the striped parts. Play the song, or go straight to them.` : t`Orfeo is sure of the whole song. Play it, then keep it.`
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
        maxHeight: `calc(100vh - ${y + 8}px)`, overflowY: 'auto', boxSizing: 'border-box',
        background: 'var(--bg-modal)', border: '1px solid var(--accent-amber-strong)', borderRadius: 'var(--radius-md)', padding: '10px 14px 12px',
        display: 'grid', gap: 6, fontSize: 'var(--text-xs)', color: 'var(--text-default)', cursor: 'grab',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <DragGrip />
        <span style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-amber)' }}>{t`Fix timing`}</span>
      </div>
      <div style={{ height: 24, lineHeight: '24px', fontFamily: 'var(--font-mono)', fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {tapping ? (ses.taps.length ? t`Taps: ${ses.taps.length}` : t`Tap SPACE to the music`)
          : cur ? readBars(cur, Math.round(fixed ? keptBpm ?? bpmOf(cur) : bpmOf(cur)), kept) : '…'}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 6 }}>
        <Btn onClick={playPause} off={tapping}>{playing ? t`❚❚ Pause` : t`▶ Play`}</Btn>
        <Btn onClick={playFromStart} off={still}>{t`From the start`}</Btn>
        <Btn onClick={toggleListenMetronome} off={still} look={ses.listenMetronome !== false ? amber : undefined}>{ses.listenMetronome !== false ? t`Clicks: on` : t`Clicks: off`}</Btn>
      </div>
      <SongStrip places={cur?.places ?? []} spot={fix.spot} duration={duration} off={still} />
      <div aria-live="polite" style={{ height: 34, lineHeight: 1.35, display: 'flex', alignItems: 'center', overflow: 'hidden' }}><span>{message}</span></div>
      <div style={row}>
        <Label>{!open ? t`Unsure parts` : nth ? t`Part ${nth} of ${open}` : t`Unsure parts: ${open}`}</Label>
        <Btn onClick={() => stepPlace(-1)} off={still || !open}>{t`◀ Back`}</Btn>
        <Btn onClick={() => stepPlace(1)} off={still || !open} look={open && !spot ? amber : undefined}>{t`Forward ▶`}</Btn>
      </div>
      <div style={row}>
        <Label>{t`This part`}</Label>
        {tapping ? <>
          <span />
          <Btn onClick={finishPlace} look={amber}>{t`Done`}</Btn>
        </> : <>
          <Btn onClick={placeIsRight} off={still || !spot || spot.done} look={spot && !spot.done ? amber : undefined}>{t`The clicks fit`}</Btn>
          <Btn onClick={tapHere} off={still || !spot} look={spot && !spot.done ? amber : undefined}
            tip={[t`Tap it with Space`, t`Plays this part without clicks. Tap Space on every beat you hear, and the bars follow your taps.`]}>{t`Tap it with Space`}</Btn>
        </>}
      </div>
      <div style={{ ...line, color: 'var(--text-muted)' }}>{t`Clicks wrong in the whole song? Try these:`}</div>
      <div style={row}>
        <Label>{t`Bar lines`}</Label>
        <Btn onClick={() => moveTheOne(-1)} off={still || fixed} tip={[t`1 beat earlier`, t`The high click should fall on the 1. If it comes a beat too late, press this. The speed stays the same.`]}>{t`◀ 1 beat earlier`}</Btn>
        <Btn onClick={() => moveTheOne(1)} off={still || fixed} tip={[t`1 beat later`, t`The high click should fall on the 1. If it comes a beat too early, press this. The speed stays the same.`]}>{t`1 beat later ▶`}</Btn>
      </div>
      <div style={row}>
        <Label>{!cur ? t`Other counts` : t`Count ${fix.cur + 1} of ${Math.max(count, 1)}`}</Label>
        <Btn onClick={() => hearAnother(-1)} off={still || fix.cur === 0} tip={[t`Another count`, t`Other ways to count the song: twice as fast, half as fast, or with more or fewer beats in a bar.`]}>{t`◀ Back`}</Btn>
        <Btn onClick={() => hearAnother(1)} off={still || fix.cur + 1 >= count} tip={[t`Another count`, t`Other ways to count the song: twice as fast, half as fast, or with more or fewer beats in a bar.`]}>{t`Forward ▶`}</Btn>
      </div>
      <div style={{ ...row, gridTemplateColumns: '92px minmax(0,1fr)' }}>
        <Label>{t`Tap tempo`}</Label>
        <Btn onClick={tapInstead} off={tapping} look={nothing ? amber : undefined}
          tip={[t`Tap tempo`, t`For a steady song: starts it again, and you tap Space along with it. Your taps set one tempo for the whole song.`]}>{t`Tap the whole song's tempo`}</Btn>
      </div>
      <div style={{ ...line, display: 'grid', gridTemplateColumns: 'minmax(0,1.7fr) minmax(0,1fr)', gap: 6 }}>
        <Btn onClick={keepFix} off={!canKeep} look={filled} tip={[t`Keep for this song`, t`Orfeo uses these bars whenever you open the song. Your MIDI file isn't changed, and you can go back at any time.`]}>{t`Keep for this song`}</Btn>
        <Btn onClick={cancelTap}>{t`Cancel`}</Btn>
      </div>
      <Btn onClick={() => void askToReset()} off={!fix.kept || tapping}>{t`Undo: back to the file's own bars`}</Btn>
    </div>,
    document.body,
  )
}

// ── The whole song in one strip: striped amber = to check (it blinks
// while it plays), grey = checked ─────────────────────────────────────────────
function SongStrip({ places, spot, duration, off }: { places: Place[]; spot: number | null; duration: number; off: boolean }) {
  const sounding = useStore(s => (s.playbackState === 'playing' ? places.findIndex(p => s.currentTime >= p.from && s.currentTime <= p.to) : -1))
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
        <span key={i} aria-hidden className={i === sounding && !p.done ? 'orfeo-soft-pulse' : undefined} style={{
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
