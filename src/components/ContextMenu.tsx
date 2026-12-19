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
    if (el) setPos(placeMenu(x, up ? y - el.offsetHeight : y, el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight))
  }, [x, y, up])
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
export function ContextMenuItem({ onClick, disabled, danger, children }: {
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  children: ReactNode
}) {
  const [hover, setHover] = useState(false)
  const active = hover && !disabled
  return (
    <button
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        width: '100%', padding: '8px 14px',
        background: active ? 'var(--bg-tile)' : 'none',
        border: 'none',
        color: active ? (danger ? 'var(--status-protected)' : 'var(--text-amber)') : 'var(--text-default)',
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

// ── Dismissal for menus that live in the top bar — clicks on its window-drag
// area never reach the page at all, so besides outside-click / Esc / focus
// loss the menu also closes shortly after the pointer leaves it. ─────────
/** `onLeave`: also close shortly after the pointer leaves (right-click menus);
 *  panels you work in (practice mode's) stay until a click outside or Esc */
export function useMenuDismiss(open: boolean, ref: RefObject<HTMLElement | null>, close: () => void, onLeave = true) {
  useEffect(() => {
    if (!open) return
    let leaveTimer: ReturnType<typeof setTimeout> | null = null
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close() }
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
      clearTimeout(id); if (leaveTimer) clearTimeout(leaveTimer)
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', close)
    }
  // close is expected to be stable in intent; re-binding on identity is harmless
  }, [open, ref, close, onLeave])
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
