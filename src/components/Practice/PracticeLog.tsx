import { useEffect, type CSSProperties } from 'react'
import { Download, X } from 'lucide-react'
import { UNDER_HEADER, popTitle, useDragAnywhere, featLabel } from './practiceBar'
import Tooltip from '../Tooltip'
import { DragGrip } from '../DragGrip'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { usePractice } from '../../practice/practiceMode'
import { useSession, practiseBars, currentSession, toggleCard } from '../../practice/session'
import { cachedHistory, allTakes } from '../../practice/history'
import { takesCsv } from '../../practice/words'
import { openReview, closeReview, reviewableTakes } from '../../practice/review'
import { useReview } from '../../practice/reviewState'
import { ProgressTab, openProgress, closeProgress, useProgress } from './PracticeProgress'
import { ReviewTab } from './PracticeReview'

// ── The practice log: one window, three pages (19. 12., the user; it was three
// windows of their own before). Log: a few words on how it went. Review: how each
// note went, on the piano roll. Progress: day by day. Opened from PRACTICE LOG in
// the header (it never pops up by itself) and closed when you play again. The tabs
// and × keep their place whichever page shows. ──

type Tab = 'log' | 'review' | 'progress'

/** Which page is showing, if any */
function useLogTab(): Tab | null {
  const review = useReview(s => s.open)
  const progress = useProgress(s => s.open)
  const card = useSession(s => s.cardOpen && !!s.card)
  const active = usePractice(s => s.active)
  const playing = useStore(s => s.playbackState === 'playing')
  if (!active) return null
  if (review) return 'review'   // plays its own passages: it stays
  if (playing) return null
  return progress ? 'progress' : card ? 'log' : null
}
export const useLogOpen = (): boolean => useLogTab() !== null

/** The window closed, whichever page was showing */
export function closePracticeLog(): void {
  useSession.setState({ returnToLog: false, cardOpen: false, cardNew: false })
  closeReview()
  closeProgress(false)
  useSession.setState({ returnToLog: false, cardOpen: false })
}
/** PRACTICE LOG in the header */
export function togglePracticeLog(): void {
  if (useReview.getState().open || useProgress.getState().open || useSession.getState().cardOpen) closePracticeLog()
  else toggleCard(true)
}

function show(tab: Tab): void {
  const s = useSession.getState()
  if (tab === 'review') { openReview(s.card?.take, s.card?.focus?.from); return }
  if (tab === 'progress') { openProgress(); return }
  useSession.setState({ returnToLog: false })
  closeReview()
  closeProgress(false)
  toggleCard(true)
}

async function saveNumbers(): Promise<void> {
  const { song } = currentSession()
  if (!song) return
  const takes = allTakes(cachedHistory(song))
  if (!takes.length) return
  const base = song.replace(/\\/g, '/').split('/').pop()!.replace(/\.midi?$/i, '')
  await window.electronAPI?.practiceSaveCsv?.(`${base} - ${t`practice`}.csv`, takesCsv(takes))
}

const tabBtn = (on: boolean, disabled: boolean): CSSProperties => ({
  height: 24, padding: '0 12px', border: 'none', borderRadius: 4, fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600,
  letterSpacing: '0.06em', textTransform: 'uppercase', whiteSpace: 'nowrap', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.4 : 1,
  background: on ? 'var(--bg-panel2)' : 'transparent', color: on ? 'var(--text-amber)' : 'var(--text-dim)',
})

