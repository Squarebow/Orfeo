import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import Tooltip from '../Tooltip'
import { DragGrip } from '../DragGrip'
import { useDragAnywhere } from '../Practice/practiceBar'
import { ContextMenu, ContextMenuItem, ContextMenuDivider, useMenuDismiss } from '../ContextMenu'
import { confirmDialog } from '../../utils/confirmController'
import { useTapTempo } from '../../hooks/useTapTempo'
import { describeCorrection, correctionToSong, formatBarPattern, type TempoSegment } from '../../utils/tempoCorrection'
import { TempoWarning } from './TempoWarning'
import { FixTimingPanel } from './FixTimingPanel'
import { openFixTiming, finishPlace } from '../../utils/fixTimingSession'
import { startCountIn } from '../../utils/countInRunner'
import {
  armTapSession, finishFromPad, shiftPreviewDownbeat, nudgePreview,
  keepTap, tapAgain, cancelTap, resetSongTempo, removeTappedTempo, fmtSongTime,
  editKeptTempo, toggleListenMetronome, setUseFileGrid, keepOriginal, setBarPattern, changeBarsFromHere, repeatHintsNow, tryRepeatHint,
} from '../../utils/tapTempoSession'

const NUDGE_SEC = 0.01
const MENU_WIDTH = 250

// Panel buttons never take keyboard focus — a focused button would also be
// "clicked" by the next Space press (Space is the tap / listen-back key).
const keepFocus = (e: React.MouseEvent) => e.preventDefault()

