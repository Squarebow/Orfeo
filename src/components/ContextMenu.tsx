import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'

// ── ContextMenu — shared shell for right-click popups (Library's file/folder
// menus). Previously copy-pasted per call site with a muted `--drag-handle-
// dot`/`--border-popover` border; unified here on the same dark-panel +
// amber-border + `orfeo-modal-glow` language as Tooltip.tsx/ConfirmDialog.tsx,
// so every floating popup in the app now reads as one family. Click-anchored
// and dismissed by the caller (outside-click/Escape) — that logic stays with
// the caller since it already owns the open/closed state. ───────────────────

export interface ContextMenuProps {
  x: number
  y: number
  minWidth?: number
  ariaLabel: string
  children: ReactNode
  /** The menu's foot at y instead of its top: opens upwards (a bar at the bottom) */
  up?: boolean
  /** Extra class on the menu's own (fixed-position) box — e.g. "app-no-drag"
   * when the caller sits inside an Electron `app-drag-region`. Applied here
   * rather than via a wrapping element so the menu, which is `position:
   * fixed` and therefore out of normal flow, stays out of flow — a wrapping
   * block div would re-enter flow and could shift a parent's layout (e.g.
   * a CSS Grid parent's track sizing/auto-placement). */
  className?: string
}

/** Where a menu opened at (x, y) goes so it's fully on screen: downwards and to
 *  the right of the click when there's room, otherwise upwards / to the left,
 *  and never closer than `margin` to the window's edges */
export function placeMenu(x: number, y: number, w: number, h: number, vw: number, vh: number, margin = 8): { left: number; top: number } {
  const left = x + w > vw - margin ? x - w : x
  const top = y + h > vh - margin ? y - h : y
  return {
    left: Math.max(margin, Math.min(left, vw - margin - w)),
    top: Math.max(margin, Math.min(top, vh - margin - h)),
  }
}

/** The same inside one part of the window, e.g. the piano roll: every entry stays
 *  over it, never over the keyboard below (19. 12.: Join notes fell off the screen) */
export function placeMenuIn(x: number, y: number, w: number, h: number, area: { left: number; top: number; right: number; bottom: number }, margin = 6): { left: number; top: number } {
  const p = placeMenu(x - area.left, y - area.top, w, h, area.right - area.left, area.bottom - area.top, margin)
  return { left: p.left + area.left, top: p.top + area.top }
}

export const ContextMenu = forwardRef<HTMLDivElement, ContextMenuProps>(function ContextMenu(
  { x, y, minWidth = 160, ariaLabel, children, className, up }, ref,
) {
  // measured before it's painted: a menu near the bottom of the window opens upwards
  const own = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState({ left: x, top: y })
  useLayoutEffect(() => {
    const el = own.current
    if (!el) return
    const place = () => {
      const next = placeMenu(x, up ? y - el.offsetHeight : y, el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight)
      setPos(prev => prev.left === next.left && prev.top === next.top ? prev : next)
    }
    place()
    // grown while open (Move to folder): it stays where it is, moved up only as far as it needs
    const ro = new ResizeObserver(() => setPos(prev => {
      const left = Math.max(8, Math.min(prev.left, window.innerWidth - 8 - el.offsetWidth)), top = Math.max(8, Math.min(prev.top, window.innerHeight - 8 - el.offsetHeight))
      return prev.left === left && prev.top === top ? prev : { left, top }
    }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [x, y, up])
  useEffect(() => holdWindowDrag(), [])   // a click in the header closes it too
  const setRef = (el: HTMLDivElement | null) => {
    own.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) ref.current = el
  }
  return (
    <div
      ref={setRef}
      role="menu"
      aria-label={ariaLabel}
      className={className ? `orfeo-modal-glow ${className}` : 'orfeo-modal-glow'}
      style={{
        position: 'fixed', top: pos.top, left: pos.left,
        background: 'linear-gradient(var(--bg-tooltip), var(--bg-tooltip)) var(--bg-modal)', border: '1px solid var(--accent-amber-strong)',
        borderRadius: 'var(--radius-md)',
        zIndex: 9500, minWidth, overflow: 'hidden', padding: '4px 0',
        '--_modal-shadow': 'var(--elevation-popover)',
      } as React.CSSProperties}
    >
      {children}
    </div>
  )
})

// ── ContextMenuItem — replaces the old MENU_ITEM_STYLE + a hand-written
// onMouseEnter/onMouseLeave pair on every single button (both call sites
// mutated DOM style directly, identically, per item). Hover is real React
// state here instead, and `danger` swaps the hover color to the same red
// Delete already used, without every caller needing to know that token. ────
export function ContextMenuItem({ onClick, disabled, danger, on, height, children }: {
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  on?: boolean
  height?: number
  children: ReactNode
}) {
  const [hover, setHover] = useState(false)
  const active = hover && !disabled
  const radio = on !== undefined
  return (
    <button
      role={radio ? 'menuitemradio' : 'menuitem'}
      aria-checked={radio ? !!on : undefined}
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        width: '100%', padding: '8px 14px',
        ...(height !== undefined ? { height } : {}),
        background: active ? 'var(--bg-tile)' : 'none',
        border: 'none',
        color: active ? (danger ? 'var(--status-protected)' : 'var(--text-amber)') : on ? 'var(--text-amber)' : 'var(--text-default)',
        fontWeight: on ? 600 : 400,
        fontSize: 'var(--text-xs)',
        textAlign: 'left', cursor: disabled ? 'default' : 'pointer',
        display: 'flex', alignItems: 'center', gap: 8,
        opacity: disabled ? 0.4 : 1,
        transition: 'background 0.1s, color 0.1s',
      }}
    >
      {children}
    </button>
  )
}

