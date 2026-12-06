import { X, GripHorizontal, Check } from 'lucide-react'
import { UNDER_HEADER, useDragAnywhere, AMBER } from './practiceBar'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { songTitle } from '../../utils/songTitle'
import { useLessonReady, closeLessonReady } from '../../practice/lessonReady'
import { usePractice, enterPractice, keyboardConnected, PRACTICE_VISIBLE } from '../../practice/practiceMode'
import { useMidiSettings } from '../../store/midiSettings'
// the same file, whatever its slashes and capitals
const sameFile = (a: string, b: string) => a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase()

// ── "A lesson now": shown once, right after Approve (5. 12. review: the
// finish line landed in silence). Names what the song now has that trying it
// as it is didn't, and a good order to learn it in. From the main window it
// offers to go straight into practice mode. Dragged anywhere but its buttons.

export default function LessonReadyCard() {
  const path = useLessonReady(s => s.path)
  const midi = useStore(s => s.midi)
  const playing = useStore(s => s.playbackState === 'playing')
  const practicing = usePractice(s => s.active)
  // in the playlist: it now shows under Lessons (it took the original's place)
  const queued = useStore(s => !!path && s.queue.paths.some(q => sameFile(q, path)))
  useMidiSettings(s => s.devices)   // a keyboard plugged in: the card looks again
  const practiceOn = useStore(s => s.practiceModeEnabled)
  const { off, dragProps } = useDragAnywhere('lesson-ready')
  if (!path || !midi || (midi as any)._filePath !== path || playing) return null
  // why practice mode can't open from here, the open Note Editor aside (it's closed on the way)
  const practiceOff = !PRACTICE_VISIBLE || !practiceOn
  const noKeyboard = !practiceOff && !keyboardConnected()
  const practiseNow = () => {
    const s = useStore.getState()
    const editing = s.noteEditorActive
    if (editing) { s.unsoloTrackForEdit(); s.setNoteEditorActive(false) }
    if (enterPractice()) { closeLessonReady(); return }
    // didn't open: leave things as they were
    if (editing) s.setNoteEditorActive(true)
  }
  const btn: React.CSSProperties = {
    height: 26, padding: '0 12px', borderRadius: 4, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600,
    letterSpacing: '0.06em', textTransform: 'uppercase', background: 'var(--accent-amber-subtle)',
    border: '1px solid var(--accent-amber-strong)', color: 'var(--text-amber)',
  }
  const items = [
    t`Practise one hand at a time (Hands).`,
    t`Let the song wait for you at every note (Wait).`,
    t`Read it as a score, with suggested fingering (View).`,
    t`Each run is kept in your practice log, and your progress shows bar by bar.`,
  ]
  return (
    <div {...dragProps} className="app-no-drag orfeo-modal-glow" role="dialog" aria-label={t`A lesson now`} style={{
      position: 'fixed', top: (practicing ? UNDER_HEADER : 140) + off.y, left: `calc(50% + ${off.x}px)`, transform: 'translateX(-50%)', zIndex: 9750, cursor: 'grab',   // above the Note Editor's toolbar (9700), where Approve was pressed
      width: 'min(440px, calc(100vw - 32px))', boxSizing: 'border-box', padding: '12px 14px 12px 16px', borderRadius: 'var(--radius-md)',
      background: 'var(--bg-tooltip)', border: '1px solid var(--accent-amber-strong)', fontFamily: 'var(--font-ui)', color: 'var(--text-default)',
      '--_modal-shadow': 'var(--elevation-popover)',
    } as React.CSSProperties}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: AMBER }}>
          <GripHorizontal size={12} color="var(--text-muted)" /><Check size={12} />{t`A lesson now`}
        </span>
        <button onClick={closeLessonReady} aria-label={t`Close`} style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}><X size={14} /></button>
      </div>
      <div style={{ display: 'grid', rowGap: 8, fontSize: 13, lineHeight: 1.45 }}>
        <p style={{ margin: 0 }}>{t`${songTitle(midi.fileName)} is ready to practise: the hands are checked and saved with the song. In practice mode you can now:`}</p>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', rowGap: 3, fontSize: 12 }}>
          {items.map((x, i) => <li key={i}>{x}</li>)}
        </ul>
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 12 }}>{t`A good order for a new song: the right hand alone, then the left, then both together, slowly at first.`}</p>
        {queued && <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 12 }}>{t`In your playlist it now shows under Lessons.`}</p>}
        {!practicing && practiceOff && <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 12 }}>{t`Practice mode is off: turn it on in Settings › Practice.`}</p>}
        {!practicing && noKeyboard && <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 12 }}>{t`Plug in your keyboard to practise it.`}</p>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
        {!practicing && !practiceOff && !noKeyboard && <button onClick={practiseNow} style={btn}>{t`Practise it now`}</button>}
        <button onClick={closeLessonReady} style={{ marginLeft: 'auto', background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--text-muted)', textDecoration: 'underline', textUnderlineOffset: 2 }}>
          {practicing ? t`Start practising` : t`Later`}
        </button>
      </div>
    </div>
  )
}
