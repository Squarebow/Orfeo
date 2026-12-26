import { useEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useStore } from '../../../store'
import { t } from '../../../utils/i18n'
import { Switch, OptionBtn, SubLabel, GlanceLine } from '../controls'
import { HandPicker } from './appearance'
import { colorDistance } from '../../../utils/handPalette'
import { borderPieces, markPulse, DEFAULT_EDIT_MARKS, type EditBorder } from '../../../utils/editMarks'

// ── Selected, edited and added notes (Settings › Editing): three colours, the
// border of edited and added notes and whether it pulses. Drawn by PianoRoll.tsx in the editor. ──

const BORDERS: [EditBorder, string][] = [['solid', t`Solid`], ['dashed', t`Dashed`], ['dotted', t`Dotted`]]

/** The theme's own outline colours, for those the player hasn't picked */
function themeMarks(): { selected: string; edited: string; added: string } {
  const cs = getComputedStyle(document.documentElement)
  return { selected: cs.getPropertyValue('--note-select-outline').trim(), edited: cs.getPropertyValue('--note-edited-outline').trim(), added: cs.getPropertyValue('--note-added-outline').trim() }
}

function useMarkColours() {
  const marks = useStore(s => s.editMarks)
  // read again when the page's theme changes (its colours land on <html> after the store does)
  const [own, setOwn] = useState(themeMarks)
  useEffect(() => {
    const seen = new MutationObserver(() => setOwn(o => { const n = themeMarks(); return n.selected === o.selected && n.edited === o.edited && n.added === o.added ? o : n }))
    seen.observe(document.documentElement, { attributes: true })
    return () => seen.disconnect()
  }, [])
  return { marks, selected: marks.selected ?? own.selected, edited: marks.edited ?? own.edited, added: marks.added ?? own.added }
}

// Four notes on the note area, marked exactly as in the editor
const W = 26, H = 34
function MarksPreview() {
  const { marks, selected, edited, added } = useMarkColours()
  const [pulse, setPulse] = useState(0.85)
  useEffect(() => {
    let id = 0
    const step = () => { setPulse(markPulse(Date.now())); id = requestAnimationFrame(step) }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [])
  const note = (isSelected: boolean, border: string | null) => {
    const out = border ? 3 : 0
    return (
      <svg width={W + 16} height={H + 16} viewBox={`-8 -8 ${W + 16} ${H + 16}`} aria-hidden="true">
        <rect x={1} y={0} width={W - 2} height={H} rx={3} fill="var(--hand-rh)" />
        {border && <g fill={border} opacity={marks.pulse ? pulse : 0.95}>
          {borderPieces(-3, -4, W + 6, H + 8, marks.border).map((p, i) => <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} />)}
        </g>}
        {isSelected && <rect x={-2 - out} y={-3 - out} width={W + 4 + out * 2} height={H + 6 + out * 2} rx={3 + out} fill="none" stroke={selected} strokeWidth={2} opacity={pulse} />}
      </svg>
    )
  }
  const cell = (label: string, picture: React.ReactNode) => (
    <div style={{ display: 'grid', justifyItems: 'center', rowGap: 4, minWidth: 0, fontSize: 10, fontFamily: 'var(--font-ui)', color: 'var(--roll-label)', textAlign: 'center' }}>{picture}{label}</div>
  )
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', padding: '12px 8px 8px', borderRadius: 6, background: 'var(--roll-bg)' }}>
      {cell(t`Selected`, note(true, null))}
      {cell(t`Edited`, note(false, edited))}
      {cell(t`Added`, note(false, added))}
      {cell(t`Both`, note(true, edited))}
    </div>
  )
}

export function EditMarksControl() {
  const { marks, selected, edited, added } = useMarkColours()
  const set = useStore.getState().setEditMarks
  const isDefault = (Object.keys(DEFAULT_EDIT_MARKS) as (keyof typeof DEFAULT_EDIT_MARKS)[]).every(k => marks[k] === DEFAULT_EDIT_MARKS[k])
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 0.9fr) minmax(0, 1.2fr)', columnGap: 24, alignItems: 'start' }}>
      <MarksPreview />
      <div style={{ minWidth: 0 }}>
        <SubLabel>{t`Colours`}</SubLabel>
        <div style={{ display: 'grid', rowGap: 6 }}>
          <HandPicker labelWidth={52} label={t`Selected`} value={selected} onPick={hex => set({ selected: hex })} />
          <HandPicker labelWidth={52} label={t`Edited`} value={edited} onPick={hex => set({ edited: hex })} />
          <HandPicker labelWidth={52} label={t`Added`} value={added} onPick={hex => set({ added: hex })} />
        </div>
        {Math.min(colorDistance(selected, edited), colorDistance(selected, added), colorDistance(edited, added)) < 0.1 && <GlanceLine>⚠ {t`Two of the colours look very alike.`}</GlanceLine>}
        <button onClick={() => set(DEFAULT_EDIT_MARKS)} disabled={isDefault}
          style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 5, padding: 0, border: 'none', background: 'none', visibility: isDefault ? 'hidden' : 'visible',
            color: 'var(--text-inactive)', fontSize: 10, fontFamily: 'var(--font-ui)', cursor: 'pointer' }}
          onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)' }}
          onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-inactive)' }}>
          <RotateCcw size={10} /> {t`Back to Orfeo's look`}
        </button>
      </div>
      <div style={{ minWidth: 0 }}>
        <SubLabel>{t`Border of edited and added notes`}</SubLabel>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 'var(--space-1)' }}>
          {BORDERS.map(([id, name]) => <OptionBtn key={id} active={marks.border === id} onClick={() => set({ border: id })}>{name}</OptionBtn>)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', marginTop: 12, fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', color: 'var(--text-default)' }}>
          {t`Edited and added notes pulse`}
          <Switch value={marks.pulse} onChange={pulse => set({ pulse })} label={t`Edited and added notes pulse`} />
        </div>
      </div>
    </div>
  )
}
