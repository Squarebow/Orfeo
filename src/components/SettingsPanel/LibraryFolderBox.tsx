import { useLayoutEffect, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { FolderOpen, X } from 'lucide-react'
import { t } from '../../utils/i18n'
import { folderBoxHeight, folderBoxTop } from '../../utils/folderBoxSize'
import { getKeyboardHeaderTop, getPianoRollAreaRect } from '../../utils/modalAnchors'
import { modalCloseButtonStyle, modalCloseButtonHoverColor, modalCloseButtonIdleColor } from '../../utils/modalCloseButtonStyle'

// ── A library folder's songs (19. 12., the user): they stand in a bubble beside the
// Library, over the piano roll, instead of opening downwards and pushing the rest
// of the list away. Closes with ×, Esc, a click on the piano roll or on the folder
// again. The rows are the Library's own, drawn by LibraryPanel. ──
const WIDTH = 360
export const FOLDER_SLIDE_MS = 180
const OFFSET_X = 14
const OFFSET_Y = 12
const POINTER_DEPTH = 9
const POINTER_HALF = 8
const CORNER_RADIUS = 8
const POINTER_ROUND = 2
const POINTER_EDGE = CORNER_RADIUS + 10

// A song's row and the box's header, for a folder without songs to measure
const ROW_H = 37
const HEADER_H = 39

type Box = { left: number; top: number; width: number; height: number; pointerY: number }

function findFolderRow(folder: string): HTMLElement | null {
  const rows = document.querySelectorAll<HTMLElement>('[data-library-folder]')
  for (const row of rows) if (row.dataset.libraryFolder === folder) return row
  return null
}

function scrollParent(el: HTMLElement): HTMLElement | null {
  let p = el.parentElement
  while (p) {
    const oy = getComputedStyle(p).overflowY
    if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') return p
    p = p.parentElement
  }
  return null
}

// One continuous outline: rounded box plus the pointer on its left
function boxPath(w: number, h: number, pY: number): string {
  const r = CORNER_RADIUS
  const x0 = POINTER_DEPTH
  const x1 = POINTER_DEPTH + w
  const half = POINTER_HALF
  const pr = POINTER_ROUND
  const diag = Math.hypot(POINTER_DEPTH, half)
  const ux = POINTER_DEPTH / diag
  const uy = half / diag
  const lowBase = pY + half
  const upBase = pY - half
  const lowInY = lowBase + pr
  const outLowX = x0 - ux * pr
  const outLowY = lowBase - uy * pr
  const tipX = ux * pr
  const tipLowY = pY + uy * pr
  const tipHighY = pY - uy * pr
  const upInX = x0 - ux * pr
  const upInY = upBase + uy * pr
  const upOutY = upBase - pr
  return [
    `M ${x0 + r} 0`,
    `L ${x1 - r} 0`,
    `A ${r} ${r} 0 0 1 ${x1} ${r}`,
    `L ${x1} ${h - r}`,
    `A ${r} ${r} 0 0 1 ${x1 - r} ${h}`,
    `L ${x0 + r} ${h}`,
    `A ${r} ${r} 0 0 1 ${x0} ${h - r}`,
    `L ${x0} ${lowInY}`,
    `Q ${x0} ${lowBase} ${outLowX} ${outLowY}`,
    `L ${tipX} ${tipLowY}`,
    `Q 0 ${pY} ${tipX} ${tipHighY}`,
    `L ${upInX} ${upInY}`,
    `Q ${x0} ${upBase} ${x0} ${upOutY}`,
    `L ${x0} ${r}`,
    `A ${r} ${r} 0 0 1 ${x0 + r} 0`,
    'Z',
  ].join(' ')
}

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
  const [box, setBox] = useState<Box | null>(null)
  // a song's row and the header as drawn; the figures here only until the first look
  const headerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [rowH, setRowH] = useState(ROW_H)
  const [headerH, setHeaderH] = useState(HEADER_H)
  useLayoutEffect(() => {
    if (headerRef.current) setHeaderH(headerRef.current.offsetHeight)
    // the lowest row: a selected one is a pixel taller for its border
    if (count > 0 && listRef.current) setRowH(Math.min(...Array.from(listRef.current.children, c => (c as HTMLElement).offsetHeight)))
  }, [!box, folder, count])
  useLayoutEffect(() => {
    const roll = document.querySelector('[data-piano-roll-area]')
    const place = () => {
      const r = getPianoRollAreaRect()
      if (!r) return
      const left = r.left + OFFSET_X
      const roomTop = r.top + OFFSET_Y
      const width = Math.max(0, Math.min(WIDTH, r.width - OFFSET_X))
      const room = Math.max(0, Math.min(r.bottom, getKeyboardHeaderTop()) - OFFSET_Y - roomTop)
      const height = folderBoxHeight(count, rowH, headerH, room)
      let mid = roomTop + height / 2
      const row = findFolderRow(folder)
      if (row) {
        const rr = row.getBoundingClientRect()
        mid = rr.top + rr.height / 2
        const scroller = scrollParent(row)
        if (scroller) {
          const sr = scroller.getBoundingClientRect()
          mid = Math.max(sr.top, Math.min(mid, sr.bottom))
        } else {
          mid = Math.max(0, Math.min(mid, window.innerHeight))
        }
      }
      const top = folderBoxTop(roomTop, room, height, mid, POINTER_EDGE)
      const minY = POINTER_EDGE
      const maxY = height - POINTER_EDGE
      const pointerY = maxY < minY ? height / 2 : Math.max(minY, Math.min(maxY, mid - top))
      setBox(prev => prev && prev.left === left && prev.top === top && prev.width === width && prev.height === height && prev.pointerY === pointerY
        ? prev
        : { left, top, width, height, pointerY })
    }
    place()
    const ro = new ResizeObserver(place)
    if (roll) ro.observe(roll)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [folder, count, rowH, headerH])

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

  if (!box) return null
  return createPortal(
    <div style={{ position: 'fixed', left: box.left, top: box.top, width: box.width, height: box.height, overflow: 'visible', zIndex: 19, pointerEvents: 'none' }}>
      <div
        role="region" aria-label={t`Files in ${folder}`} data-library-folder-box
        className={closing ? 'orfeo-folder-out' : 'orfeo-folder-in'}
        onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}
        style={{ position: 'relative', width: '100%', height: '100%', pointerEvents: 'auto' }}
      >
        <svg
          aria-hidden
          width={box.width + POINTER_DEPTH}
          height={box.height}
          viewBox={`0 0 ${box.width + POINTER_DEPTH} ${box.height}`}
          style={{
            position: 'absolute', left: -POINTER_DEPTH, top: 0, zIndex: 0,
            overflow: 'visible', pointerEvents: 'none',
            filter: 'drop-shadow(0 0 3px var(--accent-amber-strong)) drop-shadow(0 0 9px var(--accent-amber-medium)) drop-shadow(0 8px 24px rgba(0,0,0,0.5))',
          }}
        >
          <path
            d={boxPath(box.width, box.height, box.pointerY)}
            strokeWidth={1}
            strokeLinejoin="round"
            style={{ fill: 'var(--bg-modal)', stroke: dropTarget ? 'var(--text-amber)' : 'var(--accent-amber-strong)' }}
          />
        </svg>
        <div style={{
          position: 'relative', zIndex: 1, width: '100%', height: '100%', boxSizing: 'border-box',
          display: 'flex', flexDirection: 'column',
          borderRadius: 'var(--radius-lg)', overflow: 'hidden',
        }}>
          <div ref={headerRef} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px 6px 12px', flexShrink: 0, borderBottom: '1px solid var(--border2)' }}>
            <FolderOpen size={12} style={{ color: 'var(--text-amber)', flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--text-amber)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t`Files in ${folder}`}</span>
            <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{count}</span>
            <button onClick={onClose} aria-label={t`Close`} style={modalCloseButtonStyle}
              onMouseEnter={e => e.currentTarget.style.color = modalCloseButtonHoverColor}
              onMouseLeave={e => e.currentTarget.style.color = modalCloseButtonIdleColor}>
              <X size={14} />
            </button>
          </div>
          <div ref={listRef} onScroll={onScroll} style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
            {count === 0
              ? <div style={{ padding: '16px 14px', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', textAlign: 'center' }}>{t`Nothing in this folder yet. Drag songs here from the Library.`}</div>
              : children}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