// ── Log: what went well, one thing worth another go (with a button that loops those
// bars). Never a grade. Switched off in Settings › Practice mode. ──
function LogTab() {
  const card = useSession(s => s.card)
  if (!card) return null
  const f = card.focus
  const goOver = () => { if (!f) return; const at = practiseBars(f.from, f.to); if (at !== null) useStore.setState({ currentTime: at }) }   // stopped: moving the playhead is all a seek is
  return (
    <>
      <div style={{ display: 'grid', rowGap: 4, fontSize: 13, lineHeight: 1.45 }}>
        {card.lines.map((l, i) => <p key={i} style={{ margin: 0 }}>{l}</p>)}
      </div>
      {f && (
        <div>
          <button onClick={goOver} style={{
            height: 26, padding: '0 12px', borderRadius: 4, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600,
            letterSpacing: '0.06em', textTransform: 'uppercase', background: 'var(--accent-amber-subtle)', border: '1px solid var(--accent-amber-strong)', color: 'var(--text-amber)',
          }}>{f.from === f.to ? t`Practise bar ${f.from}` : t`Practise bars ${f.from}–${f.to}`}</button>
        </div>
      )}
    </>
  )
}

export default function PracticeLog() {
  const tab = useLogTab()
  const hasLog = useSession(s => s.hasLog || !!s.card)
  const sample = useProgress(s => s.sample)
  const { off, dragProps } = useDragAnywhere('practice-log')

  // Esc closes it (the review has its own keys: PracticeReview)
  useEffect(() => {
    if (!tab || tab === 'review') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[role="menu"], [aria-modal="true"]')) return
      e.preventDefault(); e.stopImmediatePropagation()
      closePracticeLog()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [tab])

  if (!tab) return null
  const canSave = !!currentSession().song && !!window.electronAPI?.practiceSaveCsv && allTakes(cachedHistory(currentSession().song!)).length > 0
  const tabs: [Tab, string, string, boolean][] = [
    ['log', t`Log`, t`A few words on how it went.`, hasLog],
    ['review', t`Review`, t`See how each note went, on the piano roll, bar by bar.`, reviewableTakes().length > 0],
    ['progress', t`Progress`, t`How this song has come along, day by day.`, true],
  ]

  return (
    <div {...dragProps} className="app-no-drag orfeo-modal-glow" role="dialog" aria-label={t`Practice log`} data-practice-log={tab} style={{
      position: 'fixed', top: UNDER_HEADER + off.y, left: `calc(50% + ${off.x}px)`, transform: 'translateX(-50%)', zIndex: 950, cursor: 'grab',
      width: 'min(640px, calc(100vw - 32px))', boxSizing: 'border-box', padding: '10px 14px 14px 12px', borderRadius: 'var(--radius-md)',
      background: 'var(--bg-tooltip)', border: '1px solid var(--accent-amber-strong)',
      fontFamily: 'var(--font-ui)', color: 'var(--text-default)', display: 'grid', rowGap: 12,
      '--_modal-shadow': 'var(--elevation-popover)',
    } as CSSProperties}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', alignItems: 'center', gap: 8 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <DragGrip />
          <span style={{ ...featLabel, ...popTitle }}>{t`Practice log`}</span>
          {sample && <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>made up (Dev Tools)</span>}
        </span>
        <div role="tablist" style={{ display: 'flex', gap: 2, padding: 2, background: 'var(--bg-tile)', borderRadius: 6 }}>
          {tabs.map(([id, label, tip, can]) => (
            <Tooltip key={id} title={label} description={tip}>
              <button role="tab" aria-selected={tab === id} disabled={!can} onClick={() => { if (tab !== id) show(id) }} style={tabBtn(tab === id, !can)}>{label}</button>
            </Tooltip>
          ))}
        </div>
        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10 }}>
          {canSave && (
            <Tooltip title={t`Save`} description={t`Your practice numbers for this song, as a table (CSV).`}>
              <button onClick={() => { void saveNumbers() }} style={{
                display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--text-muted)',
              }}
                onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)' }}
                onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)' }}>
                {t`Save`}<Download size={13} strokeWidth={1.75} />
              </button>
            </Tooltip>
          )}
          <button onClick={closePracticeLog} aria-label={t`Close`} style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}><X size={14} /></button>
        </span>
      </div>
      {tab === 'log' ? <LogTab /> : tab === 'review' ? <ReviewTab onClose={closePracticeLog} /> : <ProgressTab />}
    </div>
  )
}
