import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useStore, libraryRestored } from '../../store'
import { useMidiSettings } from '../../store/midiSettings'
import { usePractice } from '../../practice/practiceMode'
import { useDragAnywhere } from '../Practice/practiceBar'
import { t } from '../../utils/i18n'
import { whatsNewDue, whatsNewEntries, releaseUrl, type WhatsNewEntry } from '../../utils/whatsNew'

// ── "What's new" after an update (utils/whatsNew.ts): a card once per new x.y,
// in the look of the tour's welcome card, with three features and where to find
// them. Enter/Esc/× / Got it close it and mark this x.y as seen; nothing behind
// it can be clicked or played while it is open. ──────────────────────────────

// at full brightness this font's normal weight looks bold: between the title's colour and the path's
const SOFT = 'color-mix(in srgb, var(--text-default) 45%, var(--text-muted))'

function WhatsNewCard({ entry }: { entry: WhatsNewEntry }) {
  const { off, dragProps } = useDragAnywhere('whats-new')
  const close = () => useStore.getState().closeWhatsNew()

  // The keyboard belongs to the card; Esc and Enter close it, but a focused
  // button's Enter/Space and Tab keep working as usual.
  useEffect(() => {
    const onCardButton = (target: EventTarget | null) => {
      const el = target as Element | null
      const btn = el?.closest?.('button')
      return !!btn && !!btn.closest?.('[data-whats-new]')
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') return
      const button = onCardButton(e.target)
      if (button && (e.key === 'Enter' || e.key === ' ')) return
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation()
        if (!e.repeat) close()
        return
      }
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Tab') return
      const button = onCardButton(e.target)
      if (button && (e.key === 'Enter' || e.key === ' ')) return
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKeyUp, true)
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKeyUp, true) }
  }, [])

  const badge = (kind: 'new' | 'improved'): React.CSSProperties => ({
    justifySelf: 'start', padding: '3px 6px', borderRadius: 4, fontSize: 10, fontWeight: 700,
    lineHeight: 1.2, textTransform: 'uppercase', whiteSpace: 'nowrap',
    ...(kind === 'new'
      ? { background: 'var(--accent-fill)', color: 'var(--text-on-amber)' }
      : { border: '1px solid var(--accent-amber-strong)', color: 'var(--text-amber)' }),
  })
  const pathText: React.CSSProperties = { marginTop: 3, fontSize: 'var(--text-sm)', fontWeight: 400, color: 'var(--text-muted)' }
  const pathButton: React.CSSProperties = {
    ...pathText, border: 'none', background: 'none', padding: 0, marginLeft: 0, textAlign: 'left',
    cursor: 'pointer', fontFamily: 'var(--font-ui)', display: 'block',
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={t`What's new in Orfeo ${entry.version}`} className="app-no-drag"
      style={{ position: 'fixed', inset: 0, zIndex: 99990, background: 'rgba(0,0,0,0.6)' }}>
      <div {...dragProps} data-whats-new className="orfeo-modal-glow"
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation() }}
        onKeyUp={e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation() }}
        style={{
          position: 'fixed', left: `calc(50% + ${off.x}px)`, top: `calc(50% + ${off.y}px)`, transform: 'translate(-50%, -50%)',
          width: 640, maxWidth: 'calc(100vw - 16px)', maxHeight: 'calc(100vh - 16px)', overflowY: 'auto', boxSizing: 'border-box',
          padding: '28px 32px 16px', background: 'var(--bg-modal)', border: '1px solid var(--accent-amber-strong)',
          borderRadius: 'var(--radius-md)', fontFamily: 'var(--font-ui)', cursor: 'grab',
          '--_modal-shadow': 'var(--elevation-popover)',
        } as React.CSSProperties}>
        <button onClick={close} aria-label={t`Close`}
          style={{ position: 'absolute', top: 10, right: 10, display: 'flex', background: 'none', border: 'none', padding: 4, cursor: 'pointer', color: 'var(--text-muted)' }}
          onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)' }}
          onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)' }}>
          <X size={14} />
        </button>
        <div style={{ fontSize: 24, fontWeight: 600, color: 'var(--text-amber)', textAlign: 'center', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          {t`What's new in Orfeo ${entry.version}`}
        </div>
        <div style={{ marginTop: 22, display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', columnGap: 12, rowGap: 18, alignItems: 'start' }}>
          {entry.features.map((f, i) => (
            <div key={i} style={{ display: 'contents' }}>
              <span style={badge(f.kind)}>{f.kind === 'new' ? t`New` : t`Improved`}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 'var(--text-lg)', fontWeight: 600, color: 'var(--text-default)' }}>{f.title}</div>
                <div style={{ marginTop: 2, fontSize: 'var(--text-base)', fontWeight: 400, color: SOFT, lineHeight: 1.45 }}>{f.text}</div>
                {f.open ? (
                  <button style={pathButton}
                    onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)' }}
                    onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)' }}
                    onFocus={e => { e.currentTarget.style.color = 'var(--text-amber)' }}
                    onBlur={e => { e.currentTarget.style.color = 'var(--text-muted)' }}
                    onClick={() => {
                      const s = useStore.getState()
                      s.closeWhatsNew()
                      s.openSettingsWindow(f.open!.group, f.open!.tab)
                    }}>
                    {f.path.join(' › ')}
                  </button>
                ) : (
                  <div style={pathText}>{f.path.join(' › ')}</div>
                )}
              </div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 22, paddingTop: 12, borderTop: '1px solid var(--border)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', gap: 12 }}>
          <button onClick={() => { void window.electronAPI.openExternal(releaseUrl(__APP_VERSION__)) }}
            style={{ justifySelf: 'start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text-muted)',
              fontSize: 'var(--text-sm)', fontFamily: 'var(--font-ui)', textAlign: 'left', textDecoration: 'underline', textUnderlineOffset: 2 }}
            onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)' }}
            onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)' }}>
            {t`See everything that's new`}
          </button>
          <button onClick={close} style={{
            height: 26, padding: '0 12px', borderRadius: 4, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600,
            letterSpacing: '0.06em', textTransform: 'uppercase', background: 'var(--accent-amber-subtle)', border: '1px solid var(--accent-amber-strong)', color: 'var(--text-amber)',
          }}>{t`Got it`}</button>
        </div>
      </div>
    </div>
  )
}

