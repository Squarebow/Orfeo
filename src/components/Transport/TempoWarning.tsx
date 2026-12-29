import { useCallback, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import Tooltip from '../Tooltip'
import { DragGrip } from '../DragGrip'
import { useDragAnywhere } from '../Practice/practiceBar'
import { useMenuDismiss } from '../ContextMenu'
import { warningVisible } from '../../utils/tempoWarningRules'
import { fmtSongTime } from '../../utils/tapTempoSession'
import { openFixTiming } from '../../utils/fixTimingSession'
import type { TrustResult } from '../../utils/tempoTrust'

// ── Tempo warning (Settings → Playback & Editing → Tempo warnings) — a
// pulsing amber dot (centred under the FIX button when it's on, else on
// the Key/Transpose box's corner) when the open song's bar lines and
// metronome miss its steady beat (utils/tempoTrust.ts). Click → what's off,
// "Fix timing", or "It's fine, don't warn me for this song". ─────

export function warningText(r: TrustResult, tapped = false): string {
  if (r.free) return t`This song was recorded without following any bars, so its bar lines, tempo and metronome don't fit the music. Fix timing can find the bars.`
  const where = r.throughout ? t`through most of the song` : t`from ${fmtSongTime(r.from ?? 0)} onward`
  // the notes can't tell "right speed, shifted" from "double/half speed" — say so
  if (r.shifted) return t`The bar lines and metronome clicks sit off the played notes ${where}. The tempo may be right, or counted at double or half speed. Listen with the clicks to check.`
  const base = t`The bar lines and metronome drift off the music's beat ${where}.`
  if (!r.hintBpm) return base + ' ' + t`Check by ear.`
  return base + ' ' + (tapped
    ? t`The beat sounds closer to about ${r.hintBpm} than your tapped ${r.fileBpm} — check by ear.`
    : t`The beat sounds closer to about ${r.hintBpm} than the file's ${r.fileBpm} — check by ear.`)
}

export function TempoWarning({ anchor }: { anchor: 'pad' | 'key' }) {
  const padOn = useStore((s) => s.tapTempoPadEnabled)
  const trust = useStore((s) => s.currentTrust)
  const key = useStore((s) => s.songKey)
  const visible = useStore((s) => warningVisible(s, s.songKey))
  const tapping = useStore((s) => !!s.tapSession)
  const hasMidi = useStore((s) => !!s.midi)
  const noteEditorActive = useStore((s) => s.noteEditorActive)
  const [panel, setPanel] = useState<{ x: number; y: number } | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  // the outside-click that closes the panel also lands on the light — don't
  // let that same click reopen it
  const closedAt = useRef(0)
  const close = useCallback(() => { closedAt.current = performance.now(); setPanel(null) }, [])
  useMenuDismiss(!!panel, panelRef, close)
  const { off, dragProps } = useDragAnywhere('tempo-warning')

  if ((anchor === 'pad') !== padOn) return null
  if (!visible || !hasMidi || !trust?.flagged || tapping || !key) return null

  const fix = () => {
    close()
    openFixTiming()
  }
  const btn: React.CSSProperties = {
    background: 'none', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)',
    color: 'var(--text-default)', fontSize: 'var(--text-xs)', padding: '3px 8px', cursor: 'pointer',
  }
  const keepFocus = (e: React.MouseEvent) => e.preventDefault()

  return (
    <>
      {/* Absolutely positioned — no layout width (the left top-bar group has no
          spare room at 1366 px): centred under the red button, or on the
          Key/Transpose box's corner when the pad is off */}
      <Tooltip title={t`Tempo looks off`} description={t`The bar lines don't match the music's beat. Click for details.`} placement="bottom" disabled={!!panel}
        wrapperStyle={anchor === 'pad'
          // 7 px below the circle (the top-bar row has room for it, see TopBar)
          ? { position: 'absolute', top: 'calc(100% + 7px)', left: '50%', transform: 'translateX(-50%)', zIndex: 1 }
          : { position: 'absolute', top: -4, right: 0, zIndex: 1 }}>
        <button
          className="app-no-drag"
          aria-label={t`Tempo looks off`}
          onClick={(e) => {
            if (panel || performance.now() - closedAt.current < 250) return
            const r = e.currentTarget.getBoundingClientRect()
            setPanel({ x: r.left + r.width / 2, y: r.bottom + 8 })
          }}
          style={{ background: 'none', border: 'none', padding: anchor === 'pad' ? '0 4px' : 4, cursor: 'pointer', display: 'flex' }}
        >
          <span className="orfeo-warn-pulse" style={{ width: anchor === 'pad' ? 7 : 9, height: anchor === 'pad' ? 7 : 9, borderRadius: '50%', background: 'var(--accent-mark)' }} />
        </button>
      </Tooltip>
      {panel && createPortal(
        <div
          {...dragProps}
          ref={panelRef}
          className="app-no-drag orfeo-modal-glow"
          role="dialog"
          aria-label={t`Tempo looks off`}
          style={{
            position: 'fixed', top: panel.y + off.y, left: panel.x + off.x, transform: 'translateX(-50%)', zIndex: 9400, width: 300,
            background: 'var(--bg-tooltip)', border: '1px solid var(--accent-amber-strong)', borderRadius: 'var(--radius-md)',
            padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 'var(--text-xs)', color: 'var(--text-default)', cursor: 'grab',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <DragGrip />
            <span style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-amber)' }}>{t`Tempo looks off`}</span>
          </div>
          <span style={{ lineHeight: 1.45 }}>{warningText(trust)}</span>
          <span style={{ color: 'var(--text-faint)', fontSize: 10, lineHeight: 1.4 }}>{t`Fix timing shows the bars Orfeo hears, for you to listen to and keep. Your MIDI file isn't changed.`}</span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button onMouseDown={keepFocus} disabled={noteEditorActive}
              style={{ ...btn, borderColor: 'var(--accent-amber-strong)', color: 'var(--text-amber)', opacity: noteEditorActive ? 0.4 : 1, cursor: noteEditorActive ? 'default' : 'pointer' }} onClick={fix}>{t`Fix timing`}</button>
            <button onMouseDown={keepFocus} style={btn} onClick={() => { useStore.getState().dismissTempoWarning(key); close() }}>{t`It's fine, don't warn me for this song`}</button>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

// ── Library row mark — same verdict, read from the background scan's cache ──
export function TempoWarningDot({ path, onHoverChange }: { path: string; onHoverChange?: (hovering: boolean) => void }) {
  const show = useStore((s) => warningVisible(s, s.libraryTrustIndex[path]?.songKey))
  if (!show) return null
  return (
    <Tooltip title={t`Tempo looks off`} description={t`Open it and press FIX beside the tempo to correct its bar lines and metronome.`} placement="right">
      <span
        aria-label={t`Tempo looks off`}
        // hide the row's own "Right-click for options" tooltip while over the dot
        onMouseEnter={() => onHoverChange?.(true)}
        onMouseLeave={() => onHoverChange?.(false)}
        style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent-mark)', flexShrink: 0, display: 'inline-block' }}
      />
    </Tooltip>
  )
}
