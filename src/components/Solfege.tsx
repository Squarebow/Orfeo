import { useMemo, useState, type CSSProperties } from 'react'
import { useStore } from '../store'
import { getNoteName } from '../utils/noteNames'
import { t } from '../utils/i18n'

// ── Solfège — pick a key, then play. Nothing is pre-selected: only the key you
// press is marked, and it shows that note's solfège within the chosen key.
// (Do Re Mi … light up as you go, not all at once.) ─────────────────────────

const ROOT_PCS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const MAJOR = [0, 2, 4, 5, 7, 9, 11]
const MINOR = [0, 2, 3, 5, 7, 8, 10]
const MAJOR_SYL = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Ti']
const MINOR_SYL = ['Do', 'Re', 'Me', 'Fa', 'Sol', 'Le', 'Te']
const CHROMATIC: Record<number, string> = {
  0: 'Do', 1: 'Ra', 2: 'Re', 3: 'Me', 4: 'Mi', 5: 'Fa',
  6: 'Fi', 7: 'Sol', 8: 'Le', 9: 'La', 10: 'Te', 11: 'Ti',
}

const SIZE = 460
const C = SIZE / 2
const R = 172
const BTN = 72

export default function Solfege({ compact = false }: { compact?: boolean } = {}) {
  const noteNaming = useStore((s) => s.noteNaming)
  const accidentals = useStore((s) => s.accidentals)
  const held = useStore((s) => s.activeKeys)

  const [root, setRoot] = useState(0)
  const [mode, setMode] = useState<'major' | 'minor'>('major')
  const [previewNote, setPreviewNote] = useState<number | null>(null)

  const intervals = mode === 'major' ? MAJOR : MINOR
  const syllables = mode === 'major' ? MAJOR_SYL : MINOR_SYL
  const name = (pc: number) => getNoteName(pc, noteNaming, accidentals)

  // Only what's currently held — nothing is pre-selected.
  const heldPc = useMemo(
    () => (held.size ? ((([...held].sort((a, b) => a - b).slice(-1)[0] % 12) + 12) % 12) : null),
    [held],
  )
  const livePc = heldPc ?? (compact ? previewNote : null)
  const relPc = livePc === null ? null : ((livePc - root) % 12 + 12) % 12
  const liveDegree = relPc === null ? -1 : intervals.indexOf(relPc)
  const liveSyllable = relPc === null ? null : CHROMATIC[relPc]

  const at = (pc: number) => {
    const a = ((-90 + pc * 30) * Math.PI) / 180
    return { x: C + R * Math.cos(a), y: C + R * Math.sin(a) }
  }

  const btn = (active: boolean): CSSProperties => ({
    position: 'absolute', width: compact ? '16%' : BTN, height: compact ? '16%' : BTN, borderRadius: '50%',
    padding: 0, cursor: compact ? 'pointer' : undefined,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontFamily: 'var(--font-mono)', fontSize: 14, fontWeight: active ? 700 : 400,
    border: `1px solid ${active ? 'var(--text-amber)' : 'var(--border2)'}`,
    background: active ? 'var(--accent-amber-medium)' : 'var(--bg-tile)',
    color: active ? 'var(--text-amber)' : 'var(--text-muted)',
    transition: 'background 0.08s, border-color 0.08s, color 0.08s',
    transform: 'translate(-50%, -50%)',
  })

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: 'var(--bg-modal)', overflow: 'auto' }}>
      {!compact && <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 20px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
        <span style={{ color: 'var(--text-amber)', fontSize: 15, fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', fontFamily: 'var(--font-ui)' }}>
          {t`Solfège`}
        </span>
        <span style={{ color: 'var(--text-dimmest)', fontSize: 12, fontFamily: 'var(--font-ui)' }}>
          {t`Pick a key, then press a note — it shows that note's Do Re Mi in the key.`}
        </span>
      </div>}

      {/* Key selector */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: compact ? '5px 6px' : '14px 20px 0', flexShrink: 0 }}>
        <span style={{ color: 'var(--text-amber)', fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', width: compact ? 'auto' : 56 }}>{t`Key`}</span>
        {compact ? (
          <select className="orfeo-mini-control" aria-label={t`Solfège key`} value={root}
            onChange={(event) => setRoot(Number(event.currentTarget.value))}>
            {ROOT_PCS.map((pc) => <option key={pc} value={pc}>{name(pc)}</option>)}
          </select>
        ) : ROOT_PCS.map((pc) => {
          const sel = pc === root
          return (
            <button key={pc} onClick={() => setRoot(pc)}
              style={{
                fontFamily: 'var(--font-mono)', fontSize: 13, minWidth: 34, padding: '5px 8px',
                borderRadius: 6, cursor: 'pointer',
                border: `1px solid ${sel ? 'var(--text-amber)' : 'var(--border2)'}`,
                background: sel ? 'var(--accent-amber-medium)' : 'transparent',
                color: sel ? 'var(--text-amber)' : 'var(--text-muted)', fontWeight: sel ? 700 : 400,
              }}>{name(pc)}</button>
          )
        })}
        <div style={{ display: 'flex', gap: 4, marginLeft: compact ? 0 : 8 }}>
          {(['major', 'minor'] as const).map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}
              style={{
                fontFamily: 'var(--font-ui)', fontSize: 12, padding: compact ? '5px 7px' : '5px 12px', borderRadius: 6, cursor: 'pointer',
                border: `1px solid ${mode === m ? 'var(--text-amber)' : 'var(--border2)'}`,
                background: mode === m ? 'var(--accent-amber-medium)' : 'transparent',
                color: mode === m ? 'var(--text-amber)' : 'var(--text-muted)',
              }}>{m === 'major' ? t`Major` : t`Minor`}</button>
          ))}
        </div>
      </div>

      {/* Circle of the twelve notes — neutral until you press one */}
      <div className={compact ? 'orfeo-mini-wheel' : undefined} style={compact ? undefined : { margin: 'auto' }}>
      <div className={compact ? 'orfeo-mini-solfege-ring' : undefined}
        style={{ position: 'relative', width: compact ? undefined : SIZE, height: compact ? undefined : SIZE, flexShrink: 0 }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '1px solid var(--border)' }} />
        {ROOT_PCS.map((pc) => {
          const p = at(pc)
          const active = livePc === pc
          const rel = ((pc - root) % 12 + 12) % 12
          const diatonic = intervals.includes(rel)
          return (
            <button key={pc} aria-label={compact ? name(pc) : undefined} onClick={() => {
              if (!compact) return
              setPreviewNote(pc)
              ;(window as any).__orfeoPlayNote?.(60 + pc, 0.6, 400)
            }}
              style={{ ...btn(active), left: compact ? (p.x / SIZE * 100) + '%' : p.x, top: compact ? (p.y / SIZE * 100) + '%' : p.y, display: 'flex', flexDirection: 'column', gap: 1, lineHeight: 1 } as CSSProperties}>
              <span style={{ fontSize: compact ? 10 : 15 }}>{name(pc)}</span>
              <span style={{ fontSize: compact ? 8 : 11, color: active ? 'var(--text-amber)' : diatonic ? 'var(--text-active)' : 'var(--text-dimmest)', fontWeight: diatonic ? 700 : 400 }}>({CHROMATIC[rel]})</span>
            </button>
          )
        })}
        {/* Centre readout — the pressed note's syllable */}
        <div style={{
          position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
          width: compact ? '52%' : 210, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
        }}>
          <span style={{ fontSize: compact ? 22 : 34, fontWeight: 700, fontFamily: 'var(--font-mono)', color: liveSyllable ? 'var(--text-amber)' : 'var(--text-dimmest)' }}>
            {liveSyllable ?? '—'}
          </span>
          <span style={{ fontSize: compact ? 10 : 13, fontFamily: 'var(--font-mono)', color: 'var(--text-inactive)' }}>
            {livePc === null ? t`press a key` : `${name(livePc)}${liveDegree >= 0 ? ` · ${liveDegree + 1}` : ` · ${t`outside the key`}`}`}
          </span>
        </div>
      </div>
      </div>
    </div>
  )
}
