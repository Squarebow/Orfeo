import type { CSSProperties } from 'react'
import { GripVertical, HandleBottomRight } from 'lucide-react'

// ── The two marks every window shares ────────────────────────────────────────
// DragGrip: first thing in the header of anything you can move (windows, cards,
// floating bars). ResizeGrip: in the bottom right corner of anything you can
// resize. Both only show what the window does; the dragging is the window's own.

export function DragGrip({ size = 13, style }: { size?: number; style?: CSSProperties }) {
  return <GripVertical size={size} strokeWidth={1.75} aria-hidden style={{ flexShrink: 0, color: 'var(--text-muted)', cursor: 'grab', ...style }} />
}

export function ResizeGrip({ size = 12, style }: { size?: number; style?: CSSProperties }) {
  return <HandleBottomRight size={size} strokeWidth={1.75} aria-hidden style={{ position: 'absolute', right: 3, bottom: 3, pointerEvents: 'none', color: 'var(--text-muted)', ...style }} />
}
