// ── Edit the lesson: a small bar over the piano roll while a lesson is open in
// the Note Editor. Notes, hands and fingering change on the roll, tempo and key
// with the top bar's own controls; Save the lesson makes one new version that
// is still a lesson, Cancel puts everything back (practice/lessonEdit.ts).
// Drags from anywhere but its buttons.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { formatKey } from '../../utils/keyDetection'
import { getPianoRollAreaRect } from '../../utils/modalAnchors'
import { useLessonEdit, saveLessonEdit, cancelLessonEdit } from '../../practice/lessonEdit'

export default function LessonEditBar() {
  const on = useLessonEdit(s => s.on)
  const bpm = useStore(s => s.bpm), originalBpm = useStore(s => s.originalBpm)
  const key = useStore(s => s.detectedKey)
  const naming = useStore(s => s.noteNaming), accidentals = useStore(s => s.accidentals)
  const [saving, setSaving] = useState(false)
  const [pos, setPos] = useState(() => {
    const r = getPianoRollAreaRect()
    return { x: Math.round((r ? r.left + r.width / 2 : window.innerWidth / 2) - 300), y: Math.round(r ? r.bottom - 70 : window.innerHeight - 220) }
  })
  const drag = useRef<{ dx: number; dy: number } | null>(null)
  useEffect(() => {
    const move = (e: MouseEvent) => { if (drag.current) setPos({ x: e.clientX - drag.current.dx, y: Math.max(0, e.clientY - drag.current.dy) }) }
    const up = () => { drag.current = null }
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  }, [])
  if (!on) return null
  const tempoChanged = originalBpm > 0 && Math.round(bpm) !== Math.round(originalBpm)
  const keyChanged = !!key?.transpose
  const btn = { fontFamily: 'var(--font-ui)', fontSize: 12, padding: '4px 10px', borderRadius: 4, cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)' } as const
  const save = async () => { setSaving(true); try { await saveLessonEdit() } finally { setSaving(false) } }
  return (
    <div className="app-no-drag orfeo-modal-glow"
      onMouseDown={e => { if ((e.target as HTMLElement).closest('[data-no-drag]')) return; drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y } }}
      style={{ position: 'fixed', left: pos.x, top: pos.y, zIndex: 900, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px',
        background: 'var(--bg-modal-header)', border: '1px solid var(--accent-amber-strong)', borderRadius: 6, fontFamily: 'var(--font-ui)', cursor: 'grab', userSelect: 'none' }}>
      <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-amber)' }}>{t`EDIT THE LESSON`}</span>
      <span style={{ fontSize: 12, color: tempoChanged ? 'var(--text-amber)' : 'var(--text-muted)' }}>
        {tempoChanged ? t`Tempo ${Math.round(bpm)} (was ${Math.round(originalBpm)})` : t`Tempo ${Math.round(bpm)}`}
      </span>
      {key && (
        <span style={{ fontSize: 12, color: keyChanged ? 'var(--text-amber)' : 'var(--text-muted)' }}>
          {keyChanged
            ? t`Key ${formatKey(key, naming, accidentals)} (was ${formatKey({ ...key, transpose: 0 }, naming, accidentals)})`
            : t`Key ${formatKey(key, naming, accidentals)}`}
        </span>
      )}
      <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>{t`Tempo and key: the top bar`}</span>
      <button data-no-drag="true" disabled={saving}
        style={{ ...btn, border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: 'var(--text-amber)', opacity: saving ? 0.6 : 1 }}
        onClick={save}>{t`Save the lesson`}</button>
      <button data-no-drag="true" disabled={saving} style={btn} onClick={() => cancelLessonEdit()}>{t`Cancel`}</button>
    </div>
  )
}
