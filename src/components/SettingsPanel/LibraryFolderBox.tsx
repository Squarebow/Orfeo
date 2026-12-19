import { useEffect, useLayoutEffect, useState, type DragEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { FolderOpen, X } from 'lucide-react'
import { t } from '../../utils/i18n'
import { getKeyboardHeaderTop, getPianoRollAreaRect } from '../../utils/modalAnchors'
import { modalCloseButtonStyle, modalCloseButtonHoverColor, modalCloseButtonIdleColor } from '../../utils/modalCloseButtonStyle'

// ── A library folder's songs (19. 12., the user): they slide out to the right of the
// Library, over the piano roll, instead of opening downwards and pushing the rest
// of the list away. Closes with ×, Esc, a click on the piano roll or on the folder
// again. The rows are the Library's own, drawn by LibraryPanel. ──
const WIDTH = 360
export const FOLDER_SLIDE_MS = 180

export default function LibraryFolderBox({ folder, count, closing, dropTarget, onClose, onScroll, onDragOver, onDragLeave, onDrop, children }: {
  folder: string
  count: number
  /** sliding back in; the caller takes the box away when it's done */
  closing: boolean
  dropTarget: boolean
  onClose: () => void
  onScroll: () => void
  onDragOver?: (e: DragEvent) => void
  onDragLeave?: (e: DragEvent) => void
  onDrop?: (e: DragEvent) => void
  children: ReactNode
}) {
  // stays on the piano roll while the window, the Library or the keyboard changes size
  const [area, setArea] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const roll = document.querySelector('[data-piano-roll-area]')
    const place = () => {
      const r = getPianoRollAreaRect()
      if (r) setArea({ left: r.left, top: r.top, width: Math.min(WIDTH, r.width), height: Math.min(r.bottom, getKeyboardHeaderTop()) - r.top })
    }
    place()
    const ro = new ResizeObserver(place)
    if (roll) ro.observe(roll)
    window.addEventListener('resize', place)
    return () => { ro.disconnect(); window.removeEventListener('resize', place) }
  }, [])

  useEffect(() => {
    const onDown = (e: PointerEvent) => { if ((e.target as HTMLElement).closest?.('[data-piano-roll-area]')) onClose() }
    const onKey = (e: KeyboardEvent) => {
      // a menu, a dialog or a name being typed takes Esc first
      if (e.key !== 'Escape' || document.querySelector('[role="menu"], [aria-modal="true"]') || (e.target as HTMLElement).closest?.('input, textarea')) return
      onClose()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => { window.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onKey, true) }
  }, [onClose])

  if (!area) return null
  return createPortal(
    // the outer box only cuts the slide off at the Library's edge
    <div style={{ position: 'fixed', ...area, overflow: 'hidden', zIndex: 19, pointerEvents: 'none' }}>
      <div
        role="region" aria-label={folder} data-library-folder-box
        className={closing ? 'orfeo-folder-out' : 'orfeo-folder-in'}
        onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}
        style={{
          width: '100%', height: '100%', boxSizing: 'border-box', pointerEvents: 'auto',
          display: 'flex', flexDirection: 'column',
          background: 'var(--bg-modal)', border: `1px solid ${dropTarget ? 'var(--text-amber)' : 'var(--accent-amber-strong)'}`, borderLeft: 'none',
          borderRadius: '0 var(--radius-md) var(--radius-md) 0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px 6px 12px', flexShrink: 0, borderBottom: '1px solid var(--border2)' }}>
          <FolderOpen size={12} style={{ color: 'var(--text-amber)', flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--text-amber)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{folder}</span>
          <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{count}</span>
          <button onClick={onClose} aria-label={t`Close`} style={modalCloseButtonStyle}
            onMouseEnter={e => e.currentTarget.style.color = modalCloseButtonHoverColor}
            onMouseLeave={e => e.currentTarget.style.color = modalCloseButtonIdleColor}>
            <X size={14} />
          </button>
        </div>
        <div onScroll={onScroll} style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {count === 0
            ? <div style={{ padding: '16px 14px', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', textAlign: 'center' }}>{t`Nothing in this folder yet. Drag songs here from the Library.`}</div>
            : children}
        </div>
      </div>
    </div>,
    document.body,
  )
}
