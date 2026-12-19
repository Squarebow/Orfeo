/**
 * FloatingKeyboard — horizontally resizable, draggable panel.
 * Height auto-fits to keyboard content — no fixed height, no empty space.
 * Width-only resize; keyboard height follows proportionally via its own ResizeObserver.
 */
import { useEffect, useRef, useState, useCallback, type CSSProperties } from 'react'
import { X, Pin } from 'lucide-react'
import { useStore } from '../../store'
import Keyboard from './Keyboard'
import KeyboardControls from './KeyboardControls'
import OrfeoMark from '../OrfeoMark'
import { DragGrip, ResizeGrip } from '../DragGrip'
import Tooltip from '../Tooltip'
import { getPianoRollCenterX, getPlaybarY } from '../../utils/modalAnchors'
import { modalCloseButtonStyle, modalCloseButtonHoverColor, modalCloseButtonIdleColor } from '../../utils/modalCloseButtonStyle'
import { useClampPositionOnZoom } from '../../hooks/useClampPositionOnZoom'
import { SMALL_KEYBOARD_GAP } from './SmallKeyboardSpace'
import { t } from '../../utils/i18n'
import { isPortableSize, portableFloatWidth, FLOAT_MAX_W } from '../../utils/keyLayout'

const DEFAULT_W = 860
const MIN_W = 650
const MAX_W = FLOAT_MAX_W
const HANDLE_PX = 8

// Where a small (25 / 37 / 49-key) keyboard was left, for this session: it
// reopens there after a switch to 61 / 73 / 88 and back (user, 2. 12. 2026)
let smallPos: { x: number; y: number } | null = null

