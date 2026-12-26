import { noteLength, type NoteValue } from '../../utils/noteLength'
import { t } from '../../utils/i18n'

// Looked up when shown, so the names follow the language
const names = (): Record<string, string> => ({
  '1': t`whole`, '1dotted': t`dotted whole`,
  '2': t`half`, '2dotted': t`dotted half`, '2triplet': t`half triplet`,
  '4': t`quarter`, '4dotted': t`dotted quarter`, '4triplet': t`quarter triplet`,
  '8': t`eighth`, '8dotted': t`dotted eighth`, '8triplet': t`eighth triplet`,
  '16': t`sixteenth`, '16dotted': t`dotted sixteenth`, '16triplet': t`sixteenth triplet`,
  '32': t`thirty-second`,
})

const W = 16, H = 26
/** One note as it's printed: head, stem, flags, dot, and a 3 for a triplet */
function Glyph({ v, x }: { v: NoteValue; x: number }) {
  const flags = v.of === 8 ? 1 : v.of === 16 ? 2 : v.of === 32 ? 3 : 0
  const open = v.of <= 2
  return (
    <g transform={`translate(${x} 0)`} fill="currentColor" stroke="currentColor">
      <ellipse cx={5} cy={21} rx={v.of === 1 ? 4.2 : 3.6} ry={2.7} transform={v.of === 1 ? undefined : 'rotate(-22 5 21)'}
        fill={open ? 'none' : 'currentColor'} strokeWidth={open ? 1.5 : 0.6} />
      {v.of > 1 && <line x1={8.5} y1={20} x2={8.5} y2={5} strokeWidth={1.2} />}
      {Array.from({ length: flags }, (_, i) => (
        <path key={i} d={`M8.5 ${5 + i * 3.6} c0.4 3 4.6 3.4 3.4 7.6 c-0.4 -2.6 -2.2 -3.4 -3.4 -3.8 z`} strokeWidth={0.5} />
      ))}
      {v.mark === 'dotted' && <circle cx={12.6} cy={20.6} r={1.3} stroke="none" />}
      {v.mark === 'triplet' && <text x={2.5} y={10} fontSize={9} fontWeight={700} fontStyle="italic" textAnchor="middle" stroke="none">3</text>}
    </g>
  )
}

/** The length shown beside the mouse while a note is resized: the note as it's
 *  printed and its name; two tied notes when one can't say it. */
export default function NoteLengthLabel({ ticks, ppq }: { ticks: number; ppq: number }) {
  const { wholes, notes, near } = noteLength(ticks, ppq)
  const shown: NoteValue[] = wholes ? [{ of: 1 }, ...notes] : notes
  const word = names()
  const width = shown.length * W + (shown.length - 1) * 3
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      {near && <span>≈</span>}
      {wholes > 0 && <span>{wholes} ×</span>}
      <svg width={width} height={H + 3} viewBox={`0 0 ${width} ${H + 3}`} aria-hidden style={{ display: 'block', color: 'var(--text-amber)' }}>
        {shown.map((v, i) => <Glyph key={i} v={v} x={i * (W + 3)} />)}
        {shown.slice(1).map((_, i) => (
          <path key={i} d={`M${i * (W + 3) + 6} 25.4 q${(W + 3) / 2 - 1} 4 ${W + 1} 0`} fill="none" stroke="currentColor" strokeWidth={1.1} />
        ))}
      </svg>
      <span>{shown.map(v => word[`${v.of}${v.mark ?? ''}`]).join(' + ')}</span>
    </span>
  )
}
