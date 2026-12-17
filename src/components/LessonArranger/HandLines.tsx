// ── The hands at a glance: every note as a thin line along the song ─────────
// The left hand's notes in the lower lane (blue), the right hand's in the upper
// (pink), the places Orfeo isn't sure of shaded behind them. Only a picture:
// the Lesson arranger's hands step and the Playback Editor's piano rows show it
// (17. 12., the user: "bring them back in both tools").
import { useMemo } from 'react'
import { t } from '../../utils/i18n'

interface Note { time: number; hand?: 'L' | 'R' }
interface Place { start: number; end: number }

export default function HandLines({ notes, duration, places = [], current = -1, height = 40, legend = true }: {
  notes: Note[]
  duration: number
  places?: Place[]
  /** the place playing now, drawn a little brighter */
  current?: number
  height?: number
  legend?: boolean
}) {
  // one line per 1/1000 of the song and hand is all the eye can tell apart
  const lines = useMemo(() => {
    const seen = new Set<string>()
    const out: { x: number; hand?: 'L' | 'R' }[] = []
    if (duration <= 0) return out
    for (const n of notes) {
      const x = Math.round((n.time / duration) * 1000 * 2) / 2
      const k = `${x}${n.hand ?? ''}`
      if (seen.has(k)) continue
      seen.add(k)
      out.push({ x, hand: n.hand })
    }
    return out
  }, [notes, duration])
  if (duration <= 0 || notes.length === 0) return null
  const half = height / 2
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <svg viewBox={`0 0 1000 ${height}`} preserveAspectRatio="none" style={{ width: '100%', height, borderRadius: 4, background: 'var(--bg-deep)', display: 'block' }}>
        {places.map((p, i) => (
          <rect key={`p${i}`} x={(p.start / duration) * 1000} y={0} width={Math.max(3, ((p.end - p.start) / duration) * 1000)} height={height}
            fill="var(--status-low-confidence)" opacity={i === current ? 0.55 : 0.28} />
        ))}
        {lines.map((l, i) => (
          <rect key={i} x={l.x} y={l.hand === 'L' ? half + 1 : 2} width={1.4} height={half - 3}
            fill={l.hand === 'L' ? 'var(--hand-lh)' : l.hand === 'R' ? 'var(--hand-rh)' : 'var(--hand-note-neutral)'} />
        ))}
      </svg>
      {legend && (
        <div style={{ display: 'flex', gap: 12, fontSize: 12, color: 'var(--text-muted)' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 2, background: 'var(--hand-lh)' }} />{t`Left hand`}</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 2, background: 'var(--hand-rh)' }} />{t`Right hand`}</span>
          {places.length > 0 && <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 2, background: 'var(--status-low-confidence)' }} />{t`Places Orfeo isn't sure of`}</span>}
        </div>
      )}
    </div>
  )
}