// ── FIX — red round button beside the BPM box (Settings → Playback & Editing →
// "Fix timing"). A click opens the Fix timing panel (FixTimingPanel.tsx): the
// bars Orfeo found, to hear, change and keep. Right-click lists what's kept for
// this song (each removable), and has Tap Tempo: tap a steady tempo from the
// playhead on Space or any MIDI key, click the button again when done, and a
// panel shows the tempo, where the "1" sits, a fine-tune nudge, and Keep / Tap
// again / Cancel. A small amber dot on the button means something is kept. ───────────────────────────────────────────────
export function TapTempoPad() {
  useTapTempo()
  const enabled = useStore((s) => s.tapTempoPadEnabled)
  const mode = useStore((s) => s.tapTempoMode)
  const midi = useStore((s) => s.midi)
  const noteEditorActive = useStore((s) => s.noteEditorActive)
  const ses = useStore((s) => s.tapSession)
  const playing = useStore((s) => s.playbackState === 'playing')
  const warningsOn = useStore((s) => s.tempoWarningsEnabled)
  const dismissed = useStore((s) => (s.songKey ? !!s.tempoWarningDismissed[s.songKey] : false))
  // in song time: a song opened with its empty bars skipped runs earlier
  const storedCorrection = useStore((s) => (s.songKey ? s.tempoCorrections[s.songKey] : undefined))
  const lead = useStore((s) => s.midi?._leadSec ?? 0)
  const correction = storedCorrection && lead ? correctionToSong(storedCorrection, lead) : storedCorrection
  const saved = describeCorrection(correction)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const padWrapRef = useRef<HTMLDivElement>(null)
  // Panel is portalled to <body> with fixed coords — TopBar clips anything
  // that hangs below it, so an absolutely-positioned child was cut off.
  const [panelPos, setPanelPos] = useState<{ x: number; y: number } | null>(null)
  const sessionOpen = !!ses
  useLayoutEffect(() => {
    if (!sessionOpen) { setPanelPos(null); return }
    const place = () => {
      const r = padWrapRef.current?.getBoundingClientRect()
      if (r) setPanelPos({ x: r.left + r.width / 2, y: r.bottom + 6 })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [sessionOpen])

  useMenuDismiss(!!menu, menuRef, closeMenu)
  const { off, dragProps } = useDragAnywhere('tap-tempo')

  // A session must never outlive its pad (Settings toggle off, Note Editor
  // opened) — Space/MIDI keys would stay captured with no panel on screen
  const padUsable = enabled && !!midi && !noteEditorActive
  useEffect(() => { if (!padUsable && sessionOpen) cancelTap() }, [padUsable, sessionOpen])

  if (!enabled) return null
  const disabled = !midi || noteEditorActive
  const capturing = !!ses && ses.phase !== 'preview'

  const onPadDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || disabled) return
    e.preventDefault()
    if (!ses) openFixTiming()
    else if (capturing) { if (ses.fix) finishPlace(); else finishFromPad() }
  }

  const onReset = async () => {
    setMenu(null)
    const choice = await confirmDialog({
      title: t`Reset tempo`,
      message: t`Go back to this song's own tempo and bar lines?`,
      detail: t`The bars and tempos kept for this song will be removed.`,
      buttons: [t`Reset`, t`Cancel`],
    })
    if (choice === 0) resetSongTempo()
  }

  const seg = ses?.segment ?? null
  const fittedBpm = seg ? (60 / seg.period).toFixed(1) : null
  const btn: React.CSSProperties = {
    background: 'none', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)',
    color: 'var(--text-default)', fontSize: 'var(--text-xs)', padding: '2px 8px', cursor: 'pointer',
  }
  const rowLabel: React.CSSProperties = { color: 'var(--text-muted)', fontSize: 10, minWidth: 70 }
  const activeBtn: React.CSSProperties = { borderColor: 'var(--accent-amber-strong)', color: 'var(--text-amber)' }
  const hint: React.CSSProperties = { color: 'var(--text-faint)', fontSize: 10, whiteSpace: 'normal', textAlign: 'center', maxWidth: 260, lineHeight: 1.4 }

  const savedText = saved.length
    ? t`Kept for this song: ` + saved.map(x => t`${x.bpm.toFixed(1)} bpm from ${fmtSongTime(x.start)}`).join(', ') + '. ' + t`Right-click to adjust or remove.`
    : ''

  const pad = (
    <button
      // re-keyed per tap so the pop replays on every Space / MIDI tap
      key={ses?.taps.length ?? 0}
      className={`app-no-drag${capturing && ses!.taps.length > 0 ? ' orfeo-tap-pulse' : ''}`}
      onMouseDown={onPadDown}
      onContextMenu={(e) => {
        e.preventDefault()
        if (disabled || ses) return
        const r = e.currentTarget.getBoundingClientRect()
        setMenu({ x: Math.max(8, r.left + r.width / 2 - MENU_WIDTH / 2), y: r.bottom + 6 })
      }}
      disabled={disabled}
      aria-label={t`Fix timing`}
      style={{
        position: 'relative',
        width: 24, height: 24, borderRadius: '50%', border: 'none',
        background: 'var(--status-error-fill)', color: '#fff',
        fontFamily: 'var(--font-mono)', fontSize: 8, fontWeight: 700, letterSpacing: '0.02em',
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.4 : 1,
        boxShadow: ses ? '0 0 0 2px var(--accent-amber-strong)' : 'none',
      }}
    >
      {capturing ? ses!.taps.length : t`FIX`}
      {saved.length > 0 && !ses && (
        <span aria-hidden style={{
          position: 'absolute', top: -1, right: -1, width: 8, height: 8, borderRadius: '50%',
          background: 'var(--accent-fill)', border: '1px solid var(--bg-tooltip)',
        }} />
      )}
    </button>
  )

  return (
    <div ref={padWrapRef} style={{ position: 'relative', flexShrink: 0 }}>
      <TempoWarning anchor="pad" />
      {/* No tooltip while a session is open — it would cover the panel */}
      {ses ? pad : (
        <Tooltip
          disabled={!!menu}
          title={t`Fix timing`}
          description={(savedText ? savedText + ' ' : '') + t`Finds the beats and bars of a song whose bar lines don't match the music. Nothing changes until you press Keep.`}
          placement="bottom"
        >
          {pad}
        </Tooltip>
      )}

      {ses?.fix && panelPos && <FixTimingPanel x={panelPos.x} y={panelPos.y} />}
      {ses && !ses.fix && panelPos && createPortal(
        <div
          {...dragProps}
          className="app-no-drag orfeo-modal-glow"
          style={{
            position: 'fixed', top: panelPos.y + off.y, left: panelPos.x + off.x, transform: 'translateX(-50%)',
            background: 'var(--bg-tooltip)', border: '1px solid var(--accent-amber-strong)', borderRadius: 'var(--radius-md)',
            padding: '10px 24px', zIndex: 9400, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center',
            whiteSpace: 'nowrap', fontSize: 'var(--text-xs)', color: 'var(--text-default)', cursor: 'grab',
          }}
        >
          <DragGrip style={{ position: 'absolute', top: 8, left: 8 }} />
          {capturing ? (
            <>
              <span style={{ fontWeight: 600 }}>
                {mode === 'bar' ? t`Tap once per bar, on the 1` : t`Tap on every beat — 1, 2, 3, 4`}
              </span>
              <span style={hint}>
                {t`Space or any MIDI key. Start on a 1, whenever you're ready.`}
              </span>
              <span style={{ fontFamily: 'var(--font-mono)' }}>
                {ses.message ?? t`Taps: ${ses.taps.length}`}
              </span>
              <span style={hint}>{t`Click the red button again when you're done · Esc cancels`}</span>
            </>
          ) : seg && (
            <>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 16, fontWeight: 700, color: 'var(--text-amber)' }}>
                {seg.map && !seg.pattern ? t`Copied bars` : <>{fittedBpm} {t`bpm`} · {seg.pattern ? formatBarPattern(seg) : `${seg.beatsPerBar}/${seg.den}`}</>}
              </span>
              <span style={hint}>
                {seg.map && !seg.pattern ? null : t`From ${fmtSongTime(seg.start)} onward. `}
                {seg.map && !seg.pattern ? t`Bars and tempo copied from: ${ses.copiedFrom ?? t`another version`}. Your song's notes stay exactly as they are.`
                  : ses.insert ? t`Same tempo, new bars. What comes later stays as it is.`
                  : ses.editIndex != null ? t`Adjusting a kept tempo.`
                  : ses.snapped ? t`Lined up with the song's notes.`
                  : t`Couldn't line up with the notes here — using your taps as they are.`}
              </span>

              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button onMouseDown={keepFocus} style={{ ...btn, minWidth: 92 }} onClick={() => { if (playing) useStore.setState({ playbackState: 'paused' }); else if (!startCountIn()) useStore.setState({ playbackState: 'playing' }) }}>
                  {playing ? t`❚❚ Pause` : t`▶ Listen`}
                </button>
                <button onMouseDown={keepFocus} style={{ ...btn, color: ses.listenMetronome !== false ? 'var(--text-amber)' : 'var(--text-muted)' }} onClick={toggleListenMetronome}>
                  {ses.listenMetronome !== false ? t`Metronome: on` : t`Metronome: off`}
                </button>
              </div>

              {ses.fileMatch != null && (
                <>
                  <span style={hint}>
                    {ses.fileMatch === 2 ? t`Your beat lands exactly on every 2nd beat of the file: its bar lines are right, it just counts twice as fast.`
                      : ses.fileMatch === 0.5 ? t`Your beat lands exactly between the file's beats: its bar lines are right, it just counts half as fast.`
                      : t`Your beat matches the file's own beat exactly: its tempo is already right here.`}
                  </span>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span style={rowLabel}>{t`Bar lines`}</span>
                    <button onMouseDown={keepFocus} style={{ ...btn, ...(seg.snap ? activeBtn : {}) }} onClick={() => setUseFileGrid(true)}>{t`Keep the file's`}</button>
                    <button onMouseDown={keepFocus} style={{ ...btn, ...(!seg.snap ? activeBtn : {}) }} onClick={() => setUseFileGrid(false)}>{t`From my taps`}</button>
                  </div>
                </>
              )}

              {seg.map && seg.pattern && <BarPatternField seg={seg} labelStyle={rowLabel} hintStyle={hint} />}
              {!seg.map && <RepeatHintRow seg={seg} buttonStyle={btn} hintStyle={hint} />}

              {seg.map ? (
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={rowLabel}>{t`Clicks`}</span>
                  <button onMouseDown={keepFocus} style={btn} onClick={() => nudgePreview(-NUDGE_SEC)}>{t`◀ 10 ms earlier`}</button>
                  <button onMouseDown={keepFocus} style={btn} onClick={() => nudgePreview(NUDGE_SEC)}>{t`10 ms later ▶`}</button>
                </div>
              ) : seg.snap ? (
                <span style={hint}>{t`Only the tempo number changes. The file's bar lines, time signatures and clicks stay exactly as they are.`}</span>
              ) : (
                <>
                  <BarPatternField seg={seg} labelStyle={rowLabel} hintStyle={hint} />
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span style={rowLabel}>{t`Move the 1`}</span>
                    <button onMouseDown={keepFocus} style={btn} onClick={() => shiftPreviewDownbeat(-1)}>{t`◀ 1 beat earlier`}</button>
                    <button onMouseDown={keepFocus} style={btn} onClick={() => shiftPreviewDownbeat(1)}>{t`1 beat later ▶`}</button>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span style={rowLabel}>{t`Clicks`}</span>
                    <button onMouseDown={keepFocus} style={btn} onClick={() => nudgePreview(-NUDGE_SEC)}>{t`◀ 10 ms earlier`}</button>
                    <button onMouseDown={keepFocus} style={btn} onClick={() => nudgePreview(NUDGE_SEC)}>{t`10 ms later ▶`}</button>
                  </div>
                  <span style={hint}>{t`Listen first, then adjust while it plays: "Move the 1" if the bar lines start on the wrong beat, "Clicks" if the metronome is a hair ahead of or behind the music.`}</span>
                </>
              )}

              <div style={{ display: 'flex', gap: 6 }}>
                <button onMouseDown={keepFocus} style={{ ...btn, borderColor: 'var(--accent-amber-strong)', color: 'var(--text-amber)' }} onClick={keepTap}>{t`Keep for this song`}</button>
                {ses.nearOriginal && (
                  <button onMouseDown={keepFocus} style={btn} onClick={keepOriginal}
                   >{t`Original is fine`}</button>
                )}
                {!seg.map && <button onMouseDown={keepFocus} style={btn} onClick={tapAgain}>{t`Tap again`}</button>}
                <button onMouseDown={keepFocus} style={btn} onClick={cancelTap}>{t`Cancel`}</button>
              </div>
              <span style={hint}>{t`Kept tempos are remembered by Orfeo every time you open this song (your MIDI file isn't changed). Right-click FIX later to adjust or remove them.`}</span>
            </>
          )}
        </div>,
        document.body,
      )}

      {menu && (
        <ContextMenu ref={menuRef} x={menu.x} y={menu.y} minWidth={MENU_WIDTH} ariaLabel={t`Fix timing menu`} className="app-no-drag">
          <div style={{ padding: '6px 14px 4px', fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            {saved.length ? t`Kept for this song` : t`Nothing kept for this song`}
          </div>
          {saved.map((x, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center' }}>
              <div style={{ flex: 1 }}>
                <ContextMenuItem onClick={() => { setMenu(null); if (correction?.segments[i]?.found) openFixTiming(); else editKeptTempo(i) }}>
                  <span style={{ fontFamily: 'var(--font-mono)', flex: 1 }}>{x.bpm.toFixed(1)} {t`bpm from`} {fmtSongTime(x.start)}</span>
                  <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{t`Adjust`}</span>
                </ContextMenuItem>
              </div>
              <button
                onClick={() => { removeTappedTempo(i); if (saved.length <= 1) setMenu(null) }}
                aria-label={t`Remove this tempo`}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '6px 12px', display: 'flex' }}
              >
                <X size={12} />
              </button>
            </div>
          ))}
          <ContextMenuDivider />
          <ContextMenuItem onClick={() => { setMenu(null); armTapSession() }} disabled={!midi || noteEditorActive}>{t`Tap the tempo from here`}</ContextMenuItem>
          <ContextMenuItem onClick={() => { setMenu(null); changeBarsFromHere() }} disabled={!midi || noteEditorActive}>{t`Change bars from here`}</ContextMenuItem>
          {warningsOn && dismissed && (
            <ContextMenuItem onClick={() => { const k = useStore.getState().songKey; if (k) useStore.setState((s) => { const next = { ...s.tempoWarningDismissed }; delete next[k]; return { tempoWarningDismissed: next } }); setMenu(null) }}>{t`Show tempo warning again`}</ContextMenuItem>
          )}
          <ContextMenuItem onClick={onReset} disabled={saved.length === 0} danger>{t`Reset to the file's own tempo`}</ContextMenuItem>
        </ContextMenu>
      )}
    </div>
  )
}

