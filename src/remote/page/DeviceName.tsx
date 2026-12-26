// ── What this device is called, on its own screen ───────────────────────────
// Tap to change it; the same name shows on Orfeo, under Connected.
import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { t } from '../../utils/i18n'
import { NAME_MAX } from '../deviceName'
import { useTabletLink, nameDevice } from './tabletLink'

const ROW = { height: 48, display: 'grid', alignItems: 'center', justifyContent: 'center', gap: 8 } as const

export default function DeviceName() {
  const name = useTabletLink((s) => s.name)
  const [typed, setTyped] = useState<string | null>(null)
  if (typed === null) return (
    <div style={ROW}>
      <button onClick={() => setTyped(name)} aria-label={t`Change this device's name`}
        style={{ display: 'grid', gridTemplateColumns: 'auto auto', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 12px', border: 'none', background: 'none', color: 'var(--text-primary)', fontSize: 17, fontFamily: 'inherit' }}>
        <span style={{ overflowWrap: 'anywhere' }}>{name}</span><Pencil size={15} strokeWidth={1.75} style={{ color: 'var(--text-secondary)' }} />
      </button>
    </div>
  )
  return (
    <form style={{ ...ROW, gridTemplateColumns: 'minmax(0, 230px) auto' }} onSubmit={(e) => { e.preventDefault(); void nameDevice(typed); setTyped(null) }}>
      <input autoFocus value={typed} maxLength={NAME_MAX} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} aria-label={t`This device's name`} enterKeyHint="done"
        style={{ width: '100%', boxSizing: 'border-box', height: 44, fontSize: 17, padding: '0 12px', borderRadius: 10, border: '1px solid var(--border2)', background: 'var(--bg-raised, #222)', color: 'var(--text-primary)', fontFamily: 'inherit', userSelect: 'text', WebkitUserSelect: 'text' }} />
      <button type="submit" style={{ height: 44, padding: '0 16px', fontSize: 16, borderRadius: 10, border: 'none', background: 'var(--accent-amber-tint-bg)', color: 'var(--text-amber)', fontWeight: 600 }}>{t`Save`}</button>
    </form>
  )
}
