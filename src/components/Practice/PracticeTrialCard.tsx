import { X, GripHorizontal } from 'lucide-react'
import { useMemo } from 'react'
import { UNDER_HEADER, useDragAnywhere, AMBER } from './practiceBar'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { usePractice, setTrialCard, prepareFromPractice, leavePractice } from '../../practice/practiceMode'
import { trialReport } from '../../practice/trialReport'
import { cardCaps, cardText, cardNote, cardSection, btnMain, btnLink } from '../LessonArranger/cardStyles'

// ── Why it isn't a lesson yet (the header's NOT A LESSON tag) ───────────────
// Opened when you stop after trying a song as it is, and from the header's
// "Why not a lesson?": what the song is as a lesson sees it, what that holds
// back (one hand alone, the score, the practice log), what the Lesson check
// found, and the next step with its button. Dragged anywhere but its buttons.

export default function PracticeTrialCard() {
  const open = usePractice(s => s.trialCard && s.trial && s.active)
  const playing = useStore(s => s.playbackState === 'playing')
  const midi = useStore(s => s.midi)
  const { off, dragProps } = useDragAnywhere('trial-card')
  const report = useMemo(() => (open ? trialReport() : null), [open, midi])   // eslint-disable-line react-hooks/exhaustive-deps
  if (!open || playing || !report) return null
  const close = () => setTrialCard(false)
  const doIt = () => {
    prepareFromPractice()
  }
  return (
    <div {...dragProps} className="app-no-drag orfeo-modal-glow" role="dialog" aria-label={t`Not a lesson yet`} style={{
      position: 'fixed', top: UNDER_HEADER + off.y, left: `calc(50% + ${off.x}px)`, transform: 'translateX(-50%)', zIndex: 950, cursor: 'grab',
      width: 'min(540px, calc(100vw - 32px))', boxSizing: 'border-box', padding: '14px 16px 14px 18px', borderRadius: 'var(--radius-md)',
      background: 'var(--bg-tooltip)', border: '1px solid var(--accent-amber-strong)', fontFamily: 'var(--font-ui)', color: 'var(--text-default)',
      '--_modal-shadow': 'var(--elevation-popover)',
    } as React.CSSProperties}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, ...cardCaps, color: AMBER }}>
          <GripHorizontal size={13} color="var(--text-muted)" />{t`Not a lesson yet`}
        </span>
        <button onClick={close} aria-label={t`Close`} style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}><X size={14} /></button>
      </div>
      {/* one size throughout (17. 12., the user); the why in capitals on top */}
      <div style={{ display: 'grid', rowGap: 10 }}>
        <p style={{ margin: 0, ...cardText, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.03em', color: 'var(--text-bright)' }}>{report.why}</p>
        <p style={{ margin: 0, ...cardNote }}>{t`So for now it plays with both hands only, without the score, and your playing isn't kept for the practice log or your progress.`}</p>
        {report.found.length > 0 && (
          <div>
            <div style={{ ...cardSection, marginTop: 0, marginBottom: 4 }}>{t`What Orfeo found`}</div>
            <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', rowGap: 3, ...cardText }}>
              {report.found.map((f, i) => <li key={i}>{f}</li>)}
            </ul>
          </div>
        )}
        <p style={{ margin: 0, ...cardText }}>{report.todo}</p>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
        {report.action && (
          <button onClick={doIt} style={btnMain}>
            {t`Make it a lesson`}
          </button>
        )}
        <button onClick={close} style={{ ...btnLink, marginLeft: 'auto' }}>
          {t`Play it as it is`}
        </button>
      </div>
    </div>
  )
}
