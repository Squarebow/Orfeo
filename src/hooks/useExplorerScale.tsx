import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useStore } from '../store'
import { getKeyboardHeaderTop } from '../utils/modalAnchors'
import { explorerFitScale, explorerCornerScale } from '../utils/explorerScale'

// ── How big an Explorer is drawn (rules in utils/explorerScale.ts), shared by
// the Chord and Scales Explorers. `frameRef` is the Explorer's outer box, the
// one placed on screen and not itself zoomed: its size is the drawn size.
// fit() measures it and shrinks the Explorer just enough to clear the chord
// display (never past the size set by hand); the corner sets a size by hand.
export function useExplorerScale(which: 'chord' | 'scale', frameRef: RefObject<HTMLElement | null>, open: boolean, top: number) {
  const [scale, setScale] = useState(() => useStore.getState().explorerScales[which])
  const scaleRef = useRef(scale)
  scaleRef.current = scale

  /** Shrinks to fit above the chord display; returns the scale and the height it gives */
  const fit = useCallback((): { scale: number; height: number } => {
    const el = frameRef.current
    const kept = useStore.getState().explorerScales[which]
    if (!el) { setScale(kept); return { scale: kept, height: 0 } }
    const natural = el.getBoundingClientRect().height / scaleRef.current
    const s = Math.min(kept, explorerFitScale(natural, top, getKeyboardHeaderTop()))
    scaleRef.current = s
    setScale(s)
    return { scale: s, height: natural * s }
  }, [frameRef, which, top])

  // the window or the app zoom changing size: fit again
  const [viewH, setViewH] = useState(() => window.innerHeight)
  useEffect(() => {
    if (!open) return
    // once the resizing has settled and the keyboard below is in its new place
    let timer: ReturnType<typeof setTimeout> | undefined
    const onResize = () => {
      setViewH(window.innerHeight)
      clearTimeout(timer)
      timer = setTimeout(() => fit(), 200)
    }
    window.addEventListener('resize', onResize)
    return () => { window.removeEventListener('resize', onResize); clearTimeout(timer) }
  }, [open, fit])

  // the bottom-right corner: the top-left stays, the Explorer keeps its shape
  const startResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation()
    const el = frameRef.current
    if (!el) return
    const { width: w, height: h } = el.getBoundingClientRect()
    const start = scaleRef.current, sx = e.clientX, sy = e.clientY
    const body = document.body.style, prev = { cursor: body.cursor, select: body.userSelect }
    body.cursor = 'nwse-resize'; body.userSelect = 'none'
    const onMove = (ev: MouseEvent) => setScale(scaleRef.current = explorerCornerScale(start, w, h, ev.clientX - sx, ev.clientY - sy))
    const onUp = () => {
      window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp)
      body.cursor = prev.cursor; body.userSelect = prev.select
      useStore.getState().setExplorerScale(which, scaleRef.current)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [frameRef, which])

  // double-click the corner: back to the size it opens at (full size where it fits)
  const resetScale = useCallback(() => {
    useStore.getState().setExplorerScale(which, 1)
    return fit()
  }, [which, fit])

  /** Max height for the zoomed inner box, so the drawn height stays within `share` of the window */
  const maxHeight = (share: number) => (viewH * share) / scale

  return { scale, fit, startResize, resetScale, maxHeight }
}

/** The bottom-right corner to resize an Explorer by: the same grip and hit area
 *  as the Settings window's. Placed inside the Explorer's outer box. */
export function ExplorerResizeCorner({ onMouseDown, onDoubleClick }: { onMouseDown: (e: React.MouseEvent) => void; onDoubleClick: () => void }) {
  return (
    <>
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden
        style={{ position: 'absolute', right: 5, bottom: 5, pointerEvents: 'none', color: 'var(--text-dimmest)' }}>
        <path d="M9 3 3 9M9 7 7 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
      <div onMouseDown={onMouseDown} onDoubleClick={onDoubleClick} aria-hidden
        style={{ position: 'absolute', right: -8, bottom: -8, width: 16, height: 16, cursor: 'nwse-resize' }} />
    </>
  )
}
