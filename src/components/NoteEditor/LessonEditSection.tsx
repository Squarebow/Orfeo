// ── The Note & Lesson editor's lower half: Lesson editor (16. 12., the user's
// 2.0 test: one editor instead of the Note Editor plus a floating lesson bar).
// Tempo and key with the top bar's own controls and rules (BPM or speed in %,
// the same steps, a typed tempo, Transpose that moves the notes), Save the
// lesson and Cancel. Greyed when the open song isn't a lesson yet, with the
// way to make it one. Every hover explains itself in the editor's hint row.
import { useState } from 'react'
import { ChevronUp, ChevronDown, RotateCcw } from 'lucide-react'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { formatKey, transposeDetectedKey } from '../../utils/keyDetection'
import { stepDisplayedBpm, typedBpm, speedPercent, stepSpeed, typedSpeed } from '../../utils/bpmStep'
import { BpmValue, LongPressArrow, ArrowBtn, TempoDisplayMenu } from '../Transport/TopBar'
import { saveLessonEdit, cancelLessonEdit } from '../../practice/lessonEdit'

// the width of the editor's four buttons: Reset and Save (or Back to …) above,
// Cancel and Save the lesson here, each pair right over the other
export const EDITOR_BTN_W = 132

const small: React.CSSProperties = { color: 'var(--text-muted)', fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.1em', fontFamily: 'var(--font-mono)', lineHeight: 1 }

/** The tempo the top bar shows: the file's own at the playhead, scaled by your speed */
function fileBpmAt(midi: any, time: number, bpm: number): number {
  const map = midi?._tempoMap as { bpm: number; time: number }[] | undefined
  return map?.length ? map.reduce((acc, e) => (e.time <= time ? e.bpm : acc), map[0].bpm) : bpm
}

export default function LessonEditSection({ isLesson, onHint, onMakeLesson, btnBase }: {
  isLesson: boolean
  onHint: (hint: string | null) => void
  onMakeLesson: () => void
  btnBase: React.CSSProperties
}) {
  const midi: any = useStore(s => s.midi)
  const bpm = useStore(s => s.bpm), originalBpm = useStore(s => s.originalBpm)
  const currentTime = useStore(s => s.currentTime)
  const asPercent = useStore(s => s.tempoDisplay === 'percent')
  const key = useStore(s => s.detectedKey)
  const naming = useStore(s => s.noteNaming), accidentals = useStore(s => s.accidentals)
  const [tempoMenu, setTempoMenu] = useState<{ x: number; y: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const on = isLesson && !!midi
  const fileBpm = fileBpmAt(midi, currentTime, bpm)
  const liveBpm = Math.round(fileBpm * (originalBpm > 0 ? bpm / originalBpm : 1))
  const tempoChanged = !!midi && bpm !== originalBpm
  const transpose = key?.transpose ?? 0
  const hint = (h: string) => ({ onMouseEnter: () => onHint(h), onMouseLeave: () => onHint(null) })
  const setBpm = useStore.getState().setBpm
  const step = (dir: 1 | -1) => { const s = useStore.getState(); setBpm(asPercent ? stepSpeed(s.bpm, s.originalBpm, dir) : stepDisplayedBpm(s.bpm, s.originalBpm, fileBpmAt(s.midi, s.currentTime, s.bpm), dir)) }
  const shift = (n: number) => { const k = useStore.getState().detectedKey; if (k) useStore.setState({ detectedKey: transposeDetectedKey(k, n) }) }
  const save = async () => { if (saving) return; setSaving(true); try { await saveLessonEdit() } finally { setSaving(false) } }

  return (
    <div style={{ borderTop: '1px solid var(--border2)', padding: '6px 8px 8px', display: 'grid', gridTemplateColumns: 'auto auto auto minmax(0,1fr) auto', alignItems: 'center', columnGap: 14, position: 'relative' }}>
      <span style={{ gridColumn: '1 / -1', fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: on ? 'var(--text-amber)' : 'var(--text-dim)', marginBottom: 6 }}>{t`Lesson editor`}</span>

      {/* tempo: the top bar's number, steps and BPM / % choice (right-click) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: on ? 1 : 0.35, pointerEvents: on ? 'auto' : 'none' }}
        {...hint(asPercent ? t`The lesson's speed, in percent of the song's own tempo. Double-click to type one, right-click to show it in BPM. Saved with the lesson.` : t`The lesson's tempo. Double-click to type one, right-click to show it as a speed in percent. Saved with the lesson.`)}
        onContextMenu={e => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setTempoMenu({ x: r.left, y: r.bottom + 6 }) }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <span style={{ display: 'inline-grid', ...small }}>
            <span style={{ gridArea: '1 / 1', visibility: asPercent ? 'hidden' : 'visible' }}>{t`BPM`}</span>
            <span style={{ gridArea: '1 / 1', visibility: asPercent ? 'visible' : 'hidden' }}>{t`SPEED %`}</span>
          </span>
          <span style={small}>{t`TEMPO`}</span>
        </div>
        <BpmValue shown={midi ? String(asPercent ? speedPercent(bpm, originalBpm) : liveBpm) : '—'} label={asPercent ? t`Speed in percent` : t`Tempo in BPM`}
          changed={tempoChanged} disabled={!on}
          onType={text => { const s = useStore.getState(); const next = asPercent ? typedSpeed(text, s.originalBpm) : typedBpm(text, s.originalBpm, fileBpmAt(s.midi, s.currentTime, s.bpm)); if (next !== null) setBpm(next) }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <LongPressArrow onStep={() => step(1)} disabled={!on}><ChevronUp size={10} /></LongPressArrow>
          <LongPressArrow onStep={() => step(-1)} disabled={!on}><ChevronDown size={10} /></LongPressArrow>
        </div>
        <button onClick={() => useStore.getState().resetBpm()} disabled={!tempoChanged} aria-label={t`Reset tempo`}
          style={{ visibility: tempoChanged ? 'visible' : 'hidden', background: 'none', border: 'none', padding: 0, color: 'var(--text-amber)', display: 'flex', cursor: 'pointer' }}><RotateCcw size={9} /></button>
      </div>

      {/* key: Transpose, the same as the top bar's (the notes move with it) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: on ? 1 : 0.35, pointerEvents: on ? 'auto' : 'none' }}
        {...hint(t`The lesson's key. The arrows move every note up or down a semitone, like Transpose in the top bar. Saved with the lesson.`)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <span style={small}>{t`KEY`}</span>
          <span style={small}>{t`TRANSPOSE`}</span>
        </div>
        <span style={{ color: transpose !== 0 ? 'var(--text-amber)' : 'var(--text-active)', fontFamily: 'var(--font-mono)', fontSize: 20, fontWeight: 700, minWidth: 32, textAlign: 'right', lineHeight: 1 }}>
          {key ? formatKey(key, naming, accidentals) : '—'}
        </span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <ArrowBtn onClick={() => shift(1)} disabled={!on || !key || transpose >= 12}><ChevronUp size={10} /></ArrowBtn>
          <ArrowBtn onClick={() => shift(-1)} disabled={!on || !key || transpose <= -12}><ChevronDown size={10} /></ArrowBtn>
        </div>
        <button onClick={() => { const k = useStore.getState().detectedKey; if (k) useStore.setState({ detectedKey: { ...k, transpose: 0 } }) }} disabled={transpose === 0} aria-label={t`Reset key`}
          style={{ visibility: transpose !== 0 ? 'visible' : 'hidden', background: 'none', border: 'none', padding: 0, color: 'var(--text-amber)', display: 'flex', cursor: 'pointer' }}><RotateCcw size={9} /></button>
      </div>

      <span />
      <span />

      <div style={{ display: 'flex', gap: 6, opacity: on ? 1 : 0.35, pointerEvents: on ? 'auto' : 'none' }}>
        <button onClick={() => cancelLessonEdit()} disabled={!on || saving} {...hint(t`Cancel: closes the editor and puts the notes, the tempo and the key back as they were.`)}
          style={{ ...btnBase, width: EDITOR_BTN_W, justifyContent: 'center', overflow: 'hidden', whiteSpace: 'nowrap', fontSize: 12, padding: '0 4px', color: 'var(--text-muted)', borderColor: 'var(--border2)', background: 'transparent' }}>{t`Cancel`}</button>
        <button onClick={() => void save()} disabled={!on || saving} {...hint(t`Save the lesson: notes, hands, fingering, tempo and key, as a new version that is still a lesson.`)}
          style={{ ...btnBase, width: EDITOR_BTN_W, justifyContent: 'center', overflow: 'hidden', whiteSpace: 'nowrap', fontSize: 12, fontWeight: 600, padding: '0 4px', color: 'var(--text-near-black)', border: 'none', background: 'var(--accent-fill)', opacity: saving ? 0.6 : 1 }}>{saving ? t`Saving…` : t`Save the lesson`}</button>
      </div>

      {/* not a lesson yet: the row stays where it is, greyed, with the way to make one */}
      {!on && midi && (
        <div style={{ gridColumn: '1 / -1', marginTop: 6, fontSize: 12, color: 'var(--text-muted)' }}>
          {t`This song isn't a lesson yet, so its tempo and key are changed in the top bar. `}
          <button onClick={onMakeLesson} {...hint(t`Opens the Lesson arranger on the step this song needs next.`)}
            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--text-amber)', textDecoration: 'underline', textUnderlineOffset: 2 }}>{t`Make it a lesson`}</button>
        </div>
      )}
      {tempoMenu && <TempoDisplayMenu x={tempoMenu.x} y={tempoMenu.y} onClose={() => setTempoMenu(null)} />}
    </div>
  )
}