// ── A suggestion, shown only when the music repeats over a length the bars
// can't fit. It may be a riff crossing the bar lines, so it's a button to try. ─
function RepeatHintRow({ seg, buttonStyle, hintStyle }: {
  seg: TempoSegment; buttonStyle: React.CSSProperties; hintStyle: React.CSSProperties
}) {
  const shown = formatBarPattern(seg)
  const found = useMemo(repeatHintsNow, [seg.start, seg.period, seg.anchor, shown])
  if (found.length === 0) return null
  const [first, second] = found
  return (
    <>
      <span style={hintStyle}>
        {second ? t`Beats before the music comes round: ${first.beats} in some parts, ${second.beats} in others. These bars don't fit that.`
          : t`Beats before the music comes round: ${first.beats}. These bars don't fit that.`}
      </span>
      <div style={{ display: 'flex', gap: 6 }}>
        {found.map(hint => {
          const pattern = hint.pattern.join(' ')
          return <button key={hint.beats} onMouseDown={keepFocus} style={buttonStyle} onClick={() => tryRepeatHint(hint)}>{t`Try ${pattern}`}</button>
        })}
      </div>
    </>
  )
}

// ── Bar lengths from this tempo on: one number, or a repeating pattern such as
// 3 3 3 4. Enter applies it and hands Space back for listening. ──────────────
function BarPatternField({ seg, labelStyle, hintStyle }: {
  seg: TempoSegment; labelStyle: React.CSSProperties; hintStyle: React.CSSProperties
}) {
  const shown = formatBarPattern(seg)
  const [draft, setDraft] = useState<string | null>(null)
  const [bad, setBad] = useState(false)
  const apply = () => {
    if (draft === null) return
    if (setBarPattern(draft)) { setDraft(null); setBad(false) } else setBad(true)
  }
  return (
    <>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <span style={labelStyle}>{t`Beats in a bar`}</span>
        <input
          aria-label={t`Beats in a bar`}
          value={draft ?? shown}
          onChange={e => { setDraft(e.currentTarget.value); setBad(false) }}
          onBlur={apply}
          onKeyDown={e => {
            e.stopPropagation()
            if (e.key === 'Enter') { apply(); e.currentTarget.blur() }
            else if (e.key === 'Escape') { setDraft(null); setBad(false); e.currentTarget.blur() }
          }}
          style={{
            width: 150, padding: '3px 6px', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)',
            background: 'var(--bg-tile)', color: 'var(--text-default)', borderRadius: 'var(--radius-sm)', outline: 'none',
            border: `1px solid ${bad ? 'var(--text-amber)' : 'var(--border)'}`,
          }}
        />
      </div>
      <span style={hintStyle}>
        {bad ? t`Use numbers from 1 to 32, like 4 or 3 3 3 4.`
          : t`One number, or a pattern that repeats, like 3 3 3 4. Press Enter to hear it.`}
      </span>
    </>
  )
}
