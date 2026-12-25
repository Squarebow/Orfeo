import { useEffect, type CSSProperties } from 'react'
import { ChevronLeft, ChevronRight, Play, Square } from 'lucide-react'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { whenText } from '../../practice/progress'
import Tooltip from '../Tooltip'
import { useReview, type ReviewUnit, type ReviewHear } from '../../practice/reviewState'
import { stepPassage, setUnit, hearAs, togglePassage, showTake, reviewMarks, countMarks, REVIEW_COLORS, type MarkKind } from '../../practice/review'
import { shownMark } from '../../theme/noteShades'
import type { TakeRecord } from '../../practice/take'

// ── The practice review (stage 5): the Review page of the Session panel ──────────
// Which bars you're looking at and how they went (a mark of its own shape per
// kind, with how many), moving on a bar or a screenful at a time, the passage
// going round with your notes, the part as written or both, and which take.
// ← → move, Space plays or stops the passage, Esc closes.

const segWrap: CSSProperties = { display: 'flex', gap: 2, padding: 2, background: 'var(--bg-tile)', borderRadius: 6 }
const seg = (active: boolean): CSSProperties => ({
  height: 22, padding: '0 8px', border: 'none', borderRadius: 4, cursor: 'pointer',
  fontFamily: 'var(--font-ui)', fontSize: 10, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', whiteSpace: 'nowrap',
  background: active ? 'var(--bg-panel2)' : 'transparent', color: active ? 'var(--text-amber)' : 'var(--text-dim)',
})
const iconBtn: CSSProperties = { background: 'none', border: 'none', padding: 3, cursor: 'pointer', color: 'var(--text-default)', display: 'flex', borderRadius: 4 }

// The same shapes as on the piano roll
function Glyph({ kind }: { kind: MarkKind }) {
  const c = shownMark(REVIEW_COLORS[kind])
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden style={{ flexShrink: 0 }}>
      {kind === 'fine' && <circle cx="6" cy="6" r="4.5" fill={c} />}
      {kind === 'early' && <><line x1="6" y1="1" x2="6" y2="4" stroke={c} strokeWidth="2" /><circle cx="6" cy="8" r="3.2" fill="none" stroke={c} strokeWidth="1.8" /></>}
      {kind === 'late' && <><line x1="6" y1="8" x2="6" y2="11" stroke={c} strokeWidth="2" /><circle cx="6" cy="4" r="3.2" fill="none" stroke={c} strokeWidth="1.8" /></>}
      {kind === 'missed' && <path d="M2 2 L10 10 M10 2 L2 10" stroke={c} strokeWidth="2" />}
      {kind === 'extra' && <path d="M6 1 L11 6 L6 11 L1 6 Z" fill={c} />}
    </svg>
  )
}

function takeLabel(k: TakeRecord): string {
  const way = k.way === 'wait' ? t`Wait for me` : k.way === 'perform' ? t`Spotlight` : t`Play along`
  const hand = k.hand === 'L' ? t`Left hand` : k.hand === 'R' ? t`Right hand` : t`Both hands`
  const bars = k.toBar - k.fromBar + 1
  return `${whenText(k.at)} · ${way} · ${hand} · ${k.speed}% · ${bars === 1 ? t`1 bar` : t`${bars} bars`}`
}

