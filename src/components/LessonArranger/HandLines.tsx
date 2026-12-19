// ── The hands at a glance: every note as a thin line along the song ─────────
// The left hand's notes in the lower lane (blue), the right hand's in the upper
// (pink), the places Orfeo isn't sure of shaded behind them. Only a picture:
// the Lesson arranger's hands step and the Playback Editor's piano rows show it
// (17. 12., the user: "bring them back in both tools").
import { useMemo } from 'react'
import { t } from '../../utils/i18n'

interface Note { time: number; hand?: 'L' | 'R' }
interface Place { start: number; end: number }

/** One track's notes along the song, the same thin lines in one colour: where
 *  it plays, and how busily (the arranger's "Which tracks are the piano?") */
export function NoteLines({ notes, duration, height = 22 }: { notes: Note[]; duration: number; height?: number }) {
  // one line every 2 pixels at most, so lines never run together into a bar;
  // the more notes in a spot, the brighter its line
  const lines = useMemo(() => {
    const n = new Array<number>(W / 2).fill(0)
    if (duration > 0) for (const x of notes) n[Math.min(W / 2 - 1, Math.floor((x.time / duration) * (W / 2)))]++
    const most = Math.max(1, ...n)
    return n.map((c, i) => ({ x: i * 2, c: c / most })).filter(l => l.c > 0)
  }, [notes, duration])
  return (
    <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" shapeRendering="crispEdges" style={{ ...box, width: W, height }}>
      {lines.map(l => <rect key={l.x} x={l.x} y={3} width={1} height={height - 6} fill="var(--text-default)" opacity={0.4 + 0.6 * l.c} />)}
    </svg>
  )
}
/** its fixed width, the same for every track */
export const NOTE_LINES_W = 280
const W = NOTE_LINES_W
const box: React.CSSProperties = { width: '100%', borderRadius: 4, background: 'var(--bg-deep)', boxShadow: 'inset 0 0 0 1px var(--border)', display: 'block' }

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
      // never past the picture's right edge
      const x = Math.min(998.5, Math.round((n.time / duration) * 1000 * 2) / 2)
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
      <svg viewBox={`0 0 1000 ${height}`} preserveAspectRatio="none" style={{ ...box, height }}>
        {places.map((p, i) => (
          <rect key={`p${i}`} x={Math.min(997, (p.start / duration) * 1000)} y={0} width={Math.max(3, ((p.end - p.start) / duration) * 1000)} height={height}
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
