// ── The Lesson arranger folded: a small bar over the piano roll ─────────────
// Listen place by place: the place loops on the roll; "The hands are right"
// moves on to the next by itself; Back to the list opens the arranger again.
// Drags from anywhere but its buttons.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { currentSongPractice } from '../../practice/practiceMode'
import { confirmPlace, showPlace } from '../../practice/arrangerHands'
import { passagesOf, togglePassagePlay } from '../../utils/handCheck'

export default function ListenBar({ onFix }: { onFix: (track: number) => void }) {
  useStore(s => s.handCheckRev)
  const handCheck = useStore(s => s.handCheck)
  const playing = useStore(s => s.playbackState === 'playing')
  const st = currentSongPractice()
  const left = st && (st.state === 'check' || st.state === 'ready') ? st.left : null
  const places = left !== null ? passagesOf(left) : []
  const [pos, setPos] = useState({ x: Math.round(window.innerWidth / 2 - 330), y: 160 })
  const drag = useRef<{ dx: number; dy: number } | null>(null)
  useEffect(() => {
    const move = (e: MouseEvent) => { if (drag.current) setPos({ x: e.clientX - drag.current.dx, y: Math.max(0, e.clientY - drag.current.dy) }) }
    const up = () => { drag.current = null }
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  }, [])
  // nothing left to hear: back to the list, where Approve waits
  useEffect(() => { if (left !== null && places.length === 0) useStore.getState().setLessonArranger({ folded: false }) }, [left, places.length])
  if (left === null) return null
  const i = handCheck?.index ?? 0
  const back = () => useStore.getState().setLessonArranger({ folded: false })
  const btn = { fontFamily: 'var(--font-ui)', fontSize: 12, padding: '4px 10px', borderRadius: 4, cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)' } as const
  return (
    <div className="app-no-drag orfeo-modal-glow"
      onMouseDown={e => { if ((e.target as HTMLElement).closest('[data-no-drag]')) return; drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y } }}
      style={{ position: 'fixed', left: pos.x, top: pos.y, zIndex: 900, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
        background: 'var(--bg-modal-header)', border: '1px solid var(--accent-amber-strong)', borderRadius: 6, fontFamily: 'var(--font-ui)', cursor: 'grab', userSelect: 'none' }}>
      <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-amber)' }}>{t`THE HANDS`}</span>
      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t`place ${Math.min(i + 1, places.length)} of ${places.length}`}</span>
      <button data-no-drag="true" style={btn} onClick={() => togglePassagePlay()}>{playing ? t`Pause` : t`▶ Play`}</button>
      <button data-no-drag="true" style={{ ...btn, border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: 'var(--text-amber)' }} onClick={() => confirmPlace()}>{t`The hands are right`}</button>
      <button data-no-drag="true" style={btn} onClick={() => { if (!handCheck) showPlace(left, 0); onFix(left) }}>{t`Fix`}</button>
      <button data-no-drag="true" style={btn} onClick={back}>{t`Back to the list`}</button>
    </div>
  )
}
