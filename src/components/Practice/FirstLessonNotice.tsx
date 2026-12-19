import { originalPlaces } from '../../practice/arrangedMark'
import { X, GripHorizontal, TriangleAlert } from 'lucide-react'
import { UNDER_HEADER, useDragAnywhere, AMBER } from './practiceBar'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { usePractice } from '../../practice/practiceMode'

// ── The first time you practise a lesson Orfeo arranged (16. 12., the user's
// 2.0 test): once per song, a word that the hands are Orfeo's best guess, how
// to hear them and how to move a note to the other hand. Replaces the old
// "A lesson now" card, whose list moved to the arranger's Ready step.
// Dragged anywhere but its buttons. Dev Tools › Lesson arranger shows it again.

/** The arrangement a lesson is: the song it came from and how it was arranged (null: not one Orfeo arranged) */
export function lessonNoticeKey(midi: any): string | null {
  const a = midi?._arranged
  if (!a) return null
  const from = String(originalPlaces(midi._filePath ?? '', a.original)[0] ?? midi._filePath ?? '').replace(/\\/g, '/').toLowerCase()
  return `${a.mode}|${from}`
}

export default function FirstLessonNotice() {
  const midi: any = useStore(s => s.midi)
  const seen = useStore(s => s.lessonNoticeSeen)
  const playing = useStore(s => s.playbackState === 'playing')
  const practising = usePractice(s => s.active && s.songReady)
  const { off, dragProps } = useDragAnywhere('first-lesson')
  // one per arrangement, not per saved version: Save the lesson makes a new
  // version (a new song key), and the notice was said once already
  const key = lessonNoticeKey(midi)
  if (!practising || playing || !key || seen.includes(key)) return null
  const done = () => { const s = useStore.getState(); if (!s.lessonNoticeSeen.includes(key)) s.setLessonNoticeSeen([...s.lessonNoticeSeen, key]) }
  return (
    <div {...dragProps} className="app-no-drag orfeo-modal-glow" role="dialog" aria-label={t`A lesson Orfeo arranged`} style={{
      position: 'fixed', top: UNDER_HEADER + off.y, left: `calc(50% + ${off.x}px)`, transform: 'translateX(-50%)', zIndex: 9750, cursor: 'grab',
      width: 'min(460px, calc(100vw - 32px))', boxSizing: 'border-box', padding: '12px 14px 12px 16px', borderRadius: 'var(--radius-md)',
      background: 'var(--bg-tooltip)', border: '1px solid var(--accent-amber-strong)', fontFamily: 'var(--font-ui)', color: 'var(--text-default)',
      '--_modal-shadow': 'var(--elevation-popover)',
    } as React.CSSProperties}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: AMBER }}>
          <GripHorizontal size={12} color="var(--text-muted)" /><TriangleAlert size={12} />{t`A lesson Orfeo arranged`}
        </span>
        <button onClick={done} aria-label={t`Close`} style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}><X size={14} /></button>
      </div>
      <div style={{ display: 'grid', rowGap: 8, fontSize: 13, lineHeight: 1.45 }}>
        <p style={{ margin: 0 }}>{t`Orfeo wrote this piano part and chose a hand for every note. It can't be sure each note is in the right hand, so check it as you go.`}</p>
        <p style={{ margin: 0, fontSize: 12 }}>{t`Listen: play the song with Hands on Both and watch the colours, the left hand blue, the right hand pink.`}</p>
        <p style={{ margin: 0, fontSize: 12 }}>{t`Fix: click the pencil at the top (Edit the lesson). Select the notes in the wrong hand, right-click and choose Assign to Left Hand or Assign to Right Hand, then Save the lesson.`}</p>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
        <button onClick={done} style={{
          height: 26, padding: '0 12px', borderRadius: 4, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600,
          letterSpacing: '0.06em', textTransform: 'uppercase', background: 'var(--accent-amber-subtle)', border: '1px solid var(--accent-amber-strong)', color: 'var(--text-amber)',
        }}>{t`Got it`}</button>
      </div>
    </div>
  )
}