// ── When the card opens on its own: after the settings are back, once this
// launch, with no tour running, Settings or the keyboard-range pop-up closed,
// practice mode off and nothing playing; 900 ms later it checks all of that again.
export default function WhatsNew() {
  const open = useStore(s => s.whatsNewOpen)
  const seen = useStore(s => s.whatsNewSeen)
  const shown = useStore(s => s.whatsNewShown)
  const tourActive = useStore(s => s.tourActive)
  const playing = useStore(s => s.playbackState === 'playing')
  const settingsOpen = useStore(s => s.settingsWindowOpen)
  const ranging = useMidiSettings(s => !!s.rangePrompt)
  const practising = usePractice(s => s.active)
  const [restored, setRestored] = useState(false)
  useEffect(() => { void libraryRestored.then(() => setRestored(true)) }, [])

  useEffect(() => {
    if (!restored || shown || open || tourActive || settingsOpen || ranging || practising || playing) return
    if (!whatsNewDue(__APP_VERSION__, seen, whatsNewEntries())) return
    const id = setTimeout(() => {
      const s = useStore.getState()
      if (s.whatsNewShown || s.whatsNewOpen || s.tourActive || s.settingsWindowOpen ||
        useMidiSettings.getState().rangePrompt || usePractice.getState().active || s.playbackState === 'playing') return
      const due = whatsNewDue(__APP_VERSION__, s.whatsNewSeen, whatsNewEntries())
      if (due) s.openWhatsNew(due, false)
    }, 900)
    return () => clearTimeout(id)
  }, [restored, shown, open, seen, tourActive, settingsOpen, ranging, practising, playing])

  return open ? <WhatsNewCard entry={open.entry} /> : null
}