// ── The header moves the window when dragged, so Windows keeps every press there for
// itself and the page never hears of it: an open list didn't close from a click in
// the header (20. 12., the user). While one is open the header takes clicks instead. ──
let held = 0
export function holdWindowDrag(): () => void {
  held++
  document.body.dataset.headerClicks = ''
  let done = false
  return () => { if (done) return; done = true; if (--held === 0) delete document.body.dataset.headerClicks }
}

// ── Dismissal for menus: a click outside (the header too), Esc, focus loss, and
// shortly after the pointer leaves it. ─────────
/** `onLeave`: also close shortly after the pointer leaves (right-click menus);
 *  panels you work in (practice mode's) stay until a click outside or Esc.
 *  `anchor`: the button that opened it, which closes it by itself when clicked.
 *  `close` may be a new function on every draw: the listening goes on without a
 *  break. (It used to start over each time, and in a bar that follows the song
 *  that's every frame: clicks slipped through while playing. 20. 12., the user) */
export function useMenuDismiss(open: boolean, ref: RefObject<HTMLElement | null>, onClose: () => void, onLeave = true, anchor: HTMLElement | null = null) {
  const latest = useRef(onClose)
  latest.current = onClose
  useEffect(() => {
    if (!open) return
    const close = () => latest.current()
    const letGo = holdWindowDrag()
    let leaveTimer: ReturnType<typeof setTimeout> | null = null
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) close() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    const onMove = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node)) { if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = null } }
      else if (onLeave && !leaveTimer) leaveTimer = setTimeout(close, 900)
    }
    const id = setTimeout(() => {
      window.addEventListener('pointerdown', onDown, true)
      window.addEventListener('pointermove', onMove, true)
      window.addEventListener('keydown', onKey, true)
      window.addEventListener('blur', close)
    }, 0)
    return () => {
      letGo()
      clearTimeout(id); if (leaveTimer) clearTimeout(leaveTimer)
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', close)
    }
  }, [open, ref, onLeave, anchor])
}

export function ContextMenuDivider() {
  return <div style={{ borderTop: '1px solid var(--border2)', margin: '4px 0' }} />
}

export function ContextMenuLabel({ children }: { children: ReactNode }) {
  return (
    <div style={{ padding: '6px 14px 2px', fontSize: 9, fontWeight: 600, color: 'var(--accent-amber-icon-dim)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
      {children}
    </div>
  )
}
