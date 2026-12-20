import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { t } from '../../utils/i18n'
import { ContextMenuItem } from '../ContextMenu'

const MOVE_ROW_H = 30

// ── Closed accordion for moving songs: the folders, then the library root ──
export default function MoveToFolder({ folders, onMove }: {
  folders: string[]
  onMove: (folder: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [hover, setHover] = useState(false)
  return (
    <>
      <button
        type="button"
        role="menuitem"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{
          width: '100%', padding: '6px 14px 2px', display: 'flex', alignItems: 'center', gap: 8,
          background: hover ? 'var(--bg-tile)' : 'none', border: 'none',
          fontSize: 9, fontWeight: 600, color: hover ? 'var(--text-amber)' : 'var(--accent-amber-icon-dim)',
          textTransform: 'uppercase', letterSpacing: '0.08em', textAlign: 'left', cursor: 'pointer',
          transition: 'background 0.1s, color 0.1s',
        }}
      >
        <span style={{ flex: 1 }}>{t`Move to folder`}</span>
        {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
      </button>
      {open && (
        <div style={{ maxHeight: MOVE_ROW_H * 5, overflowY: 'auto' }}>
          {folders.map(folder => (
            <ContextMenuItem key={folder} height={MOVE_ROW_H} onClick={() => onMove(folder)}>
              {folder}
            </ContextMenuItem>
          ))}
          <ContextMenuItem height={MOVE_ROW_H} onClick={() => onMove(null)}>
            {t`Library root`}
          </ContextMenuItem>
        </div>
      )}
    </>
  )
}