export default function FloatingKeyboard() {
  const setKeyboardMode = useStore((s) => s.setKeyboardMode)
  // 25 / 37 / 49 keys: always floating, a fixed width that gives keys of a
  // normal size (utils/keyLayout.ts), no resizing, no Dock or Close
  const keyboardSize = useStore((s) => s.keyboardSize)
  const fixedW = isPortableSize(keyboardSize) ? portableFloatWidth(keyboardSize) : null

  // ── Default position: horizontally centered on the piano roll, bottom
  // edge aligned to the (fixed-ratio) playbar line — set once at open time,
  // never recalculated on side-panel toggle. y is finalized once height is
  // known (below); x can be computed immediately from the known default width. ──
  const [pos, setPos] = useState(() => (fixedW && smallPos) ? { ...smallPos } : ({ x: Math.round(getPianoRollCenterX() - (fixedW ?? DEFAULT_W) / 2), y: -1 }))
  const [w, setW]     = useState(DEFAULT_W)
  const width         = fixedW ?? w
  // a new size keeps the window's centre where it was
  const prevWidth     = useRef(width)
  useEffect(() => {
    const d = prevWidth.current - width
    prevWidth.current = width
    if (d) setPos(p => ({ ...p, x: Math.round(Math.max(0, Math.min(window.innerWidth - width, p.x + d / 2))) }))
  }, [width])
  const panelRef      = useRef<HTMLDivElement>(null)
  const initialised   = useRef(false)
  useClampPositionOnZoom(pos, setPos, panelRef)

  // a small keyboard: tell the piano roll how tall it is (it leaves room under
  // its Playbar, SmallKeyboardSpace.tsx), and remember where it is
  const setFloatKeyboardH = useStore((s) => s.setFloatKeyboardH)
  useEffect(() => {
    const el = panelRef.current
    if (!fixedW || !el) { setFloatKeyboardH(null); return }
    const ro = new ResizeObserver(() => setFloatKeyboardH(el.offsetHeight))
    ro.observe(el)
    setFloatKeyboardH(el.offsetHeight)
    return () => { ro.disconnect(); setFloatKeyboardH(null) }
  }, [fixedW !== null, setFloatKeyboardH])
  useEffect(() => { if (fixedW && pos.y >= 0) smallPos = pos }, [pos, fixedW])

  const dragState = useRef<{
    type: 'move' | 'resize-e' | 'resize-w'
    startX: number
    startY: number
    startW: number
    startPosX: number
    startPosY: number
  } | null>(null)

  // Set initial Y on first render so panel's bottom edge sits on the playbar
  // line; a small keyboard sits below it instead, at the bottom of the window
  // (the roll makes room: SmallKeyboardSpace.tsx), or where it was left
  useEffect(() => {
    if (initialised.current) return
    initialised.current = true
    const h = panelRef.current?.offsetHeight ?? 220
    if (fixedW && pos.y >= 0) return
    if (fixedW) setPos(p => ({ ...p, y: Math.round(Math.max(44, Math.min(getPlaybarY() + SMALL_KEYBOARD_GAP, window.innerHeight - h - SMALL_KEYBOARD_GAP))) }))
    else setPos(p => ({ ...p, y: Math.max(44, getPlaybarY() - h) }))
  }, [])

  const onMouseMove = useCallback((e: MouseEvent) => {
    const ds = dragState.current
    if (!ds) return

    if (ds.type === 'move') {
      const panelW = panelRef.current?.offsetWidth ?? w
      const panelH = panelRef.current?.offsetHeight ?? 220
      setPos({
        x: Math.max(0, Math.min(window.innerWidth - panelW, ds.startPosX + (e.clientX - ds.startX))),
        // 44, not 0 — keeps the top edge clear of the 40px titleBarOverlay
        // (electron/main.ts) where Windows draws its own window controls on
        // top of everything in the DOM.
        y: Math.max(44, Math.min(window.innerHeight - panelH, ds.startPosY + (e.clientY - ds.startY))),
      })
      return
    }

    const dx = e.clientX - ds.startX
    if (ds.type === 'resize-e') {
      setW(Math.max(MIN_W, Math.min(MAX_W, ds.startW + dx)))
    } else if (ds.type === 'resize-w') {
      const newW = Math.max(MIN_W, Math.min(MAX_W, ds.startW - dx))
      setW(newW)
      setPos(p => ({ ...p, x: ds.startPosX + (ds.startW - newW) }))
    }
  }, [])

  const onMouseUp = useCallback(() => { dragState.current = null }, [])

  useEffect(() => {
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [onMouseMove, onMouseUp])

  const startMove = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-no-drag]')) return
    e.preventDefault()
    dragState.current = { type: 'move', startX: e.clientX, startY: e.clientY, startW: w, startPosX: pos.x, startPosY: pos.y }
  }

  const startResizeE = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation()
    dragState.current = { type: 'resize-e', startX: e.clientX, startY: e.clientY, startW: w, startPosX: pos.x, startPosY: pos.y }
  }

  const startResizeW = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation()
    dragState.current = { type: 'resize-w', startX: e.clientX, startY: e.clientY, startW: w, startPosX: pos.x, startPosY: pos.y }
  }

  return (
    <div
      ref={panelRef}
      role="region"
      aria-label={t`Floating virtual keyboard`}
      className="orfeo-modal-glow app-no-drag"
      style={{
        position: 'fixed',
        left: pos.x,
        top: pos.y,
        width,
        // NO fixed height — shrinks to content
        zIndex: 200,
        background: 'var(--bg-modal-header)',
        border: '1px solid var(--state-hover-bg)',
        borderRadius: 10,
        overflow: 'hidden',
        userSelect: dragState.current ? 'none' : 'auto',
        display: 'flex',
        flexDirection: 'column',
        '--_modal-shadow': 'var(--elevation-floating-light)',
      } as CSSProperties}
    >
      {/* Resize handles (not on 25 / 37 / 49 keys) */}
      {!fixedW && <div onMouseDown={startResizeW} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: HANDLE_PX, cursor: 'ew-resize', zIndex: 10 }} />}
      {!fixedW && <div onMouseDown={startResizeE} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: HANDLE_PX, cursor: 'ew-resize', zIndex: 10 }} />}
      {!fixedW && <ResizeGrip style={{ zIndex: 11 }} />}

      {/* Title bar */}
      <div
        onMouseDown={startMove}
        style={{
          height: 36,
          background: 'var(--bg-modal-header)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 var(--space-3)',
          cursor: 'grab',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <DragGrip />
          <OrfeoMark height={22} />
          <span style={{ fontFamily: 'var(--font-ui)', fontSize: 9, fontWeight: 700, color: 'var(--text-amber)', letterSpacing: '0.14em', textTransform: 'uppercase' }}>
            {t`Keyboard`}
          </span>
        </div>
        {!fixedW && <div style={{ display: 'flex', gap: 'var(--space-1)' }} data-no-drag="true">
          <Tooltip title={t`Dock keyboard`} description={t`Reattaches the keyboard to the bottom of the window.`}>
          <button
            onClick={() => setKeyboardMode('docked')}
            data-no-drag="true"
            style={{ width: 18, height: 18, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 'var(--radius-sm)', transition: 'color 0.12s' }}
            onMouseEnter={e => e.currentTarget.style.color = 'var(--text-amber)'}
            onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
          >
            <Pin size={10} strokeWidth={1.8} />
          </button>
          </Tooltip>
          <Tooltip title={t`Close`} description={t`Docks the keyboard back to the bottom of the window.`}>
          <button
            onClick={() => setKeyboardMode('docked')}
            data-no-drag="true"
            style={modalCloseButtonStyle}
            onMouseEnter={e => e.currentTarget.style.color = modalCloseButtonHoverColor}
            onMouseLeave={e => e.currentTarget.style.color = modalCloseButtonIdleColor}
          >
            <X size={14} strokeWidth={1.8} />
          </button>
          </Tooltip>
        </div>}
      </div>

      {/* Content — height determined by children, no flex-grow */}
      <div data-no-drag="true">
        <Keyboard />
        <KeyboardControls />
      </div>
    </div>
  )
}