export function ReviewTab({ onClose }: { onClose: () => void }) {
  const { open, takes, idx, unit, from, to, hear, playing } = useReview()
  useStore(s => s.barStarts)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      const act = e.key === 'ArrowLeft' ? () => stepPassage(-1) : e.key === 'ArrowRight' ? () => stepPassage(1)
        : e.key === ' ' ? togglePassage : e.key === 'Escape' ? onClose : null
      if (!act) return
      e.preventDefault(); e.stopImmediatePropagation()
      act()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onClose])

  if (!open) return null
  const take = takes[idx]
  const s = useStore.getState()
  const start = s.barStarts[from - 1] ?? 0
  const end = to < s.barStarts.length ? s.barStarts[to] : s.midi?.duration ?? 0
  const c = countMarks(reviewMarks(), start, end)
  const kinds: [MarkKind, string, string][] = [
    ['fine', t`On time`, t`The right note, right with the beat.`],
    ['early', t`Early`, t`The right note, a little before its time.`],
    ['late', t`Late`, t`The right note, a little after its time.`],
    ['missed', t`Missed`, t`In the score, not played.`],
    ['extra', t`Extra notes`, t`Played, not in the score.`],
  ]
  const units: [ReviewUnit, string, string][] = [['bar', t`Bar`, t`Move a bar at a time.`], ['screen', t`Screen`, t`Move a screenful of bars at a time.`]]
  const hears: [ReviewHear, string, string][] = [
    ['mine', t`Played`, t`Hear your own notes, as you played them.`],
    ['written', t`Score`, t`Hear the part as it's written.`],
    ['both', t`Both`, t`Hear the two together.`],
  ]
  const atStart = take && from <= take.fromBar, atEnd = take && to >= take.toBar

  return (
    <div role="region" aria-label={t`Review`} style={{ display: 'grid', rowGap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Tooltip title={t`Back`} description={t`The bars before (←).`} oneLine>
            <button style={{ ...iconBtn, opacity: atStart ? 0.35 : 1 }} disabled={!!atStart} onClick={() => stepPassage(-1)} aria-label={t`Back`}><ChevronLeft size={16} /></button>
          </Tooltip>
          <span style={{ fontSize: 13, fontWeight: 600, minWidth: 92, textAlign: 'center', whiteSpace: 'nowrap' }}>{from === to ? t`Bar ${from}` : t`Bars ${from}–${to}`}</span>
          <Tooltip title={t`On`} description={t`The bars after (→).`} oneLine>
            <button style={{ ...iconBtn, opacity: atEnd ? 0.35 : 1 }} disabled={!!atEnd} onClick={() => stepPassage(1)} aria-label={t`On`}><ChevronRight size={16} /></button>
          </Tooltip>
        </div>
        <div style={segWrap}>
          {units.map(([u, label, tip]) => <Tooltip key={u} title={label} description={tip}><button style={seg(unit === u)} onClick={() => setUnit(u)}>{label}</button></Tooltip>)}
        </div>
        <Tooltip title={playing ? t`Stop` : t`Play these bars`} description={t`The bars go round and round until you stop them (Space).`}>
          <button onClick={togglePassage} aria-label={playing ? t`Stop` : t`Play these bars`} style={{
            ...iconBtn, width: 26, height: 26, justifyContent: 'center', alignItems: 'center', padding: 0, borderRadius: 13,
            background: 'var(--accent-fill)', color: 'var(--text-on-fill)',
          }}>{playing ? <Square size={11} fill="currentColor" /> : <Play size={13} fill="currentColor" style={{ marginLeft: 2 }} />}</button>
        </Tooltip>
        <div style={segWrap}>
          {hears.map(([h, label, tip]) => <Tooltip key={h} title={label} description={tip}><button style={seg(hear === h)} onClick={() => hearAs(h)}>{label}</button></Tooltip>)}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', fontSize: 12 }}>
        {kinds.map(([k, label, tip]) => (
          <Tooltip key={k} title={label} description={tip}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, opacity: c[k] ? 1 : 0.45, whiteSpace: 'nowrap' }}>
            <Glyph kind={k} />{label}<span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-active)' }}>{c[k]}</span>
          </span></Tooltip>
        ))}
      </div>

      {take && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-muted)' }}>
          <Tooltip title={t`An earlier time`} oneLine>
            <button style={{ ...iconBtn, color: 'var(--text-muted)', opacity: idx > 0 ? 1 : 0.35 }} disabled={idx === 0} onClick={() => showTake(idx - 1)} aria-label={t`An earlier time`}><ChevronLeft size={13} /></button>
          </Tooltip>
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{takeLabel(take)}</span>
          <Tooltip title={t`A later time`} oneLine>
            <button style={{ ...iconBtn, color: 'var(--text-muted)', opacity: idx < takes.length - 1 ? 1 : 0.35 }} disabled={idx >= takes.length - 1} onClick={() => showTake(idx + 1)} aria-label={t`A later time`}><ChevronRight size={13} /></button>
          </Tooltip>
          <span style={{ fontFamily: 'var(--font-mono)', marginLeft: 4 }}>{idx + 1} / {takes.length}</span>
        </div>
      )}
    </div>
  )
}
