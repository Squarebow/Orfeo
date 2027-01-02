import React, { useEffect, useRef, useState } from 'react'
import { handColouredTracks } from '../../utils/handColouredTracks'
import { practicePartHand } from '../../utils/handColors'
import { Application, Graphics } from 'pixi.js'
import type { Track } from '@tonejs/midi'
import { useStore, playbarOn } from '../../store'
import { isBlackKey } from '../../utils/midiParser'
import { buildKeyLayoutViewPx, type KeyLayout, type KeyView } from '../../utils/keyLayout'
import { startKeyView, foldRange, foldIntoRange } from '../../utils/keyView'
import { rollView } from '../../utils/keyLayout'
import { NES } from '../../utils/noteEditorState'
import {
  cmdAddNote, cmdRemoveNotes, cmdSetRangeVelocity, midiToEditableCopy, copyHandTagsOntoEditBuffer,
  type ToneNote,
} from '../../utils/noteEditorCommands'
import NoteLengthLabel from '../NoteEditor/NoteLengthLabel'
import { gridStep, snapStart, snapLength, snapStartBefore } from '../../utils/snapGrid'
import { borderPieces, markPulse } from '../../utils/editMarks'
import { cmdJoinNotes } from '../../utils/joinNotes'
import { noteLabelText, resolveSa } from '../../utils/noteNames'
import { PENCIL_CURSOR } from '../../utils/cursors'
import type { Hand } from '../../types'
import { HAND_LH_CSS, HAND_RH_CSS, nameCss, nameHex } from '../../utils/handColors'
import { shownColour, shownCss, shownMark, needsEdge, lightNotes } from '../../theme/noteShades'
import { HitEffectsRenderer } from './HitEffects'
import { drainHitEffects } from '../../utils/hitEffectQueue'
import { isOnRoll } from '../../utils/trackShown'
import { usePractice, practisedHand as practisedHandOf } from '../../practice/practiceMode'
import { useReview } from '../../practice/reviewState'
import { useLeadInStart } from '../../practice/leadIn'
import { reviewMarks, REVIEW_COLORS } from '../../practice/review'
import { t } from '../../utils/i18n'
import { PLAYHEAD_RATIO, hitLineY, rollGeometry, yAtTime, timeAtY, shownTimes, soundsUntil, firstSounding } from '../../utils/rollGeometry'
import { placeMenuIn } from '../ContextMenu'
import { getPianoRollAreaRect, getKeyboardHeaderTop } from '../../utils/modalAnchors'

const NOTE_RADIUS      = 3
const MIN_NOTE_H       = 4
const RESIZE_ZONE_PX   = 6
const DRAG_THRESHOLD   = 4
// ── Velocity lane (edit mode, toggled on demand) — one thin bar per note of
// whichever track is currently soloed for edit, aligned to the same X/pitch
// position as the falling notes and keyboard (one continuous vertical line
// through keyboard key → note → velocity bar). Height is computed live each
// frame as the piano-roll canvas height minus the playhead Y — it covers the
// whole area below the playhead, not a fixed strip; that's the area that's
// visually "spent" once a note has fallen through anyway, and playback is
// paused while editing regardless. Bars only reflect whatever's in the same
// live time-window the falling view already computes — no independent pan/
// zoom to browse the rest of a soloed track's notes while paused; a real
// secondary time-axis mini-editor (closer to Signal/Ableton/Logic's lane)
// is the flagged upgrade if that's ever wanted. ───────────────────────────
const VELOCITY_BAR_W   = 5
const VELOCITY_LANE_HEIGHT_BOOST = 60   // extra px on top of the playhead-derived height

// ── Canvas/PixiJS colors + fonts resolved from CSS custom properties ─────────
// PixiJS Graphics.fill({color}) needs a numeric 0xRRGGBB and Canvas2D ctx.fillStyle
// needs a literal color string — neither can resolve a var() string directly, so
// these are resolved once from index.css tokens via getComputedStyle (see
// resolvePianoRollColorsFromCSS, called on mount) — index.css stays the single
// source of truth; these are just its canvas-usable cache. Defaults here only
// cover the sliver of first render before the mount effect runs. Same pattern as
// ChannelStrip.tsx / MasterStrip.tsx. FONT_UI_STR/FONT_MONO_STR exist for the
// same reason — ctx.font can't resolve var(--font-ui)/var(--font-mono) either.
let HAND_LH_COLOR       = 0x6270a5   // --hand-lh
let HAND_RH_COLOR       = 0xcb636c   // --hand-rh
let SEL_NOTE_COLOR       = 0xffffff   // --note-select-outline — selected/dragged notes
let EDITED_NOTE_COLOR    = 0xffd84a   // --note-edited-outline — edited notes
let ADDED_NOTE_COLOR     = 0x4fd0ff   // --note-added-outline — added notes
let SEL_MARQUEE_COLOR    = 0x7788aa   // --note-marquee-blue — drag-select rectangle
let KEY_ROW_COLOR        = 0x171720   // --pianoroll-key-row — white-key row shading
let KEY_ROW_DARK_COLOR   = 0x0d0d10   // --bg-modal-header (near-match snap) — black-key row shading
let OCTAVE_DIVIDER_COLOR = 0x2e2e48   // --pianoroll-octave-divider
let PLAYHEAD_COLOR       = 0xc6c8c8   // --text-default
let NOTE_HIGHLIGHT_COLOR = 0xffffff   // --text-white (near-match snap) — note top-edge highlight strip
let CANVAS_BG_COLOR      = 0x0f0f12   // --bg-modal-header (near-match snap) — non-warm PixiJS floor
let HAND_EDGE_ALPHA      = 0.55       // --roll-hand-edge — the thin left/right hand edge on each note

let FONT_UI_STR                = "'Inter', sans-serif"           // --font-ui
let FONT_MONO_STR              = "'IBM Plex Mono', monospace"   // --font-mono
let HAND_AMBER_HEX_STR         = '#e8a027'   // --roll-accent (string form, for Canvas2D fillStyle)
let BARLINE_COLOR             = '#1e1e38'   // --pianoroll-barline
let BAR_PILL_BG_COLOR         = '#0d0d18'   // --bg-row (near-match snap)
let BAR_PILL_TEXT_DARK_COLOR  = '#0f0f12'   // --bg-modal-header (near-match snap)
let NOTE_LABEL_COLOR          = 'rgba(255,255,255,0.85)'   // --roll-label
let VELOCITY_BAR_HEX_STR      = '#8080cc'   // --merge-badge-text (same blue as MidiEditor's Undo-merge icon)

function hexVarToNumber(raw: string, fallback: number): number {
  const h = raw.trim().replace('#', '')
  if (h.length !== 6 && h.length !== 3) return fallback
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h
  const n = parseInt(full, 16)
  return Number.isNaN(n) ? fallback : n
}

// A track's colour as drawn on this theme's note area, and whether it needs the
// thin edge there (asked for every note of every frame, so remembered)
const _noteNums = new Map<string, number>(), _pale = new Map<number, boolean>()
function noteNum(hex: string): number {
  let n = _noteNums.get(hex)
  if (n === undefined) { n = parseInt(shownColour(hex).replace('#', ''), 16); _noteNums.set(hex, n) }
  return n
}
function paleNote(n: number): boolean {
  let p = _pale.get(n)
  if (p === undefined) { p = needsEdge('#' + n.toString(16).padStart(6, '0')); _pale.set(n, p) }
  return p
}

function resolvePianoRollColorsFromCSS() {
  _noteNums.clear(); _pale.clear()
  const cs = getComputedStyle(document.documentElement)
  const readNum = (name: string, fallback: number) => {
    const raw = cs.getPropertyValue(name).trim()
    return raw ? hexVarToNumber(raw, fallback) : fallback
  }
  const readStr = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback

  HAND_LH_COLOR        = readNum('--hand-lh', HAND_LH_COLOR)
  HAND_RH_COLOR        = readNum('--hand-rh', HAND_RH_COLOR)
  SEL_NOTE_COLOR       = readNum('--note-select-outline', SEL_NOTE_COLOR)
  EDITED_NOTE_COLOR    = readNum('--note-edited-outline', EDITED_NOTE_COLOR)
  ADDED_NOTE_COLOR     = readNum('--note-added-outline', ADDED_NOTE_COLOR)
  SEL_MARQUEE_COLOR    = readNum('--note-marquee-blue', SEL_MARQUEE_COLOR)
  KEY_ROW_COLOR        = readNum('--pianoroll-key-row', KEY_ROW_COLOR)
  KEY_ROW_DARK_COLOR   = readNum('--roll-row-dark', KEY_ROW_DARK_COLOR)
  OCTAVE_DIVIDER_COLOR = readNum('--pianoroll-octave-divider', OCTAVE_DIVIDER_COLOR)
  PLAYHEAD_COLOR       = readNum('--roll-playhead', PLAYHEAD_COLOR)
  NOTE_HIGHLIGHT_COLOR = readNum('--roll-note-highlight', NOTE_HIGHLIGHT_COLOR)
  CANVAS_BG_COLOR      = readNum('--roll-bg', CANVAS_BG_COLOR)
  const edge = parseFloat(cs.getPropertyValue('--roll-hand-edge'))
  if (Number.isFinite(edge)) HAND_EDGE_ALPHA = edge

  FONT_UI_STR              = readStr('--font-ui', FONT_UI_STR)
  FONT_MONO_STR            = readStr('--font-mono', FONT_MONO_STR)
  HAND_AMBER_HEX_STR       = readStr('--roll-accent', HAND_AMBER_HEX_STR)
  BARLINE_COLOR            = readStr('--pianoroll-barline', BARLINE_COLOR)
  BAR_PILL_BG_COLOR        = readStr('--roll-bar-pill-bg', BAR_PILL_BG_COLOR)
  BAR_PILL_TEXT_DARK_COLOR = readStr('--roll-bar-pill-text', BAR_PILL_TEXT_DARK_COLOR)
  NOTE_LABEL_COLOR         = readStr('--roll-label', NOTE_LABEL_COLOR)
  VELOCITY_BAR_HEX_STR     = readStr('--roll-velocity-bar', VELOCITY_BAR_HEX_STR)
}

// ── FlatNote — used for the main render O(log N) binary search ────────────────
// noteRef — the editor's own note, only there in edit mode (its finger and hint)
interface FlatNote { midi: number; time: number; duration: number; trackIndex: number; hand?: Hand; noteRef?: ToneNote; src?: { finger?: number } }

// ── EditFlatNote — actual @tonejs/midi Note references for edit hit-testing ───
interface EditFlatNote {
  note:       ToneNote
  track:      Track
  key:        KeyLayout
  topY:       number   // screen Y of the note's visual top (= note END time)
  botY:       number   // screen Y of the note's visual bottom (= note START time)
  noteH:      number   // clamped height
  trackIndex: number
  color:      number   // track color as hex int
}

// ── EditDragState ─────────────────────────────────────────────────────────────
interface EditDragState {
  mode:              'note-move' | 'note-resize-end' | 'note-resize-start' | 'selection-move'
  note:              ToneNote
  track:             Track
  trackIndex:        number   // parsedTrack.index — for per-channel audio preview
  origTime:          number
  origDuration:      number
  origTicks:         number
  origDurationTicks: number
  origMidi:          number
  origNoteX:         number
  startClientX:      number
  startClientY:      number
  axis:              'time' | 'pitch' | null
  selectionSnapshot?: Array<{ note: ToneNote; origTime: number; origTicks: number; origMidi: number }>
  // Set true only once real drag distance is exceeded (see the jitter gate
  // in onEditMove): a plain click changes nothing.
  moved?:            boolean
  downAt:            number   // Date.now() at the press — see held in drawEditOverlay
}

interface EditMarqueeState {
  startX: number; startY: number; endX: number; endY: number; additive: boolean
}

// ── Lasso — paint-select: a note is added the instant the drag path
// crosses it, not only if fully enclosed (unlike marquee). Points kept only
// for the visible trail; hit-testing happens per-segment as the pointer moves. ──
interface EditLassoState {
  points: { x: number; y: number }[]
  additive: boolean
}

interface EditPanState {
  startClientX: number
  startClientY: number
  startTime:    number
}

export interface ContextMenuOption {
  label: string
  onClick: () => void
  destructive?: boolean
  disabled?: boolean
  swatchColor?: string   // small colored square before the label — LH/RH assign entries
}

export interface ContextMenuState {
  x: number
  y: number
  options: ContextMenuOption[]
}

// ── The note menu opens whole, over the roll: upwards when there's no room
// below the click, and in a very low roll it scrolls. Placed before it's drawn.
function placeNoteMenu(el: HTMLDivElement | null): void {
  const roll = el && getPianoRollAreaRect()
  if (!el || !roll) return
  const area = { left: roll.left, top: roll.top, right: roll.right, bottom: Math.min(roll.bottom, getKeyboardHeaderTop()) }
  el.style.maxHeight = `${Math.max(80, area.bottom - area.top - 12)}px`
  el.style.boxSizing = 'border-box'
  el.style.overflowY = 'auto'
  const at = placeMenuIn(parseFloat(el.style.left), parseFloat(el.style.top), el.offsetWidth, el.offsetHeight, area)
  el.style.left = `${at.left}px`
  el.style.top = `${at.top}px`
}

// ── xToMidi — screen X → MIDI pitch via key layout ───────────────────────────
function xToMidi(x: number, layout: KeyLayout[], midiMin: number, midiMax: number): number {
  for (let m = midiMax; m >= midiMin; m--) {
    if (!isBlackKey(m)) continue
    const k = layout[m - midiMin]
    if (k && x >= k.x && x < k.x + k.width) return m
  }
  for (let m = midiMin; m <= midiMax; m++) {
    if (isBlackKey(m)) continue
    const k = layout[m - midiMin]
    if (k && x >= k.x && x < k.x + k.width) return m
  }
  return midiMin
}

// ── LoopOverlay — amber band + draggable boundary lines over the waterfall ────
function LoopOverlay() {
  const loopStart          = useStore(s => s.loopStart)
  const loopEnd            = useStore(s => s.loopEnd)
  const loopRegionActive   = useStore(s => s.loopRegionActive)
  const currentTime        = useStore(s => s.currentTime)
  const zoomLevel          = useStore(s => s.zoomLevel)
  const noteEditorActive   = useStore(s => s.noteEditorActive)
  const midi               = useStore(s => s.midi)
  const checkingHands      = useStore(s => s.handCheck !== null)
  const leadIn             = useLeadInStart()
  // the hit line moves with the playbar and the keyboard: the loop follows it
  useStore(playbarOn)
  useStore(s => s.keyboardTopY)

  const overlayRef  = useRef<HTMLDivElement>(null)
  /** where the notes sit on the roll now: the loop is drawn and dragged by the same rule */
  const loopGeometry = () => {
    const s = useStore.getState()
    const r = overlayRef.current?.getBoundingClientRect()
    const H = r?.height || 1
    return rollGeometry(H, s.zoomLevel, hitLineY(H, r?.top ?? 0, playbarOn(s), s.keyboardTopY))
  }
  // the roll's height, measured: the loop waits for it (before it, a first
  // frame would place the loop by a 1-pixel roll), and redraws when it changes
  const [rollH, setRollH] = useState(0)
  useEffect(() => {
    const el = overlayRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setRollH(el.getBoundingClientRect().height))
    ro.observe(el)
    setRollH(el.getBoundingClientRect().height)
    return () => ro.disconnect()
  }, [])
  const draggingRef = useRef<'start' | 'end' | null>(null)
  const newDragRef  = useRef<{ anchorTime: number } | null>(null)
  const [mousePos,  setMousePos]  = useState<{ x: number; y: number } | null>(null)

  // ── Global mouse handlers — drag logic + cursor tooltip tracking ──────────
  useEffect(() => {
    const yToTime = (clientY: number): number => {
      const el = overlayRef.current
      if (!el) return 0
      const rect = el.getBoundingClientRect()
      const y = Math.max(0, Math.min(rect.height, clientY - rect.top))
      return timeAtY(loopGeometry(), useStore.getState().currentTime, y)
    }
    const onMove = (e: MouseEvent) => {
      const st  = useStore.getState()
      const dur = st.midi?.duration ?? Infinity
      const which = draggingRef.current
      if (which) {
        const t  = Math.max(0, Math.min(dur, yToTime(e.clientY)))
        const ls = st.loopStart ?? 0
        const le = st.loopEnd   ?? 0
        if (which === 'end') st.setLoopRegion(ls, Math.max(t, ls + 0.01))
        else                 st.setLoopRegion(Math.min(t, le - 0.01), le)
        return
      }
      const nd = newDragRef.current
      if (nd) {
        const t     = Math.max(0, Math.min(dur, yToTime(e.clientY)))
        const start = Math.min(nd.anchorTime, t)
        const end   = Math.max(nd.anchorTime, t)
        if (end - start > 0.01) st.setLoopRegion(start, end)
        return
      }
      // Track position for cursor tooltip: only when the roll itself is under
      // the mouse, not a window or strip lying over it (17. 12.: the hint
      // showed all over the Lesson arranger)
      const el = overlayRef.current
      if (el) {
        if (e.target instanceof Node && el.contains(e.target)) {
          setMousePos({ x: e.clientX, y: e.clientY })
        } else {
          setMousePos(null)
        }
      }
    }
    const onUp = () => { draggingRef.current = null; newDragRef.current = null }
    // Right-click anywhere over the overlay clears the loop region
    const onContextMenu = (e: MouseEvent) => {
      const el = overlayRef.current
      // in the Note Editor, right-click belongs to the notes (Assign to Left Hand…)
      if (!el || useStore.getState().noteEditorActive) return
      // the roll itself, not a window over it (a right-click there kept clearing the loop)
      if (e.target instanceof Node && el.contains(e.target)) {
        e.preventDefault()
        useStore.getState().clearLoopRegion()
      }
    }
    window.addEventListener('mousemove',   onMove)
    window.addEventListener('mouseup',     onUp)
    window.addEventListener('contextmenu', onContextMenu)
    return () => {
      window.removeEventListener('mousemove',   onMove)
      window.removeEventListener('mouseup',     onUp)
      window.removeEventListener('contextmenu', onContextMenu)
    }
  }, [])

  const handleOverlayMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!e.altKey) return   // plain click/drag is reserved for other roll interactions
    e.preventDefault()
    const el = overlayRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top))
    newDragRef.current = { anchorTime: timeAtY(loopGeometry(), useStore.getState().currentTime, y) }
  }

  const handleWrap = (pct: number): React.CSSProperties => ({
    position: 'absolute', left: 0, right: 0,
    top: `${pct}%`, height: 12,
    transform: 'translateY(-6px)',
    cursor: 'ns-resize', pointerEvents: 'auto',
    display: 'flex', alignItems: 'center',
  })

  const hasSelection = loopStart !== null && loopEnd !== null && rollH > 0
  // the same rule as the notes (utils/rollGeometry.ts), in % of the roll's height
  void zoomLevel
  const g = loopGeometry()
  const timeToPct    = (t: number) => yAtTime(g, currentTime, t) / (rollH || 1) * 100

  const topPct    = hasSelection ? Math.max(0, Math.min(100, timeToPct(loopEnd!)))   : 0
  const botPct    = hasSelection ? Math.max(0, Math.min(100, timeToPct(loopStart!))) : 0
  const heightPct = botPct - topPct
  // practice mode's lead-in bar, just before the loop: fainter, as it isn't counted
  const leadPct   = hasSelection && leadIn !== null ? Math.max(0, Math.min(100, timeToPct(leadIn))) : botPct

  const amber     = loopRegionActive ? 'var(--accent-amber-loop-border)' : 'var(--accent-amber-loop-border-dim)'
  const amberFill = loopRegionActive ? 'var(--accent-amber-active-bg)'   : 'var(--accent-amber-loop-fill-dim)'

  // Tooltip visibility: only while a region is actively selected — showing
  // it on every hover over the roll (even with nothing selected yet) read
  // as a permanent, naggy tooltip.
  // (a hint, so it follows Settings › Appearance › Tooltips; this redraws on every mouse move anyway)
  const showTooltip = !!midi && !noteEditorActive && hasSelection && mousePos !== null && useStore.getState().tooltipsEnabled

  // Edit mode disables loop overlay pointer events to pass them to PixiJS.
  // While checking hands passage by passage, the passage's loop still shows
  // and the notes inside stay editable; only its two edges take the mouse,
  // so a passage that is wrong for longer than Orfeo marked can be widened
  // (or narrowed) by dragging, as in playback.
  if (noteEditorActive) {
    // the box itself always stays: its height is measured on it, and once it was
    // gone the loop never came back after the editor closed (19. 12.: the region
    // vanished after Fix notes while the sound still looped)
    if (!checkingHands || !hasSelection || heightPct <= 0) return <div ref={overlayRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
    const edge = (which: 'start' | 'end', pct: number) => (
      <div
        onMouseDown={e => { e.preventDefault(); e.stopPropagation(); draggingRef.current = which }}
        style={handleWrap(pct)}
      >
        <div style={{ width: '100%', height: 2, background: amber }} />
      </div>
    )
    return (
      <div ref={overlayRef} style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: `${topPct}%`, height: `${heightPct}%`, background: amberFill }} />
        {edge('end', topPct)}
        {edge('start', botPct)}
      </div>
    )
  }

  return (
    <div
      ref={overlayRef}
      onMouseDown={handleOverlayMouseDown}
      onDoubleClick={() => useStore.getState().clearLoopRegion()}
      style={{
        position: 'absolute', inset: 0, overflow: 'hidden',
        pointerEvents: 'auto',
        cursor: 'crosshair',
      }}
    >
      {leadPct > botPct && (
        <div style={{
          position: 'absolute', left: 0, right: 0, top: `${botPct}%`, height: `${leadPct - botPct}%`,
          background: 'var(--accent-amber-loop-fill-dim)', pointerEvents: 'none',
        }} />
      )}
      {hasSelection && heightPct > 0 && (<>
        <div style={{
          position: 'absolute', left: 0, right: 0,
          top: `${topPct}%`, height: `${heightPct}%`,
          background: amberFill, pointerEvents: 'none',
        }} />
        <div
          onMouseDown={e => { e.preventDefault(); e.stopPropagation(); draggingRef.current = 'end' }}
          onDoubleClick={e => { e.stopPropagation(); useStore.getState().clearLoopRegion() }}
          style={handleWrap(topPct)}
        >
          <div style={{ width: '100%', height: 2, background: amber }} />
        </div>
        <div
          onMouseDown={e => { e.preventDefault(); e.stopPropagation(); draggingRef.current = 'start' }}
          onDoubleClick={e => { e.stopPropagation(); useStore.getState().clearLoopRegion() }}
          style={handleWrap(botPct)}
        >
          <div style={{ width: '100%', height: 2, background: amber }} />
        </div>
      </>)}

      {/* ── Cursor tooltip — hints drag and right-click ── */}
      {showTooltip && mousePos && (
        <div style={{
          position: 'fixed',
          left: mousePos.x + 14,
          top:  mousePos.y + 14,
          pointerEvents: 'none',
          zIndex: 99999,
          background: 'var(--bg-tooltip)',
          border: '1px solid var(--accent-amber-strong)',
          borderRadius: 4,
          padding: '4px 8px',
          display: 'flex', flexDirection: 'column', gap: 2,
          whiteSpace: 'nowrap',
        }}>
          <span style={{
            fontFamily: 'var(--font-ui)', fontSize: 9, fontWeight: 700,
            textTransform: 'uppercase', letterSpacing: '0.08em',
            color: 'var(--accent-amber-tooltip-text)',
          }}>
            {t`Loop region set`}
          </span>
          <span style={{ fontFamily: 'var(--font-ui)', fontSize: 10, color: 'var(--text-tooltip-secondary)' }}>
            {t`Drag to reorder, right-click to clear`}
          </span>
        </div>
      )}
    </div>
  )
}

export default function PianoRoll() {
  const containerRef      = useRef<HTMLDivElement>(null)
  const appRef            = useRef<Application | null>(null)
  const gridRef           = useRef<Graphics | null>(null)
  const notesRef          = useRef<Graphics | null>(null)
  const playheadRef       = useRef<Graphics | null>(null)
  const overlayCanvasRef  = useRef<HTMLCanvasElement | null>(null)
  const overlayCtxRef     = useRef<CanvasRenderingContext2D | null>(null)
  const velocityCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const velocityCtxRef    = useRef<CanvasRenderingContext2D | null>(null)
  const keyLayoutRef      = useRef<KeyLayout[]>([])
  const hitEffectsRef     = useRef<HitEffectsRenderer | null>(null)
  const storeRef          = useRef(useStore.getState())
  // ── Redraw gating — the ticker below only pays for a full drawFrame() when
  // something drawFrame actually reads has changed, instead of unconditionally
  // every tick. Starts true so the first tick performs the initial draw.
  const dirtyRef          = useRef(true)
  // the key view the grid was last drawn for ("v0/vw/lo/hi"): it glides
  // between keyboard sizes (utils/keyView.ts), and the grid follows it
  const lastKeySizeRef    = useRef<string>('')
  const lastMidiRef       = useRef<any>(null)
  const flatNotesRef      = useRef<FlatNote[]>([])
  const soundsUntilRef    = useRef<number[]>([])   // goes with flatNotesRef (rollGeometry.ts › soundsUntil)
  // ── Tracks whose notes are ALL the same hand — i.e. a genuine "split into
  // two tracks" output (Piano LH / Piano RH). These always render in the
  // fixed hand colors regardless of the Left/Right Hand setting; a single
  // mixed-hand track only does that when the setting is on. ─────────────────
  const homogeneousHandTracksRef = useRef<Set<number>>(new Set())
  const barStartsRef      = useRef<number[]>([])
  // ── Shared between wheel-handler effect and PixiJS-closure drag handlers ──────
  const editDragActiveRef = useRef(false)

  // ── Note-name tooltip for notes too small to show inline text ────────────────
  const [editTooltip, setEditTooltip] = useState<{ x: number; y: number; label: React.ReactNode; tall?: boolean } | null>(null)

  // ── Unified right-click context menu — replaces instant-delete. Options
  // depend on tool/selection at click time (see onEditContext). ────────────
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const contextMenuRef = useRef<ContextMenuState | null>(null)
  useEffect(() => { contextMenuRef.current = contextMenu }, [contextMenu])
  useEffect(() => {
    if (!contextMenu) return
    const close = () => setContextMenu(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [contextMenu])

  useEffect(() => useStore.subscribe((s) => {
    const prev = storeRef.current
    storeRef.current = s
    // Hand colours (Settings › Appearance): refresh the canvas cache, redraw
    if (s.handColorLH !== prev.handColorLH || s.handColorRH !== prev.handColorRH) {
      HAND_LH_COLOR = hexVarToNumber(s.handColorLH, HAND_LH_COLOR)
      HAND_RH_COLOR = hexVarToNumber(s.handColorRH, HAND_RH_COLOR)
      dirtyRef.current = true
    }
    // Mirrors the fields drawFrame() destructures from the store (below), plus
    // currentTime — needed so a paused scrub/seek still redraws even though the
    // ticker's playbackState check alone wouldn't catch it (during actual
    // playback currentTime changes every tick too, but that's harmless since
    // the playbackState check already forces a redraw every tick then).
    if (
      s.midi !== prev.midi ||
      s.currentTime !== prev.currentTime ||
      s.tracks !== prev.tracks ||
      s.mutedOnRoll !== prev.mutedOnRoll ||
      s.detectedKey !== prev.detectedKey ||
      s.zoomLevel !== prev.zoomLevel ||
      s.keyboardSize !== prev.keyboardSize ||
      s.keyboardOctave !== prev.keyboardOctave ||
      s.keyView !== prev.keyView ||
      s.showBarNumbers !== prev.showBarNumbers ||
      s.barStarts !== prev.barStarts ||
      s.noteEditorActive !== prev.noteEditorActive ||
      playbarOn(s) !== playbarOn(prev) ||
      s.keyboardTopY !== prev.keyboardTopY ||
      s.hitEffectsEnabled !== prev.hitEffectsEnabled ||
      s.hitEffectPattern !== prev.hitEffectPattern ||
      s.hitEffectBloomThreshold !== prev.hitEffectBloomThreshold ||
      s.hitEffectBloomIntensity !== prev.hitEffectBloomIntensity ||
      s.hitEffectBloomSpread !== prev.hitEffectBloomSpread ||
      s.hitEffectColor !== prev.hitEffectColor ||
      s.noteColourBy !== prev.noteColourBy ||
      s.playbackState !== prev.playbackState
    ) dirtyRef.current = true
  }), [])
  // a theme change: read the colours again (the note area's own lines can differ) and redraw
  useEffect(() => {
    const onTheme = () => { resolvePianoRollColorsFromCSS(); lastKeySizeRef.current = ''; dirtyRef.current = true }
    window.addEventListener('orfeo-theme', onTheme)
    return () => window.removeEventListener('orfeo-theme', onTheme)
  }, [])
  // the practice review: its passage and take change what's drawn
  useEffect(() => useReview.subscribe(() => { dirtyRef.current = true }), [])

  // ── Wheel to scrub — disabled in edit mode ───────────────────────────────────
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (editDragActiveRef.current) return
      const { midi, currentTime, playbackState } = useStore.getState()
      if (!midi) return
      // Shift = fine control (small step), plain wheel = coarse (unchanged).
      // Was inverted (shift = 10s, bigger) — fine scrubbing had no way in.
      // 0.15s was still too coarse to land inside a single note in a dense
      // passage — narrowed to 0.03s so each tick is a small nudge, not a jump.
      const step  = e.shiftKey ? 0.03 : 2
      const delta = e.deltaY > 0 ? -step : step
      const newTime = Math.max(0, Math.min(midi.duration, currentTime + delta))
      if (playbackState === 'playing') {
        useStore.setState({ playbackState: 'paused' })
        setTimeout(() => useStore.setState({ currentTime: newTime, playbackState: 'playing' }), 20)
      } else {
        useStore.setState({ currentTime: newTime })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // ── PixiJS canvas init ───────────────────────────────────────────────────────
  useEffect(() => {
    resolvePianoRollColorsFromCSS()
    if (!containerRef.current) return
    const el = containerRef.current
    const app = new Application()
    let roInstance: ResizeObserver
    let dprQuery: MediaQueryList | null = null
    let onDprChangeHandler: (() => void) | null = null
    // Set by the cleanup. app.init is async: in development React runs this
    // effect, its cleanup, and the effect again — the first init finishing
    // after its cleanup used to build a second, invisible piano roll that
    // drew into the same velocity lane and handled every key a second time
    let disposed = false
    let offEditKey: (() => void) | null = null

    app.init({
      background: CANVAS_BG_COLOR,
      width:  el.clientWidth  || 800,
      height: el.clientHeight || 600,
      antialias:   true,
      resolution:  window.devicePixelRatio || 1,
      autoDensity: true,
    }).then(() => {
      if (disposed || !containerRef.current) { app.destroy(false); return }
      el.appendChild(app.canvas)
      appRef.current = app

      // ── Canvas2D overlay for bar number labels ────────────────────────────
      const overlay = document.createElement('canvas')
      overlay.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none'
      overlay.width  = el.clientWidth  || 800
      overlay.height = el.clientHeight || 600
      el.appendChild(overlay)
      overlayCanvasRef.current = overlay
      overlayCtxRef.current    = overlay.getContext('2d')

      // ── Canvas2D velocity lane — edit-mode only, hidden otherwise ─────────
      const velCanvas = document.createElement('canvas')
      velCanvas.style.cssText = 'position:absolute;left:0;bottom:0;display:none'
      velCanvas.width  = el.clientWidth || 800
      velCanvas.height = Math.round((el.clientHeight || 600) * (1 - PLAYHEAD_RATIO)) + VELOCITY_LANE_HEIGHT_BOOST
      el.appendChild(velCanvas)
      velocityCanvasRef.current = velCanvas
      velocityCtxRef.current    = velCanvas.getContext('2d')

      const grid     = new Graphics()
      const barLines = new Graphics()   // bar dividers — behind notes, above key grid
      const notes    = new Graphics()
      const reviewG  = new Graphics()   // practice review marks — above the notes
      const playhead = new Graphics()
      const editG    = new Graphics()   // edit overlay — must be last (on top)
      app.stage.addChild(grid)
      app.stage.addChild(barLines)
      app.stage.addChild(notes)
      app.stage.addChild(reviewG)
      app.stage.addChild(playhead)
      const hitEffects = new HitEffectsRenderer(app.stage)   // above playhead, below edit overlay
      hitEffectsRef.current = hitEffects
      app.stage.addChild(editG)
      gridRef.current     = grid
      notesRef.current    = notes
      playheadRef.current = playhead

      // ── Edit mode state — lives in closure, shared by drawFrame + pointer handlers ──
      let editFlatNotes:        EditFlatNote[]  = []
      let editSelectedNotes:    Set<ToneNote>   = new Set()
      let editNewNotes:         Set<ToneNote>   = NES.newNotes   // reference to singleton set
      let editDrag:             EditDragState | null   = null
      let editMarquee:          EditMarqueeState | null = null
      let editLasso:            EditLassoState | null   = null
      let editPan:              EditPanState | null      = null
      let lastGlissandoMidi:    number | null   = null
      let prevNoteEditorActive: boolean         = false

      // ── Velocity lane state — bars rebuilt each draw from the current
      // selection; drag state tracks which note (if any) is being adjusted. ──
      let velBars: { note: ToneNote; x: number; w: number }[] = []
      let velDragNote:      ToneNote | null = null
      let velHoverNote:     ToneNote | null = null   // bar under the cursor (brighter + value label)
      let velDragStartY     = 0
      let velDragStartVel   = 0
      // ── Group velocity drag — dragging any bar that's part of a multi-note
      // selection shifts every selected note's velocity by the same delta,
      // instead of just the one bar under the pointer. Preserves whatever
      // relative shape the selection already has (a crescendo stays a
      // crescendo, just moved up/down as a block) rather than flattening it
      // to one value — for that, see the "Flatten Velocity" context-menu
      // action below, which uses cmdSetRangeVelocity instead. null outside
      // a group drag (plain single-note drag, unchanged from before). ──────
      let velDragGroup: Map<ToneNote, number> | null = null

      // ── snapTick — quantize a tick value to the grid ──────────────────────
      // (a new note; a dragged one goes through utils/snapGrid.ts). null = Snap off.
      const gridNow = (): number | null => NES.snapRef.current
        ? gridStep((NES.editMidi as any)?.header?.ppq ?? 480, NES.quantizeDivisorRef.current ?? 8) : null
      const snapTick = (tick: number): number => {
        const step = gridNow()
        return Math.max(0, step ? Math.round(tick / step) * step : tick)
      }

      // ── syncNoteTimes — update note.time and note.duration from ticks ─────
      // @tonejs/midi does NOT auto-sync these; we must update them explicitly.
      // Uses NES.editMidi.header (not ParsedMidi which has no header).
      const syncNoteTimes = (note: ToneNote) => {
        const header = (NES.editMidi as any)?.header
        if (!header) return
        note.time     = header.ticksToSeconds(note.ticks)
        note.duration = header.ticksToSeconds(note.ticks + note.durationTicks) - note.time
      }

      // ── buildEditFlatNotes — rebuild hit-testable note list from NES.editMidi ──
      // Uses NES.editMidi (real @tonejs/midi Tracks/Notes) for edit operations.
      // Position-based mapping: NES.editMidi.tracks[i] ↔ parsedMidi.tracks[i].
      const buildEditFlatNotes = (
        py: number, pps: number, currentTime: number,
        midiMin: number, midiMax: number, transpose: number,
      ) => {
        editFlatNotes = []
        const editMidi = NES.editMidi as any
        if (!editMidi) return

        const { tracks } = storeRef.current
        const parsedMidi = storeRef.current.midi as any
        const trackMap = new Map<number, { visible: boolean; muted: boolean; solo: boolean; color: string; practicePart?: boolean; practiceHand?: 'L' | 'R' }>()
        for (const t of tracks) trackMap.set(t.index, t)
        const hasSolo = tracks.some((t: any) => t.solo)

        const { from: visStart, to: visEnd } = shownTimes({ py, pps, ahead: 0 }, currentTime, app.screen.height)
        const totalKeys = midiMax - midiMin + 1

        // Mirror parseMidiBuffer's empty-track filter so position-based index mapping stays in sync
        const nonEmptyEditTracks = (editMidi.tracks as any[]).filter((t: any) => t.notes.length > 0)
        for (let i = 0; i < nonEmptyEditTracks.length; i++) {
          const track    = nonEmptyEditTracks[i]
          const parsedIdx = parsedMidi?.tracks?.[i]?.index ?? i
          const ts = trackMap.get(parsedIdx)
          if (!ts || !isOnRoll(ts, hasSolo)) continue   // same gate as drawFrame (trackShown.ts)
          const color = parseInt(shownColour(ts.color ?? '#e8a027').replace('#', ''), 16)

          for (const note of track.notes) {
            if (note.time + note.duration < visStart) continue
            if (note.time > visEnd) break

            const idx = (note.midi + transpose) - midiMin
            if (idx < 0 || idx >= totalKeys) continue
            const key = keyLayoutRef.current[idx]
            if (!key) continue

            const topY  = py - (note.time + note.duration - currentTime) * pps
            const botY  = py - (note.time - currentTime) * pps
            const noteH = Math.max(botY - topY, MIN_NOTE_H)

            // Prune stale newNotes entries (e.g. after undo of add)
            if (!track.notes.includes(note)) editNewNotes.delete(note)

            editFlatNotes.push({ note, track, key, topY, botY, noteH, trackIndex: parsedIdx, color })
          }
        }
      }

      // ── editHitTest — find top-most note under pointer ────────────────────
      const editHitTest = (cx: number, cy: number): EditFlatNote | null => {
        for (let i = editFlatNotes.length - 1; i >= 0; i--) {
          const ef = editFlatNotes[i]
          const { key, topY, botY, noteH } = ef
          const actualBot = topY + noteH
          if (cx >= key.x - 2 && cx < key.x + key.width + 2 &&
              cy >= topY - 2 && cy < actualBot + 2) return ef
        }
        return null
      }

      // ── drawEditOverlay — selection highlights + new-note blink ──────────
      const drawEditOverlay = (
        py: number, pps: number, currentTime: number,
        midiMin: number, midiMax: number, transpose: number,
      ) => {
        editG.clear()
        if (!storeRef.current.noteEditorActive || !NES.editMidi) return

        // Rebuild flat notes every frame — ensures drag-move preview is always current.
        buildEditFlatNotes(py, pps, currentTime, midiMin, midiMax, transpose)

        // Pulsate selected-note border via sine wave — driven purely by wall-clock time,
        // no extra state needed since drawFrame already runs on rAF every frame.
        const pulse = markPulse(Date.now())
        // The player's own colours and border (Settings › Editing), read every frame so a change shows at once
        const marks = storeRef.current.editMarks
        const selColor = marks.selected ? hexVarToNumber(marks.selected, SEL_NOTE_COLOR) : SEL_NOTE_COLOR
        const editedColor = marks.edited ? hexVarToNumber(marks.edited, EDITED_NOTE_COLOR) : EDITED_NOTE_COLOR
        const addedColor = marks.added ? hexVarToNumber(marks.added, ADDED_NOTE_COLOR) : ADDED_NOTE_COLOR
        const screenH = app.screen.height

        // Edited and added: the player's border, 3px off the note (1px was hard
        // to see on short notes); every piece of a colour in one path, so one
        // fill draws them all. An added note stays "added" however it's changed.
        // A note being held shows its border straight away, instead of the
        // selection line; a quick click (120 ms) only selects, without a flash.
        const held = new Set<ToneNote>()
        if (editDrag && (editDrag.moved || Date.now() - editDrag.downAt > 120)) {
          held.add(editDrag.note)
          for (const s of editDrag.selectionSnapshot ?? []) held.add(s.note)
        }
        for (const added of [false, true]) {
          let any = false
          for (const { note, key, topY, noteH } of editFlatNotes) {
            if (added ? !editNewNotes.has(note) : editNewNotes.has(note) || !(NES.editedNotes.has(note) || held.has(note))) continue
            for (const p of borderPieces(key.x - 3, topY - 4, key.width + 6, noteH + 8, marks.border, 0, screenH)) { editG.rect(p.x, p.y, p.w, p.h); any = true }
          }
          if (any) editG.fill({ color: added ? addedColor : editedColor, alpha: marks.pulse ? pulse : 0.95 })
        }

        // Selected: a pulsing line, just outside the border when
        // the note is edited or added too, so both show
        for (const { note, key, topY, noteH } of editFlatNotes) {
          if (!editSelectedNotes.has(note) || held.has(note)) continue
          const out = editNewNotes.has(note) || NES.editedNotes.has(note) ? 3 : 0
          editG.roundRect(key.x - 2 - out, topY - 3 - out, key.width + 4 + out * 2, noteH + 6 + out * 2, NOTE_RADIUS + out)
          editG.stroke({ color: selColor, width: 2, alpha: pulse })
        }

        // ── Marquee selection rectangle ──────────────────────────────────────
        if (editMarquee) {
          const mx = Math.min(editMarquee.startX, editMarquee.endX)
          const my = Math.min(editMarquee.startY, editMarquee.endY)
          const mw = Math.abs(editMarquee.endX - editMarquee.startX)
          const mh = Math.abs(editMarquee.endY - editMarquee.startY)
          editG.rect(mx, my, mw, mh)
          editG.fill({ color: SEL_MARQUEE_COLOR, alpha: 0.07 })
          editG.rect(mx, my, mw, mh)
          editG.stroke({ color: SEL_MARQUEE_COLOR, width: 1, alpha: 0.45 })
        }

        // ── Lasso paint-select trail ──────────────────────────────────────────
        if (editLasso && editLasso.points.length > 1) {
          editG.moveTo(editLasso.points[0].x, editLasso.points[0].y)
          for (let i = 1; i < editLasso.points.length; i++) {
            editG.lineTo(editLasso.points[i].x, editLasso.points[i].y)
          }
          editG.stroke({ color: SEL_MARQUEE_COLOR, width: 2, alpha: 0.6 })
        }
      }

      // ── Static grid: black key shading + octave dividers ──────────────────
      const drawGrid = (W: number, H: number, view: KeyView, midiMin: number, midiMax: number) => {
        grid.clear()
        keyLayoutRef.current = buildKeyLayoutViewPx(W, view, midiMin, midiMax)
        const kl = keyLayoutRef.current

        for (let m = midiMin; m <= midiMax; m++) {
          if (isBlackKey(m)) continue
          const key = kl[m - midiMin]
          if (!key) continue
          grid.rect(key.x, 0, key.width, H)
          grid.fill({ color: KEY_ROW_COLOR, alpha: 1 })
        }
        for (let m = midiMin; m <= midiMax; m++) {
          if (!isBlackKey(m)) continue
          const key = kl[m - midiMin]
          if (!key) continue
          grid.rect(Math.round(key.x), 0, Math.round(key.width), H)
          grid.fill({ color: KEY_ROW_DARK_COLOR, alpha: 1 })
        }
        for (let m = midiMin; m <= midiMax; m++) {
          if (m % 12 !== 0) continue
          const key = kl[m - midiMin]
          if (!key) continue
          grid.rect(Math.round(key.x), 0, 1, H)
          grid.fill({ color: OCTAVE_DIVIDER_COLOR, alpha: 1 })
        }
      }

      // ── Shared resize path — CSS size + device pixel ratio ─────────────────
      // Tracks the CSS width/height/DPR we last resized TO, not Pixi's own
      // app.screen.* — PixiJS's TextureSource.resize() rounds to a whole
      // device pixel and reports back width = roundedPixels / resolution,
      // which at a fractional DPR (Windows scaling at 125%/150%/175%)
      // essentially never matches the raw CSS size exactly. The old code
      // compared against app.screen.* directly, so it looked "resized" on
      // literally every tick and bailed out before ever drawing a note —
      // that's the piano-roll freeze this fixes. Comparing against what WE
      // last asked for instead is an exact match once nothing has actually
      // changed. Also keeps the bar-number overlay and velocity-lane 2D
      // canvases in step: their backing store is sized in real device
      // pixels (`Math.round(cssSize * dpr)`) while their CSS size stays the
      // same, with a matching ctx.setTransform so the existing drawing code
      // keeps working entirely in CSS px — otherwise both look soft at any
      // scaling above 100%. ───────────────────────────────────────────────
      let lastSizeW = -1, lastSizeH = -1, lastSizeDpr = 0

      const applyResize = (cw: number, ch: number, dpr: number) => {
        app.renderer.resize(cw, ch, dpr)
        lastSizeW = cw; lastSizeH = ch; lastSizeDpr = dpr

        const sv = storeRef.current
        const { view: syncView, lo: syncMin, hi: syncMax } = rollView(sv.keyView, sv.keyViewLo, sv.keyViewHi)
        drawGrid(cw, ch, syncView, syncMin, syncMax)

        if (overlayCanvasRef.current) {
          const oc = overlayCanvasRef.current
          oc.width  = Math.round(cw * dpr)
          oc.height = Math.round(ch * dpr)
          oc.style.width  = cw + 'px'
          oc.style.height = ch + 'px'
          overlayCtxRef.current?.setTransform(dpr, 0, 0, dpr, 0, 0)
        }
        if (velocityCanvasRef.current) {
          const vc = velocityCanvasRef.current
          const cssVelH = Math.round(ch * (1 - PLAYHEAD_RATIO)) + VELOCITY_LANE_HEIGHT_BOOST
          vc.width  = Math.round(cw * dpr)
          vc.height = Math.round(cssVelH * dpr)
          vc.style.width  = cw + 'px'
          vc.style.height = cssVelH + 'px'
          velocityCtxRef.current?.setTransform(dpr, 0, 0, dpr, 0, 0)
        }
        dirtyRef.current = true
      }

      // ── Live Windows-scaling / DPR change ───────────────────────────────
      // `resolution` is fixed at app.init() time — without this, changing
      // Windows display scaling while Orfeo is already open would leave the
      // roll drawn at the old ratio until something else forces a resize
      // (previously: a restart). A matchMedia resolution query only ever
      // matches once for a given dppx value, so it's re-armed after every
      // fire rather than being a persistent listener. ────────────────────
      const armDprWatch = () => {
        dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
        onDprChangeHandler = onDprChange
        dprQuery.addEventListener('change', onDprChangeHandler, { once: true })
      }
      const onDprChange = () => {
        const cw = el.clientWidth, ch = el.clientHeight
        if (cw > 0 && ch > 0) applyResize(cw, ch, window.devicePixelRatio || 1)
        armDprWatch()
      }
      armDprWatch()

      // ── Main render loop ──────────────────────────────────────────────────
      const drawFrame = () => {
        const cw = el.clientWidth, ch = el.clientHeight
        const dpr = window.devicePixelRatio || 1
        if (cw > 0 && ch > 0 && (cw !== lastSizeW || ch !== lastSizeH || dpr !== lastSizeDpr)) {
          applyResize(cw, ch, dpr)
        }

        const { midi, currentTime, tracks, detectedKey, zoomLevel, keyboardSize, keyboardOctave, keyView: kv, keyViewLo: kvLo, keyViewHi: kvHi, showBarNumbers, barStarts: storeBars, noteEditorActive, keyboardTopY, hitEffectsEnabled, hitEffectPattern, hitEffectBloomThreshold, hitEffectBloomIntensity, hitEffectBloomSpread, hitEffectColor } = storeRef.current
        const transpose   = (detectedKey as any)?.transpose ?? 0
        const playbarVisible = playbarOn(storeRef.current)   // practice mode may decide it for itself
        // a portable keyboard's lanes stay as narrow as a 61-key keyboard's
        const { view: keyView, lo: keyViewLo, hi: keyViewHi } = rollView(kv, kvLo, kvHi)
        const W = app.screen.width, H = app.screen.height
        // ── Hit-line Y position — fixed 80% line by default (unchanged), or the
        // live keyboard top edge when the playbar is hidden. `pps` (pixels per
        // second, i.e. how fast/compressed notes fall) always derives from the
        // FIXED ratio regardless — only where the line/notes visually land
        // moves, per the feature's own scope ("only where the trigger
        // threshold is read from", not how notes are drawn or fall).
        // One rule (utils/rollGeometry.ts): the top edge shows the same moment
        // ahead with or without the playbar; with it off the notes fall a
        // little further, to the keyboard's top edge (issue #61)
        const { py, pps } = rollGeometry(H, zoomLevel, hitLineY(H, playbarVisible ? 0 : el.getBoundingClientRect().top, playbarVisible, keyboardTopY))
        const midiMin = keyViewLo, midiMax = keyViewHi
        const totalKeys   = midiMax - midiMin + 1
        // portable keyboards: notes past the edges move onto them by octaves,
        // fainter (never in the Note Editor, where a note must sit on its own key)
        const fold = noteEditorActive ? null : foldRange({ keyboardSize, keyboardOctave })

        const viewKey = `${keyView.v0}/${keyView.vw}/${midiMin}/${midiMax}`
        if (viewKey !== lastKeySizeRef.current) {
          lastKeySizeRef.current = viewKey
          drawGrid(W, H, keyView, midiMin, midiMax)
        }

        // ── Note-hit visual effects (Phase 2) — spawn from the same trigger as
        // the key glow (drained queue, see utils/hitEffectQueue.ts), positioned
        // at the hit note's key X and the CURRENT hit line's Y (playbar or
        // keyboard-derived, per Phase 1 above) — so the effect always lands
        // exactly where the glow itself is. Skipped entirely when the setting
        // is off. Each spawned effect drives its own lifecycle via GSAP from
        // here on — nothing to poll per-frame from this loop.
        if (hitEffectsEnabled) {
          hitEffects.setBloomParams({ threshold: hitEffectBloomThreshold, intensity: hitEffectBloomIntensity, spread: hitEffectBloomSpread })
          const hits = drainHitEffects()
          // hitEffectColor overrides the particle color only — leaves the queued
          // per-track color (and the key glow, a separate render path) untouched.
          const overrideHex = hitEffectColor ? parseInt(hitEffectColor.replace('#', ''), 16) : null
          for (const hit of hits) {
            const hm = fold && (hit.midi < fold.min || hit.midi > fold.max) ? foldIntoRange(hit.midi, fold.min, fold.max) : hit.midi
            const idx = hm - midiMin
            if (idx < 0 || idx >= totalKeys) continue
            const key = keyLayoutRef.current[idx]
            if (!key) continue
            const colorHex = overrideHex ?? parseInt(hit.color.replace('#', ''), 16)
            hitEffects.spawn(hitEffectPattern, key.x + key.width / 2, py, colorHex)
          }
        }

        // ── Edit mode enter/exit — create or destroy NES.editMidi ────────────
        if (noteEditorActive && !prevNoteEditorActive) {
          const rawBuffer = (midi as any)?._unmovedRaw ?? (midi as any)?._raw   // never the practice-only moved notes (practice/handsApart.ts)
          if (rawBuffer && !NES.editMidi) {
            NES.editMidi = midiToEditableCopy(rawBuffer)
            copyHandTagsOntoEditBuffer(midi, NES.editMidi)
          }
          NES.needsFlatRebuild = true
          // Prime GM channel programs via a silent SMF player so notes preview
          // on the correct instrument before the user presses Play for the first time.
          ;(window as any).__orfeoWarmupEditChannels?.()
        }
        if (!noteEditorActive && prevNoteEditorActive) {
          NES.editMidi = null
          lastMidiRef.current = null   // force rebuild from ParsedMidi on exit
          app.canvas.style.cursor = 'default'
        }
        prevNoteEditorActive = noteEditorActive

        // ── After edit commands: rebuild flatNotesRef from NES.editMidi ──────
        if (noteEditorActive && NES.needsFlatRebuild) {
          NES.needsFlatRebuild = false
          if (NES.editMidi) {
            const parsedMidi = storeRef.current.midi as any
            const flat: FlatNote[] = []
            const homogeneous = new Set<number>()
            // Mirror parseMidiBuffer's empty-track filter so position-based index mapping stays in sync
            const nonEmpty = ((NES.editMidi as any).tracks as any[]).filter((t: any) => t.notes.length > 0)
            for (let i = 0; i < nonEmpty.length; i++) {
              const et = nonEmpty[i]
              const parsedIdx = parsedMidi?.tracks?.[i]?.index ?? i
              let allSameHand: Hand | null | undefined = undefined
              for (const note of et.notes) {
                // .hand must travel here — omitting it (as this rebuild did
                // before) silently falls every note back to the track's
                // default color while editing, hiding any hand-coloring
                // (algorithm's or a manual Assign LH/RH) for the whole
                // session, even though NES.editMidi's notes carry it fine. ──
                flat.push({ midi: note.midi, time: note.time, duration: note.duration, trackIndex: parsedIdx, hand: note.hand, noteRef: note })
                if (allSameHand === null) continue
                if (!note.hand) { allSameHand = null; continue }
                if (allSameHand === undefined) allSameHand = note.hand
                else if (allSameHand !== note.hand) allSameHand = null
              }
              if (et.notes.length > 0 && allSameHand) homogeneous.add(parsedIdx)
            }
            flat.sort((a, b) => a.time - b.time)
            flatNotesRef.current = flat
            soundsUntilRef.current = soundsUntil(flat)
            homogeneousHandTracksRef.current = homogeneous
          } else {
            lastMidiRef.current = null   // fallback: let the normal path rebuild
          }
        }

        app.renderer.background.color = CANVAS_BG_COLOR

        playhead.clear()
        if (playbarVisible) {
          playhead.rect(0, py, W + 1, 2)
          playhead.fill({ color: PLAYHEAD_COLOR, alpha: 0.90 })
        }

        notes.clear()
        reviewG.clear()

        const ctx = overlayCtxRef.current
        const ov  = overlayCanvasRef.current
        if (ctx && ov) ctx.clearRect(0, 0, ov.width, ov.height)

        if (!midi) { editG.clear(); return }

        // every note that reaches the screen, top edge to bottom edge (notes
        // starting in the top sixth used to be left out: an empty band, #61)
        const { from: visStart, to: visEnd } = shownTimes({ py, pps, ahead: 0 }, currentTime, H)

        // ── Rebuild flat note array once per MIDI file load (or after edit) ──
        // Skipped entirely while actively editing — the edit-mode rebuild
        // above already owns flatNotesRef then, built from NES.editMidi
        // (which carries in-progress edits the store's midi doesn't have
        // yet). Without this guard, a Save & Reload mid-session replaces
        // the store's midi object, which flips this condition true and
        // silently overwrites the correct just-edited colors with whatever
        // the freshly reloaded file's own tags say — even one frame of that
        // is visible as edits "reverting" right after save. lastMidiRef is
        // reset to null on edit-mode exit (see above), so this still
        // rebuilds fresh the moment editing actually ends. ────────────────
        if (midi !== lastMidiRef.current && !noteEditorActive) {
          lastMidiRef.current = midi
          const flat: FlatNote[] = []
          const homogeneous = new Set<number>()
          for (const track of midi.tracks) {
            let allSameHand: Hand | null | undefined = undefined
            for (const note of track.notes) {
              flat.push({ midi: note.midi, time: note.time, duration: note.duration, trackIndex: track.index, hand: note.hand, src: note })
              if (allSameHand === null) continue
              if (!note.hand) { allSameHand = null; continue }
              if (allSameHand === undefined) allSameHand = note.hand
              else if (allSameHand !== note.hand) allSameHand = null
            }
            if (track.notes.length > 0 && allSameHand) homogeneous.add(track.index)
          }
          flat.sort((a, b) => a.time - b.time)
          flatNotesRef.current = flat
          soundsUntilRef.current = soundsUntil(flat)
          homogeneousHandTracksRef.current = homogeneous
        }

        barStartsRef.current = storeBars

        const trackMap = new Map<number, { visible: boolean; muted: boolean; solo: boolean; color: string; practicePart?: boolean; practiceHand?: 'L' | 'R'; practiceOnRoll?: boolean }>()
        for (const t of tracks) trackMap.set(t.index, t)
        const hasSolo = tracks.some((t: any) => t.solo)
        const practiceOn = usePractice.getState().active
        // the tracks whose notes show their hands (the piano you'd play)
        const handTracks = handColouredTracks(midi, tracks)
        // notes by their name (Settings › Appearance › Theme); practice mode always shows the hands
        const byName = storeRef.current.noteColourBy === 'name' && !practiceOn

        const flat     = flatNotesRef.current
        const startIdx = firstSounding(soundsUntilRef.current, visStart)
        // practice mode, one hand: the other hand's track plays along, drawn faded
        const practisedHand = usePractice.getState().active ? practisedHandOf() : 'B'
        // fingering: the numbers on the notes in the Note Editor, where you set
        // them (in practice mode they're on the keyboard: practice/keyFingers.ts)
        const showFingers = noteEditorActive && NES.showFingersRef.current
        const fingerMarks: { x: number; y: number; f: number; hint?: boolean }[] = []
        const hintsOn = useStore.getState().fingerHints
        for (let i = startIdx; i < flat.length; i++) {
          const note = flat[i]
          if (note.time > visEnd) break
          if (note.time + note.duration < visStart) continue

          const ts = trackMap.get(note.trackIndex)
          // a band keyboard shown for its harmony (practice mode's band panel): faded, its own colour
          const bandKeys = practiceOn && !!ts?.practiceOnRoll && !ts.practicePart
          if (ts && !bandKeys && !isOnRoll(ts, hasSolo)) continue   // what's on the roll: eye, mute and solo — mute kept on with Muted tracks stay on the roll (trackShown.ts)

          let shownMidi = note.midi + transpose
          let folded = false
          if (fold && (shownMidi < fold.min || shownMidi > fold.max)) {
            shownMidi = foldIntoRange(shownMidi, fold.min, fold.max)
            folded = true
          }
          const idx = shownMidi - midiMin
          if (idx < 0 || idx >= totalKeys) continue
          const key = keyLayoutRef.current[idx]
          if (!key) continue

          // ── Hand coloring — fixed LH/RH tokens, not per-track palette. A track
          // that's a genuine split output (every note same hand — Piano LH/RH)
          // always renders in these colors. A single mixed-hand track only does
          // when Left/Right Hand mode is on; off, it falls back to the track's
          // own color — same contract as resolveHandAwareColor() (handColors.ts),
          // which Keyboard.tsx calls directly; this is a numeric-color PixiJS
          // reimplementation of the same rule, not an independent one. Non-piano
          // notes (no hand tag) keep their normal per-track palette color throughout.
          const isSplitTrack = homogeneousHandTracksRef.current.has(note.trackIndex)
          const trackColorNum = noteNum(ts?.color ?? '#e8a027')
          // The piano you'd play shows its hands, by itself (handColouredTracks.ts);
          // the Note Editor's own Reassign-hands toggle only ADDS to that (hand
          // colours on the track being edited, and Assign LH/RH). ───────
          const handColoringOn = handTracks.has(note.trackIndex) || (noteEditorActive && NES.reassignHandsMode)
          // practice mode: your part in the colour of the hand it asks you to play,
          // always (25. 11., the user)
          const partHand = practicePartHand(practiceOn && ts?.practicePart ? ts.practiceHand : undefined, note, isSplitTrack)
          const color = byName
            ? noteNum(nameHex(note.midi + transpose))
            : partHand && !bandKeys
            ? (partHand === 'L' ? HAND_LH_COLOR : HAND_RH_COLOR)
            : !note.hand || bandKeys
            ? trackColorNum
            : (isSplitTrack || handColoringOn)
              ? (note.hand === 'L' ? HAND_LH_COLOR : HAND_RH_COLOR)
              : trackColorNum
          const topY   = py - (note.time + note.duration - currentTime) * pps
          const botY   = py - (note.time - currentTime) * pps
          const noteH  = Math.max(botY - topY, MIN_NOTE_H)


          const drawW = Math.max(key.width - 2, 1)
          const otherHand = practisedHand !== 'B' && !!ts?.practiceHand && ts.practiceHand !== practisedHand
          notes.roundRect(key.x + 1, topY, drawW, noteH, NOTE_RADIUS)
          notes.fill({ color, alpha: (folded ? 0.4 : 0.9) * (otherHand ? 0.35 : 1) * (bandKeys ? 0.4 : 1) })
          if (paleNote(color)) { notes.roundRect(key.x + 1.5, topY + 0.5, Math.max(drawW - 1, 1), Math.max(noteH - 1, 1), NOTE_RADIUS); notes.stroke({ color: PLAYHEAD_COLOR, width: 1, alpha: 0.7 }) }
          notes.rect(key.x + 1, topY, drawW, 2)
          notes.fill({ color: NOTE_HIGHLIGHT_COLOR, alpha: folded ? 0.12 : 0.25 })

          // ── Non-color hand signal — a thin edge accent (left = LH, right =
          // RH), not a hue, so a colorblind user keeps the hand cue during
          // normal playback (previously hand was color-only here). ─────────
          if (note.hand && (isSplitTrack || handColoringOn)) {
            const edgeW = Math.min(2, drawW)
            const edgeX = note.hand === 'L' ? key.x + 1 : key.x + 1 + drawW - edgeW
            notes.rect(edgeX, topY, edgeW, noteH)
            notes.fill({ color: lightNotes() ? 0x000000 : 0xffffff, alpha: HAND_EDGE_ALPHA })
          }
          const finger = (note.noteRef as any)?.finger ?? note.src?.finger
          // Orfeo's suggestion where you haven't set one (Suggested fingering on): grey, in italics
          const hint = !finger && hintsOn ? ((note.noteRef as any)?.fingerHint ?? (note.src as any)?.fingerHint) : undefined
          if (finger || hint) fingerMarks.push({ x: key.x + 1 + drawW / 2, y: botY - Math.min(8, noteH / 2), f: finger ?? hint, hint: !finger })
        }

        // ── Fingering in the Note Editor: the finger number on each note ──────
        if (showFingers) {
          if (ctx && fingerMarks.length) {
            ctx.save()
            ctx.font = `bold 10px ${FONT_MONO_STR}`
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
            ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.fillStyle = '#ffffff'
            for (const m of fingerMarks) {
              ctx.font = m.hint ? `italic 10px ${FONT_MONO_STR}` : `bold 10px ${FONT_MONO_STR}`
              ctx.fillStyle = m.hint ? '#b4b4bc' : '#ffffff'
              ctx.strokeText(String(m.f), m.x, m.y); ctx.fillText(String(m.f), m.x, m.y)
            }
            ctx.restore()
          }
        }

        // ── Practice review (stage 5): how each note went, on the music itself.
        // The passage under review stands out (the rest dimmed); each note gets
        // a mark of its own shape: ● on time, ○ early or late (a line to
        // where the note is), × missed (its outline), ◆ an extra key. ───────
        const rv = useReview.getState()
        if (rv.open && !noteEditorActive) {
          const yOf = (t: number) => py - (t - currentTime) * pps
          const pStart = storeBars[rv.from - 1] ?? 0
          const pEnd = rv.to < storeBars.length ? storeBars[rv.to] : midi.duration
          const yTop = yOf(pEnd), yBot = yOf(pStart)
          const dim = lightNotes() ? { color: CANVAS_BG_COLOR, alpha: 0.65 } : { color: 0x000000, alpha: 0.5 }
          if (yTop > 0) { reviewG.rect(0, 0, W, yTop); reviewG.fill(dim) }
          if (yBot < H) { reviewG.rect(0, yBot, W, H - yBot); reviewG.fill(dim) }
          const col = (k: keyof typeof REVIEW_COLORS) => parseInt(shownMark(REVIEW_COLORS[k]).slice(1), 16)
          for (const m of reviewMarks()) {
            if (Math.max(m.t, m.exp + m.dur) < visStart - 0.5 || Math.min(m.t, m.exp) > visEnd + 0.5) continue
            let km = m.midi
            if (fold && (km < fold.min || km > fold.max)) km = foldIntoRange(km, fold.min, fold.max)
            const key = keyLayoutRef.current[km - midiMin]
            if (!key) continue
            const cx = key.x + key.width / 2
            const r = Math.max(3, Math.min(6, key.width / 2))
            const y = yOf(m.t)
            if (m.kind === 'fine') {
              reviewG.circle(cx, y, r); reviewG.fill({ color: col('fine') })
              reviewG.circle(cx, y, r); reviewG.stroke({ width: 1, color: 0x101010, alpha: 0.8 })
            } else if (m.kind === 'early' || m.kind === 'late') {
              const ye = yOf(m.exp)
              reviewG.moveTo(cx, ye); reviewG.lineTo(cx, y); reviewG.stroke({ width: 2, color: col(m.kind) })
              reviewG.circle(cx, y, r); reviewG.fill({ color: 0x101010, alpha: 0.6 })
              reviewG.circle(cx, y, r); reviewG.stroke({ width: 2, color: col(m.kind) })
            } else if (m.kind === 'missed') {
              const top = yOf(m.exp + m.dur)
              reviewG.rect(key.x + 1, top, Math.max(key.width - 2, 1), Math.max(y - top, 2)); reviewG.stroke({ width: 1.5, color: col('missed'), alpha: 0.9 })
              reviewG.moveTo(cx - r, y - r); reviewG.lineTo(cx + r, y + r); reviewG.moveTo(cx + r, y - r); reviewG.lineTo(cx - r, y + r)
              reviewG.stroke({ width: 2, color: col('missed') })
            } else {
              const d = r + 1
              reviewG.moveTo(cx, y - d); reviewG.lineTo(cx + d, y); reviewG.lineTo(cx, y + d); reviewG.lineTo(cx - d, y); reviewG.closePath()
              reviewG.fill({ color: col('extra') })
            }
          }
        }

        // ── Edit overlay (drawn after notes so it renders on top) ─────────────
        drawEditOverlay(py, pps, currentTime, midiMin, midiMax, transpose)

        // ── Note names in edit mode (Canvas2D over the PixiJS canvas) ───────
        if (noteEditorActive && NES.showNoteNamesRef.current && ctx && ov) {
          const { noteNaming, accidentals, sargam, detectedKey } = storeRef.current
          const sg = { sa: resolveSa(sargam.sa, detectedKey), script: sargam.script }
          ctx.save()
          // the same look as the finger numbers: white with a dark edge (21. 12., the user)
          ctx.font = `bold 10px ${FONT_MONO_STR}`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.fillStyle = '#ffffff'
          for (const ef of editFlatNotes) {
            if (ef.noteH < 14) continue
            const label = noteLabelText(ef.note.midi, noteNaming, accidentals, sg)
            if (!label) continue
            const x = ef.key.x + ef.key.width / 2, y = ef.topY + ef.noteH / 2
            ctx.strokeText(label, x, y); ctx.fillText(label, x, y)
          }
          ctx.restore()
        }

        // ── Bar lines + bar number labels ─────────────────────────────────────
        // The line itself is drawn in Pixi (barLines, behind the notes layer) —
        // it used to be drawn on the 2D overlay canvas, which sits visually
        // above the whole Pixi canvas, so it always rendered on top of falling
        // notes (looked like a dark line splitting notes in two). Number pills
        // stay on the overlay — small text drawn on the overlay canvas needing
        // font metrics, and not the thing that was actually reported as broken.
        barLines.clear()
        if (!showBarNumbers || !ctx) return
        const bStarts = barStartsRef.current
        if (bStarts.length === 0) return

        let currentBarIdx = 0
        for (let i = 0; i < bStarts.length; i++) {
          if (bStarts[i] <= currentTime) currentBarIdx = i
        }

        ctx.font = `bold 11px ${FONT_MONO_STR}`
        ctx.textBaseline = 'alphabetic'

        for (let bi = 0; bi < bStarts.length; bi++) {
          const barY = py - (bStarts[bi] - currentTime) * pps
          if (barY > H + 20) continue
          if (barY < -20) break

          barLines.rect(0, Math.round(barY), W, 1)
          barLines.fill({ color: BARLINE_COLOR, alpha: 0.5 })

          const isCurrent = bi === currentBarIdx
          const label = String(bi + 1)
          const tw = ctx.measureText(label).width
          const pillX = 4, pillY = Math.round(barY) - 18, pillW = tw + 8, pillH = 16

          ctx.globalAlpha = isCurrent ? 1 : 0.8
          ctx.fillStyle = isCurrent ? HAND_AMBER_HEX_STR : BAR_PILL_BG_COLOR
          ctx.beginPath()
          if ((ctx as any).roundRect) { ;(ctx as any).roundRect(pillX, pillY, pillW, pillH, 3) }
          else { ctx.rect(pillX, pillY, pillW, pillH) }
          ctx.fill()

          ctx.globalAlpha = 1
          ctx.fillStyle = isCurrent ? BAR_PILL_TEXT_DARK_COLOR : HAND_AMBER_HEX_STR
          ctx.fillText(label, pillX + 4, Math.round(barY) - 5)
        }

        ctx.globalAlpha = 1
      }

      // ── Edit pointer handlers ─────────────────────────────────────────────
      // Checked via storeRef.current.noteEditorActive — only active in edit mode.

      const toCanvas = (clientX: number, clientY: number) => {
        const r = app.canvas.getBoundingClientRect()
        return { cx: clientX - r.left, cy: clientY - r.top }
      }

      const getViewParams = () => {
        const { currentTime, zoomLevel, keyView: kv, keyViewLo: kvLo, keyViewHi: kvHi, detectedKey } = storeRef.current
        const { lo: keyViewLo, hi: keyViewHi } = rollView(kv, kvLo, kvHi)
        const H = app.screen.height
        // the same hit line the notes are drawn at, so a click lands on the note under it
        const pbOn = playbarOn(storeRef.current)
        const { py, pps } = rollGeometry(H, zoomLevel, hitLineY(H, pbOn ? 0 : el.getBoundingClientRect().top, pbOn, storeRef.current.keyboardTopY))
        const midiMin = keyViewLo, midiMax = keyViewHi
        const transpose = (detectedKey as any)?.transpose ?? 0
        return { currentTime, py, pps, midiMin, midiMax, transpose }
      }

      // ── getNoteColorHex — same rule the notes-fill loop below uses (and
      // resolveHandAwareColor's contract), so the click-preview key-light on
      // the DOM Keyboard matches the note's actual on-screen piano-roll
      // color instead of always defaulting to amber. ───────────────────────
      const getNoteColorHex = (note: any, trackIndex: number): string => {
        const { tracks: stTracks, noteEditorActive: neActive, midi: md } = storeRef.current
        const ts = stTracks.find((t: any) => t.index === trackIndex)
        if (storeRef.current.noteColourBy === 'name' && !usePractice.getState().active) return nameCss(note.midi + ((storeRef.current.detectedKey as any)?.transpose ?? 0), note.hand)
        const trackColorHex = shownCss(ts?.color ?? '#e8a027')
        if (!note.hand) return trackColorHex
        const isSplitTrack   = homogeneousHandTracksRef.current.has(trackIndex)
        const handColoringOn = handColouredTracks(md, stTracks).has(trackIndex) || (neActive && NES.reassignHandsMode)
        if (isSplitTrack || handColoringOn) return note.hand === 'L' ? HAND_LH_CSS : HAND_RH_CSS
        return trackColorHex
      }

      // ── updateHoverState — cursor + hint text, tool-isolated ──────────────
      // On a note every tool moves and resizes; on empty space each does its
      // own thing: 'select' pans, 'pen' adds, 'marquee'/'lasso' select.
      const updateHoverState = (cx: number, cy: number, ef: EditFlatNote | null, clientX?: number, clientY?: number) => {
        if (!storeRef.current.noteEditorActive) { app.canvas.style.cursor = 'default'; setEditTooltip(null); return }
        const tool = NES.activeTool
        let hint: string

        if (ef) {
          const canResize = ef.noteH >= RESIZE_ZONE_PX * 2
          const atEnd   = canResize && cy <= ef.topY + RESIZE_ZONE_PX
          const atStart = canResize && cy >= ef.topY + ef.noteH - RESIZE_ZONE_PX
          if (atEnd || atStart) {
            app.canvas.style.cursor = 'ns-resize'
            hint = t`Drag to resize`
            setEditTooltip(null)
          } else {
            app.canvas.style.cursor = 'move'
            hint = tool === 'pen' ? t`Drag to move · Click to mark for delete` : t`Drag to move · Shift+click to add to selection`
            if (NES.showNoteNamesRef.current && ef.noteH < 14 && clientX !== undefined && clientY !== undefined) {
              const { noteNaming, accidentals, sargam, detectedKey } = storeRef.current
              const naming = noteNaming === 'hidden' ? 'english' : noteNaming
              const label  = noteLabelText(ef.note.midi, naming, accidentals, { sa: resolveSa(sargam.sa, detectedKey), script: sargam.script })
              setEditTooltip({ x: clientX, y: clientY, label })
            } else {
              setEditTooltip(null)
            }
          }
        } else {
          if (tool === 'select') {
            app.canvas.style.cursor = 'grab'
            hint = t`Drag to pan · Shift+wheel to scrub finely`
          } else if (tool === 'pen') {
            app.canvas.style.cursor = PENCIL_CURSOR
            hint = 'Alt+click to add a note'
          } else if (tool === 'marquee') {
            app.canvas.style.cursor = 'crosshair'
            hint = t`Drag to select a cluster`
          } else {
            app.canvas.style.cursor = 'crosshair'
            hint = t`Drag through notes to select them`
          }
          setEditTooltip(null)
        }
        if (NES.hoverHint !== hint) {
          NES.hoverHint = hint
          NES.onHintChange?.()
        }
      }

      // ── updateMarqueeSelection ────────────────────────────────────────────
      const updateMarqueeSelection = () => {
        if (!editMarquee) return
        const x1 = Math.min(editMarquee.startX, editMarquee.endX)
        const x2 = Math.max(editMarquee.startX, editMarquee.endX)
        const y1 = Math.min(editMarquee.startY, editMarquee.endY)
        const y2 = Math.max(editMarquee.startY, editMarquee.endY)
        if (!editMarquee.additive) editSelectedNotes.clear()
        for (const ef of editFlatNotes) {
          const { note, key, topY, noteH } = ef
          const botY = topY + noteH
          if (key.x + key.width > x1 && key.x < x2 && botY > y1 && topY < y2) {
            editSelectedNotes.add(note)
          }
        }
      }

      // ── updateLassoSelection — paint-select: a note is added the instant
      // the latest path segment crosses its rect, not on release, and never
      // removed by a later segment missing it (unlike marquee, which
      // recomputes from scratch every move). Only the newest segment is
      // tested each call — already-tested segments can't un-select anything. ──
      const updateLassoSelection = (fromX: number, fromY: number, toX: number, toY: number) => {
        if (!editLasso) return
        const segMinX = Math.min(fromX, toX), segMaxX = Math.max(fromX, toX)
        const segMinY = Math.min(fromY, toY), segMaxY = Math.max(fromY, toY)
        for (const ef of editFlatNotes) {
          if (editSelectedNotes.has(ef.note)) continue
          const { key, topY, noteH } = ef
          const botY = topY + noteH
          if (key.x + key.width > segMinX - 2 && key.x < segMaxX + 2 && botY > segMinY - 2 && topY < segMaxY + 2) {
            editSelectedNotes.add(ef.note)
          }
        }
      }

      // ── getTrackChannel — MIDI channel for a parsedTrack.index, for audio preview ──
      const getTrackChannel = (parsedIdx: number): number | undefined => {
        const parsedMidi = storeRef.current.midi as any
        return parsedMidi?.tracks?.find((t: any) => t.index === parsedIdx)?.channel
      }

      // ── selectedByTrack — the selected notes grouped by their edit track.
      // Read from the tracks, not editFlatNotes: that one holds only what's on
      // screen, so notes selected before scrolling on were left out. Tracks not
      // shown on the roll stay untouched. ───────────────────────────────────
      const selectedByTrack = (): Map<Track, ToneNote[]> => {
        const byTrack = new Map<Track, ToneNote[]>()
        const { tracks } = storeRef.current
        const hasSolo = tracks.some(t => t.solo)
        for (const track of NES.editMidi?.tracks ?? []) {
          const ts = tracks.find(t => t.index === (track as any).index)
          if (!ts || !isOnRoll(ts, hasSolo)) continue
          const notes = track.notes.filter(n => editSelectedNotes.has(n))
          if (notes.length > 0) byTrack.set(track, notes)
        }
        return byTrack
      }

      // ── deleteSelectedNotes — shared by Delete key and context menu ───────
      const deleteSelectedNotes = () => {
        if (editSelectedNotes.size === 0) return
        const notesToDel = [...editSelectedNotes]
        const byTrack = selectedByTrack()
        for (const [t, ns] of byTrack) {
          const cmd = cmdRemoveNotes(t, ns)
          cmd.apply()
          NES.history.push(cmd)
        }
        for (const n of notesToDel) { editSelectedNotes.delete(n) }   // editNewNotes keeps an added note, so undoing the delete brings its mark back
        NES.dirty            = true
        NES.needsFlatRebuild = true
        NES.onHistoryChange?.()
      }

      // ── flattenSelectedVelocity — sets every selected note to the same
      // velocity (their own average) as one undoable step, via the shared
      // Set-Velocity-on-a-range command. For nudging a selection up/down
      // while keeping its existing shape, drag any selected note's
      // velocity-lane bar instead (see velDragGroup above) — this is for
      // the opposite case, making an already-similar passage perfectly
      // steady instead of just shifting it. ─────────────────────────────
      const flattenSelectedVelocity = () => {
        if (editSelectedNotes.size < 2) return
        const notes = [...editSelectedNotes]
        const avg = notes.reduce((sum, n) => sum + n.velocity, 0) / notes.length
        const cmd = cmdSetRangeVelocity(notes, avg)
        cmd.apply()
        cmd.touched = notes
        history_push(cmd)
      }

      // ── joinSelectedNotes — joins touching/small-gap notes on the same key
      // into one held note as a single undoable step. Keeps the first note of
      // each run selected; removed notes leave the selection (newNotes is left
      // alone so undo keeps its marks). ────────────────────────────────────────
      const joinSelectedNotes = () => {
        const editMidi = NES.editMidi
        if (!editMidi) return
        const cmd = cmdJoinNotes(selectedByTrack(), editMidi.header.ppq)
        if (!cmd) return
        cmd.apply()
        for (const n of cmd.removed) editSelectedNotes.delete(n)
        history_push(cmd)
      }

      const onEditDown = (e: PointerEvent) => {
        if (!storeRef.current.noteEditorActive) return
        if (e.button !== 0) return
        setEditTooltip(null)
        setContextMenu(null)
        const { cx, cy } = toCanvas(e.clientX, e.clientY)
        const { py, pps, midiMin, midiMax, currentTime, transpose } = getViewParams()
        const ef = editHitTest(cx, cy)
        const tool = NES.activeTool

        if (ef) {
          const { note, track, key, topY, noteH } = ef
          ;(window as any).__orfeoPlayNote?.(note.midi, 90, 500, getTrackChannel(ef.trackIndex), true, getNoteColorHex(note, ef.trackIndex))

          if (e.shiftKey) {
            if (editSelectedNotes.has(note)) editSelectedNotes.delete(note)
            else editSelectedNotes.add(note)
            return
          }

          // ── Grabbing a note moves or resizes it, whichever tool is on ──────
          const canResize = noteH >= RESIZE_ZONE_PX * 2
          const atEnd   = canResize && cy <= topY + RESIZE_ZONE_PX
          const atStart = canResize && cy >= topY + noteH - RESIZE_ZONE_PX

          if (atEnd || atStart) {
            if (!editSelectedNotes.has(note)) { editSelectedNotes.clear(); editSelectedNotes.add(note) }
            const mode: EditDragState['mode'] = atEnd ? 'note-resize-end' : 'note-resize-start'
            editDrag = {
              mode, note, track, trackIndex: ef.trackIndex,
              origTime: note.time, origDuration: note.duration,
              origTicks: note.ticks, origDurationTicks: note.durationTicks,
              origMidi: note.midi,
              origNoteX: key.x + key.width / 2,
              startClientX: e.clientX, startClientY: e.clientY,
              axis: null, downAt: Date.now(),
            }
            editDragActiveRef.current = true
            app.canvas.setPointerCapture(e.pointerId)
            app.canvas.style.cursor = 'ns-resize'
          } else if (editSelectedNotes.has(note) && editSelectedNotes.size > 1) {
            editDrag = {
              mode: 'selection-move', note, track, trackIndex: ef.trackIndex,
              origTime: note.time, origDuration: note.duration,
              origTicks: note.ticks, origDurationTicks: note.durationTicks,
              origMidi: note.midi,
              origNoteX: key.x + key.width / 2,
              startClientX: e.clientX, startClientY: e.clientY,
              axis: null, downAt: Date.now(),
              selectionSnapshot: [...editSelectedNotes].map(n => ({ note: n, origTime: n.time, origTicks: n.ticks, origMidi: n.midi })),
            }
            editDragActiveRef.current = true
            app.canvas.setPointerCapture(e.pointerId)
            app.canvas.style.cursor = 'move'
          } else {
            editSelectedNotes.clear()
            editSelectedNotes.add(note)
            editDrag = {
              mode: 'note-move', note, track, trackIndex: ef.trackIndex,
              origTime: note.time, origDuration: note.duration,
              origTicks: note.ticks, origDurationTicks: note.durationTicks,
              origMidi: note.midi,
              origNoteX: key.x + key.width / 2,
              startClientX: e.clientX, startClientY: e.clientY,
              axis: null, downAt: Date.now(),
            }
            editDragActiveRef.current = true
            app.canvas.setPointerCapture(e.pointerId)
            app.canvas.style.cursor = 'move'
          }
          return
        }

        // ── Empty space — behavior fully isolated per tool ──────────────────
        if (tool === 'pen') {
          if (!e.altKey) return   // Pen only adds on Alt+click; plain click on empty is a no-op
          // ── Alt+click empty: add a new note to NES.editMidi ──────────────
          const editMidi = NES.editMidi as any
          if (!editMidi) return
          const clickTime = currentTime + (py - cy) / pps
          const header    = editMidi.header
          const rawTick   = Math.round(header.secondsToTicks(Math.max(0, clickTime)))
          const startTick = snapTick(rawTick)
          const ppq       = header.ppq ?? 480
          const dur       = ppq

          // Find the first editable track (visible, not muted) in editMidi.
          // Must filter to non-empty tracks first — same as buildEditFlatNotes — so
          // position-based index mapping stays in sync with parsedMidi.tracks[i].
          const { tracks } = storeRef.current
          const parsedMidi = storeRef.current.midi as any
          const trackMap   = new Map(tracks.map((t: any) => [t.index, t]))
          const nonEmptyForAdd = (editMidi.tracks as any[]).filter((t: any) => t.notes.length > 0)
          const editTrack  = nonEmptyForAdd.find((_t: any, i: number) => {
            const parsedIdx = parsedMidi?.tracks?.[i]?.index ?? i
            const ts = trackMap.get(parsedIdx)
            return ts && ts.visible && !ts.muted
          })
          if (!editTrack) return

          const midiNum = xToMidi(cx, keyLayoutRef.current, midiMin, midiMax) - transpose
          ;(window as any).__orfeoPlayNote?.(midiNum)

          const beforeSet = new Set(editTrack.notes)
          const cmd = cmdAddNote(editTrack as any, { midi: midiNum, ticks: startTick, durationTicks: dur, velocity: 0.8 })
          cmd.apply()
          const addedNote = editTrack.notes.find((n: ToneNote) => !beforeSet.has(n)) as ToneNote | undefined
          if (addedNote) {
            syncNoteTimes(addedNote)
            editNewNotes.add(addedNote)
          }
          NES.history.push(cmd)
          NES.dirty              = true
          NES.needsFlatRebuild   = true
          NES.onHistoryChange?.()
        } else if (tool === 'marquee') {
          editMarquee = { startX: cx, startY: cy, endX: cx, endY: cy, additive: e.shiftKey }
          if (!e.shiftKey) editSelectedNotes.clear()
        } else if (tool === 'lasso') {
          editLasso = { points: [{ x: cx, y: cy }], additive: e.shiftKey }
          if (!e.shiftKey) editSelectedNotes.clear()
        } else {
          // ── Select tool, empty space: pan the view, not marquee-select ────
          editPan = { startClientX: e.clientX, startClientY: e.clientY, startTime: currentTime }
          app.canvas.style.cursor = 'grabbing'
        }
      }

      // ── The length beside the mouse while resizing: what the note gets when
      // you let go (with snap on, already on the grid) ─────────────────────
      const showLength = (e: PointerEvent, ticks: number) => {
        const label = <NoteLengthLabel ticks={ticks} ppq={(NES.editMidi as any)?.header?.ppq ?? 480} />
        setEditTooltip({ x: e.clientX, y: e.clientY, label, tall: true })
      }

      const onEditMove = (e: PointerEvent) => {
        if (!storeRef.current.noteEditorActive) return
        const { cx, cy } = toCanvas(e.clientX, e.clientY)
        const { py, pps } = getViewParams()

        if (!editDrag && !editMarquee && !editLasso && !editPan) {
          const ef = editHitTest(cx, cy)
          updateHoverState(cx, cy, ef, e.clientX, e.clientY)
          return
        }

        if (editMarquee) {
          editMarquee = { ...editMarquee, endX: cx, endY: cy }
          updateMarqueeSelection()
          return
        }

        if (editLasso) {
          const last = editLasso.points[editLasso.points.length - 1]
          updateLassoSelection(last.x, last.y, cx, cy)
          editLasso.points.push({ x: cx, y: cy })
          return
        }

        if (editPan) {
          // Time is the VERTICAL axis here (notes fall top-to-bottom), same
          // as note-move's dy-based time formula above — panning read dx
          // (horizontal) instead, so a natural vertical drag barely moved
          // the view (only its horizontal jitter counted) and could easily
          // read as either sign. Matches note-move: drag down (dy>0) = earlier.
          const dy = e.clientY - editPan.startClientY
          const newTime = Math.max(0, editPan.startTime - dy / pps)
          useStore.setState({ currentTime: newTime })
          return
        }

        if (!editDrag) return

        // ── Ignore sub-threshold jitter — a plain click still fires a few
        // pointermove events between down and up with 1-2px of incidental
        // movement, which previously got applied straight through and
        // silently nudged the note by a tick/semitone: marked the file
        // dirty and logged a phantom "Moved note" in the changelog even
        // though nothing was intentionally dragged. Note fields stay
        // untouched (still exactly original) until real drag distance is
        // exceeded, so onEditUp's timeChanged/pitchChanged checks below
        // correctly see no change for a plain click. ─────────────────────
        if (Math.hypot(e.clientX - editDrag.startClientX, e.clientY - editDrag.startClientY) < 3) return
        editDrag.moved = true
        NES.needsFlatRebuild = true   // the notes themselves follow the mouse, not only their outline

        // ── In PianoRoll, Y increases downward; moving a note DOWN = earlier (smaller time) ──
        const dy = e.clientY - editDrag.startClientY
        const dx = e.clientX - editDrag.startClientX
        // Notes step along the grid while you drag, so what you see is what you get
        const step = gridNow()

        if (editDrag.mode === 'note-resize-end') {
          // Top edge of note = note END time. Moving up (dy<0) = later end = longer duration.
          const newDuration = Math.max(0.02, editDrag.origDuration + (-dy / pps))
          editDrag.note.duration = newDuration   // sets durationTicks too, at the song's own tempo
          if (step) editDrag.note.durationTicks = snapLength(editDrag.note.durationTicks, editDrag.origDurationTicks, step)
          showLength(e, editDrag.note.durationTicks)
          return
        }

        if (editDrag.mode === 'note-resize-start') {
          // Bottom edge of note = note START time. Moving down (dy>0) = earlier start.
          const end = editDrag.origTicks + editDrag.origDurationTicks
          editDrag.note.time = Math.max(0, editDrag.origTime + (-dy / pps))
          const raw = editDrag.note.ticks
          editDrag.note.ticks = step ? snapStartBefore(raw, editDrag.origTicks, end, step) : Math.min(raw, end - 1)
          editDrag.note.durationTicks = end - editDrag.note.ticks
          showLength(e, editDrag.note.durationTicks)
          return
        }

        if (editDrag.mode === 'note-move') {
          // Update both pitch and time simultaneously — no axis lock
          const { midiMin, midiMax, transpose } = getViewParams()
          editDrag.note.time = Math.max(0, editDrag.origTime + (-dy / pps))
          if (step) editDrag.note.ticks = snapStart(editDrag.note.ticks, editDrag.origTicks, step)
          const newMidi = Math.max(midiMin, Math.min(midiMax,
            xToMidi(editDrag.origNoteX + dx, keyLayoutRef.current, midiMin, midiMax))) - transpose   // the roll shows transposed keys
          if (newMidi !== lastGlissandoMidi) {
            ;(window as any).__orfeoPlayNote?.(newMidi, 90, 500, getTrackChannel(editDrag.trackIndex), true, getNoteColorHex(editDrag.note, editDrag.trackIndex))
            lastGlissandoMidi = newMidi
          }
          editDrag.note.midi = newMidi
        }

        if (editDrag.mode === 'selection-move') {
          const { midiMin, midiMax, transpose } = getViewParams()
          // the note you hold steps along the grid and the others keep their distance to it,
          // so the group keeps its rhythm
          const { note, origTicks, origTime } = editDrag
          note.time = Math.max(0, origTime + (-dy / pps))
          const to = step ? snapStart(note.ticks, origTicks, step) : note.ticks
          const shift = Math.max(to - origTicks, -Math.min(...editDrag.selectionSnapshot!.map(x => x.origTicks)))
          for (const snap of editDrag.selectionSnapshot!) snap.note.ticks = snap.origTicks + shift
          const newPrimaryMidi = Math.max(midiMin, Math.min(midiMax,
            xToMidi(editDrag.origNoteX + dx, keyLayoutRef.current, midiMin, midiMax))) - transpose   // the roll shows transposed keys
          // the whole group stops at the first note to reach the end, so it keeps its shape
          const origs = editDrag.selectionSnapshot!.map(x => x.origMidi)
          const deltaMidi = Math.max(-Math.min(...origs), Math.min(127 - Math.max(...origs), newPrimaryMidi - editDrag.origMidi))
          for (const snap of editDrag.selectionSnapshot!) {
            snap.note.midi = snap.origMidi + deltaMidi
          }
        }
      }

      const onEditUp = (e: PointerEvent) => {
        if (!storeRef.current.noteEditorActive) return

        if (editMarquee) {
          updateMarqueeSelection()
          editMarquee = null
          return
        }

        if (editLasso) {
          editLasso = null
          return
        }

        if (editPan) {
          // A plain click (no real drag) on empty space deselects — same
          // convention marquee/lasso already have on mousedown. Distance
          // threshold so a genuine pan-drag never accidentally clears.
          const dist = Math.hypot(e.clientX - editPan.startClientX, e.clientY - editPan.startClientY)
          editPan = null
          app.canvas.style.cursor = 'grab'
          if (dist < 4) editSelectedNotes.clear()
          return
        }

        if (!editDrag) return
        const { note, track } = editDrag
        // ── A plain click creates a 'note-move' editDrag same as a real
        // drag would, but onEditMove's jitter gate never touched any note
        // field for it — `editDrag.moved` stays false: nothing to record then.
        // After a drag the notes are already where they belong. ──────────────
        if (editDrag.moved) {
        if (editDrag.mode === 'note-resize-end') {
          const fDur   = note.durationTicks
          const oDur   = editDrag.origDurationTicks
          if (fDur !== oDur) {
            const fSnapped = fDur
            history_push({ note, track,
              apply()  { note.durationTicks = fSnapped; syncNoteTimes(note) },
              revert() { note.durationTicks = oDur;     syncNoteTimes(note) },
              description: `Resize end midi=${note.midi}`,
            })
          } else {
            note.durationTicks = oDur
          }
          syncNoteTimes(note)
        }

        else if (editDrag.mode === 'note-resize-start') {
          const origEnd    = editDrag.origTicks + editDrag.origDurationTicks
          const newTick    = note.ticks
          const newDurTick = Math.max(1, origEnd - newTick)
          const oTicks     = editDrag.origTicks
          const oDur       = editDrag.origDurationTicks
          if (newTick !== oTicks) {
            note.ticks = newTick; note.durationTicks = newDurTick
            syncNoteTimes(note)
            history_push({ note, track,
              apply()  { note.ticks = newTick;  note.durationTicks = newDurTick;  syncNoteTimes(note); track.notes.sort((a: any, b: any) => a.ticks - b.ticks) },
              revert() { note.ticks = oTicks;   note.durationTicks = oDur;         syncNoteTimes(note); track.notes.sort((a: any, b: any) => a.ticks - b.ticks) },
              description: `Resize start midi=${note.midi}`,
            })
          } else {
            note.ticks = oTicks; note.durationTicks = oDur; syncNoteTimes(note)
          }
        }

        else if (editDrag.mode === 'note-move') {
          const newTick      = note.ticks
          const origTick     = editDrag.origTicks
          const origMidi     = editDrag.origMidi
          const newMidi      = note.midi
          const timeChanged  = newTick !== origTick
          const pitchChanged = newMidi !== origMidi
          if (timeChanged || pitchChanged) {
            note.ticks = timeChanged ? newTick : origTick
            syncNoteTimes(note)
            if (timeChanged) track.notes.sort((a: any, b: any) => a.ticks - b.ticks)
            history_push({ note, track,
              apply()  {
                note.ticks = timeChanged  ? newTick  : origTick
                note.midi  = pitchChanged ? newMidi  : origMidi
                syncNoteTimes(note)
                if (timeChanged) track.notes.sort((a: any, b: any) => a.ticks - b.ticks)
              },
              revert() {
                note.ticks = origTick
                note.midi  = origMidi
                syncNoteTimes(note)
                if (timeChanged) track.notes.sort((a: any, b: any) => a.ticks - b.ticks)
              },
              description: `Move note midi=${origMidi}→${newMidi} tick=${origTick}→${newTick}`,
            })
          } else {
            note.ticks = origTick
            note.midi  = origMidi
            syncNoteTimes(note)
          }
        }

        else if (editDrag.mode === 'selection-move') {
          const snapshot    = editDrag.selectionSnapshot!
          const finalTicks  = snapshot.map(s => s.note.ticks)
          const finalMidis  = snapshot.map(s => s.note.midi)
          const anyTimeMoved  = finalTicks.some((t, i) => t !== snapshot[i].origTicks)
          const anyPitchMoved = finalMidis.some((m, i) => m !== snapshot[i].origMidi)
          if (anyTimeMoved || anyPitchMoved) {
            // the selection can reach over both piano tracks; each stays in time order
            const inOrder = ((NES.editMidi as any)?.tracks as any[] ?? [track]).filter(t => snapshot.some(s => t.notes.includes(s.note)))
            const sortTracks = () => { for (const t of inOrder) t.notes.sort((a: any, b: any) => a.ticks - b.ticks) }
            snapshot.forEach((s, i) => { s.note.ticks = finalTicks[i]; s.note.midi = finalMidis[i]; syncNoteTimes(s.note) })
            sortTracks()
            history_push({ note, track, touched: snapshot.map(s => s.note),
              apply()  {
                snapshot.forEach((s, i) => { s.note.ticks = finalTicks[i]; s.note.midi = finalMidis[i]; syncNoteTimes(s.note) })
                sortTracks()
              },
              revert() {
                snapshot.forEach(s => { s.note.ticks = s.origTicks; s.note.midi = s.origMidi; syncNoteTimes(s.note) })
                sortTracks()
              },
              description: `Move ${snapshot.length} notes`,
            })
          } else {
            snapshot.forEach(s => { s.note.ticks = s.origTicks; s.note.midi = s.origMidi })
          }
        }
        } // if (editDrag.moved)

        app.canvas.releasePointerCapture(e.pointerId)
        // Recompute the real cursor for wherever the pointer ended up,
        // instead of hardcoding the pen cursor — this ran unconditionally
        // even for the Select tool's note-move/resize drags (which fire on
        // every plain click, since a click still creates a 'note-move'
        // editDrag), so clicking a single note in Select left the cursor
        // stuck as the pencil icon until the mouse left and re-entered.
        {
          const { cx: upCx, cy: upCy } = toCanvas(e.clientX, e.clientY)
          updateHoverState(upCx, upCy, editHitTest(upCx, upCy), e.clientX, e.clientY)
        }
        editDrag                  = null
        editDragActiveRef.current = false
        lastGlissandoMidi         = null
        NES.needsFlatRebuild      = true
      }

      // ── onEditContext — unified right-click menu, replaces instant-delete.
      // Always opens a menu; options depend on what's selected. Right-
      // clicking a note not already selected selects it first (so "Delete"/
      // "Assign LH/RH" act on the note you clicked, not a stale selection). ──
      const onEditContext = (e: MouseEvent) => {
        if (!storeRef.current.noteEditorActive) return
        e.preventDefault()
        const { cx, cy } = toCanvas(e.clientX, e.clientY)
        const ef = editHitTest(cx, cy)

        if (ef && !editSelectedNotes.has(ef.note)) {
          if (!e.shiftKey) editSelectedNotes.clear()
          editSelectedNotes.add(ef.note)
        }

        const hasSelection = editSelectedNotes.size > 0
        const options: ContextMenuOption[] = []

        if (hasSelection) {
          if (NES.reassignHandsMode) {
            options.push({
              label: t`Assign to Left Hand`,
              swatchColor: 'var(--hand-lh)',
              onClick: () => { assignSelectedHand('L'); setContextMenu(null) },
            })
            options.push({
              label: t`Assign to Right Hand`,
              swatchColor: 'var(--hand-rh)',
              onClick: () => { assignSelectedHand('R'); setContextMenu(null) },
            })
          }
          // fingering (keys 1–5 do the same, 0 clears)
          for (const f of [1, 2, 3, 4, 5]) options.push({ label: t`Finger ${f}`, onClick: () => { setSelectedFinger(f); setContextMenu(null) } })
          if ([...editSelectedNotes].some(n => (n as any).finger)) options.push({ label: t`No finger`, onClick: () => { setSelectedFinger(undefined); setContextMenu(null) } })
          if ([...editSelectedNotes].some(n => (n as any).fingerHint && !(n as any).finger)) options.push({ label: t`Keep suggested fingering`, onClick: () => { keepSuggestedFingers(); setContextMenu(null) } })
          if (editSelectedNotes.size >= 2) {
            const joinCmd = NES.editMidi ? cmdJoinNotes(selectedByTrack(), NES.editMidi.header.ppq) : null
            options.push({
              label: t`Join notes (selected notes: ${editSelectedNotes.size})`,
              disabled: !joinCmd,
              onClick: () => { joinSelectedNotes(); setContextMenu(null) },
            })
            options.push({
              label: t`Flatten Velocity (selected notes: ${editSelectedNotes.size})`,
              onClick: () => { flattenSelectedVelocity(); setContextMenu(null) },
            })
          }
          options.push({
            label: t`Deselect`,
            onClick: () => { editSelectedNotes.clear(); setContextMenu(null) },
          })
        }
        options.push({ label: t`Undo`, disabled: !NES.history.canUndo, onClick: () => { doHistoryUndo(); setContextMenu(null) } })
        options.push({ label: t`Redo`, disabled: !NES.history.canRedo, onClick: () => { doHistoryRedo(); setContextMenu(null) } })
        // Delete always last — destructive action shouldn't be the first
        // thing a right-click reaches for.
        if (hasSelection) {
          options.push({
            label: editSelectedNotes.size === 1 ? t`Delete note` : t`Delete selected notes (${editSelectedNotes.size})`,
            destructive: true,
            onClick: () => { deleteSelectedNotes(); setContextMenu(null) },
          })
        }

        setContextMenu({ x: e.clientX, y: e.clientY, options })
      }

      const doHistoryUndo = () => { if (NES.history.undo()) { NES.syncEditedNotes(); NES.needsFlatRebuild = true; NES.onHistoryChange?.() } }
      const doHistoryRedo = () => { if (NES.history.redo()) { NES.syncEditedNotes(); NES.needsFlatRebuild = true; NES.onHistoryChange?.() } }

      // ── assignSelectedHand — sets hand + handSource:'manual' on every
      // selected note, undoable via the normal Ctrl+Z stack (the only way
      // back to the algorithm's guess, per plan §10 — no separate "reset to
      // auto" affordance). 'manual' is what makes the correction stick: a
      // later Split (Phase 4) partitions manual notes by tag instead of
      // recomputing them, and no future assignHands() run can silently
      // overwrite them (auto-tag-on-load only ever touches notes with
      // hand === undefined). Only reachable when NES.reassignHandsMode is on
      // (menu entries above are hidden otherwise). Visual only — never
      // touches audio scheduling. ───────────────────────────────────────────
      const assignSelectedHand = (hand: Hand) => {
        if (editSelectedNotes.size === 0) return
        const before = [...editSelectedNotes].map(n => ({
          note: n,
          hand: (n as any).hand,
          handConfidence: (n as any).handConfidence,
          handSource: (n as any).handSource,
        }))
        const count = before.length
        const cmd = {
          description: count === 1 ? `Assign ${hand === 'L' ? 'left' : 'right'} hand` : `Assign ${hand === 'L' ? 'left' : 'right'} hand to ${count} notes`,
          apply() {
            for (const b of before) {
              ;(b.note as any).hand = hand
              ;(b.note as any).handConfidence = 1
              ;(b.note as any).handSource = 'manual'
            }
          },
          revert() {
            for (const b of before) {
              ;(b.note as any).hand = b.hand
              ;(b.note as any).handConfidence = b.handConfidence
              ;(b.note as any).handSource = b.handSource
            }
          },
        }
        cmd.apply()
        NES.history.push(cmd)
        NES.dirty            = true
        NES.needsFlatRebuild = true
        NES.onHistoryChange?.()
      }

      // ── keepSuggestedFingers — Orfeo's suggested finger becomes yours on every
      // selected note that has one and no finger of yours; one undoable step ──
      const keepSuggestedFingers = () => {
        const take = [...editSelectedNotes].filter(n => (n as any).fingerHint && !(n as any).finger)
        if (!take.length) return
        const cmd = {
          description: take.length === 1 ? 'Keep the suggested finger' : `Keep the suggested fingering on ${take.length} notes`,
          apply() { for (const n of take) (n as any).finger = (n as any).fingerHint },
          revert() { for (const n of take) delete (n as any).finger },
        }
        cmd.apply()
        NES.history.push(cmd)
        NES.dirty            = true
        NES.needsFlatRebuild = true
        NES.onHistoryChange?.()
        dirtyRef.current = true
      }

      // ── setSelectedFinger — fingering on every selected note (1–5, or
      // none), one undoable step; never a new version (only how it's played) ──
      const setSelectedFinger = (finger: number | undefined) => {
        if (editSelectedNotes.size === 0) return
        // a finger you've just set should be seen
        if (finger) { NES.showFingersRef.current = true; NES.showNoteNamesRef.current = false }
        const before = [...editSelectedNotes].map(n => ({ note: n, finger: (n as any).finger as number | undefined }))
        const count = before.length
        const cmd = {
          description: finger ? (count === 1 ? `Set finger ${finger}` : `Set finger ${finger} on ${count} notes`) : (count === 1 ? 'Clear fingering' : `Clear fingering on ${count} notes`),
          apply() { for (const b of before) (b.note as any).finger = finger },
          revert() { for (const b of before) (b.note as any).finger = b.finger },
        }
        cmd.apply()
        NES.history.push(cmd)
        NES.dirty            = true
        NES.needsFlatRebuild = true
        NES.onHistoryChange?.()
        dirtyRef.current = true
      }

      // ── onEditKey — Ctrl+Z/Y undo/redo, Delete to remove ─────────────────
      const onEditKey = (e: KeyboardEvent) => {
        if (!storeRef.current.noteEditorActive) return
        if (e.target instanceof HTMLInputElement) return
        // never undo/delete notes behind the Settings window
        if (useStore.getState().settingsWindowOpen) return

        if (e.ctrlKey && !e.shiftKey && e.key === 'z') {
          e.preventDefault()
          doHistoryUndo()
        } else if (e.ctrlKey && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
          e.preventDefault()
          doHistoryRedo()
        } else if (e.key === 'Escape') {
          setContextMenu(null)
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && editSelectedNotes.size > 0) {
          e.preventDefault()
          deleteSelectedNotes()
        } else if (/^[0-5]$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey && editSelectedNotes.size > 0) {
          // fingering: 1 the thumb … 5 the little finger, 0 clears
          e.preventDefault()
          setSelectedFinger(e.key === '0' ? undefined : Number(e.key))
        }
      }

      // ── history_push helper (avoids repeating boilerplate) ────────────────
      const history_push = (cmd: { apply(): void; revert(): void; description: string; note?: ToneNote; track?: Track; touched?: object[] }) => {
        // A single-note edit marks its own note; group edits pass touched
        cmd.touched ??= cmd.note ? [cmd.note] : []
        NES.history.push(cmd)
        NES.syncEditedNotes()
        NES.dirty            = true
        NES.needsFlatRebuild = true
        NES.onHistoryChange?.()
      }

      // ── Velocity lane — advanced technique, toggled on demand (toolbar icon),
      // only meaningful while a track is soloed for edit. Bars align to the
      // SAME pitch/X position as the falling notes and keyboard above/below —
      // one continuous vertical line through keyboard key → note → velocity
      // bar, matching this roll's vertical (Y=time, X=pitch) orientation
      // rather than porting a horizontal-DAW-style time-axis lane. Scoped to
      // one soloed track at a time — with large files (many tracks, thousands
      // of notes) editing velocity across everything at once isn't
      // practically usable anyway. Notes shown are whatever's in the same
      // visible time-window the falling view already computes (editFlatNotes)
      // — bars scroll/update live with playback; there's no independent
      // pan/zoom to browse the rest of the track while paused (that's the
      // flagged upgrade — a real secondary time-axis mini-editor, closer to
      // Signal/Ableton/Logic's lane, if ever wanted). ───────────────────────
      const drawVelocityLane = () => {
        const canvas = velocityCanvasRef.current
        const ctx    = velocityCtxRef.current
        if (!canvas || !ctx) return
        const { noteEditorActive, velocityPanelOpen, noteEditorSoloTrackIndex } = storeRef.current
        const visible = noteEditorActive && velocityPanelOpen
        canvas.style.display = visible ? 'block' : 'none'
        if (!visible) { velBars = []; return }

        const W = canvas.width, H = canvas.height
        ctx.clearRect(0, 0, W, H)
        ctx.fillStyle = BAR_PILL_BG_COLOR
        ctx.fillRect(0, 0, W, H)
        ctx.strokeStyle = BARLINE_COLOR
        ctx.beginPath(); ctx.moveTo(0, 0.5); ctx.lineTo(W, 0.5); ctx.stroke()

        // ── Label — top center, amber caps, no icon. Bigger top/bottom
        // padding + larger type than the rest of the roll's canvas labels —
        // this header needs to read at a glance, not blend into background
        // chrome like the bar-number labels do. ────────────────────────────
        const HEADER_H = 34
        ctx.fillStyle = HAND_AMBER_HEX_STR
        ctx.font = `bold 12px ${FONT_UI_STR}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'alphabetic'
        ctx.save()
        ctx.letterSpacing = '0.1em' as any
        ctx.fillText(t`VELOCITY EDITOR`, W / 2, HEADER_H / 2 + 4)
        ctx.restore()

        if (noteEditorSoloTrackIndex === null) {
          velBars = []
          ctx.fillStyle = NOTE_LABEL_COLOR
          ctx.globalAlpha = 0.6
          ctx.font = `11px ${FONT_MONO_STR}`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(t`Solo a track to edit its velocity in the Tracks panel on the right`, W / 2, H / 2)
          ctx.globalAlpha = 1
          return
        }

        velBars = []
        // trackTop starts below the taller header row so the guideline grid
        // never overlaps it.
        const trackTop = HEADER_H, trackH = H - trackTop - 6

        // ── Guideline gridlines — 0/32/64/96/127, barely-visible horizontal
        // lines + value markers on both edges, same idea as the main roll's
        // bar-number lines but much subtler (this is a background reference,
        // not a primary UI element). ────────────────────────────────────────
        ctx.font = `8px ${FONT_MONO_STR}`
        ctx.textBaseline = 'middle'
        for (const v of [0, 32, 64, 96, 127]) {
          const gy = trackTop + trackH - (v / 127) * trackH
          ctx.globalAlpha = 0.25
          ctx.strokeStyle = BARLINE_COLOR
          ctx.beginPath(); ctx.moveTo(0, Math.round(gy) + 0.5); ctx.lineTo(W, Math.round(gy) + 0.5); ctx.stroke()
          ctx.globalAlpha = 0.4
          ctx.fillStyle = NOTE_LABEL_COLOR
          ctx.textAlign = 'left'
          ctx.fillText(String(v), 4, gy)
          ctx.textAlign = 'right'
          ctx.fillText(String(v), W - 4, gy)
        }
        ctx.globalAlpha = 1

        // ── Pitch range → horizontal position, centered ───────────────────
        // Previously bars sat at the note's actual keyboard X — for a track
        // using only a narrow slice of the keyboard (e.g. a bass or lead
        // line), all its bars crowded into one edge of the lane and
        // overlapped instead of using the available width. Remapping the
        // soloed track's own min–max pitch span to the full lane width
        // (centered, with side padding) spreads them out regardless of
        // where on the actual keyboard the notes sit. Computed from the
        // FULL track (not just the currently-visible falling notes), so the
        // layout stays stable and doesn't shift as different notes scroll
        // into view. ─────────────────────────────────────────────────────
        const soloedParsedTrack = storeRef.current.midi?.tracks.find((t: any) => t.index === noteEditorSoloTrackIndex)
        const soloedNotes = soloedParsedTrack?.notes ?? []
        let minMidi = Infinity, maxMidi = -Infinity
        for (const n of soloedNotes) {
          if (n.midi < minMidi) minMidi = n.midi
          if (n.midi > maxMidi) maxMidi = n.midi
        }
        const rawSpan  = maxMidi >= minMidi ? maxMidi - minMidi : 0
        const LANE_PAD = 20
        const usableW  = Math.max(1, W - LANE_PAD * 2)

        // ── Same-pitch repeats within the visible window — nudge sideways ──
        // Two passes: count how many visible notes share each pitch, then
        // (below) spread that many bars symmetrically around the pitch's
        // base X instead of stacking them exactly on top of each other. ────
        const pitchTotal = new Map<number, number>()
        for (const ef of editFlatNotes) pitchTotal.set(ef.note.midi, (pitchTotal.get(ef.note.midi) ?? 0) + 1)
        const pitchSeen = new Map<number, number>()

        // editFlatNotes already excludes every track except the soloed one —
        // soloTrackForEdit hides all others (ts.visible=false), and
        // buildEditFlatNotes gates on ts.visible the same way the main
        // falling view does. No extra track filtering needed here.
        for (const ef of editFlatNotes) {
          const note = ef.note
          const vel  = Math.max(0, Math.min(1, note.velocity))
          const barW = VELOCITY_BAR_W
          const norm = rawSpan > 0 ? (note.midi - minMidi) / rawSpan : 0.5
          const total = pitchTotal.get(note.midi) ?? 1
          const seen  = pitchSeen.get(note.midi) ?? 0
          pitchSeen.set(note.midi, seen + 1)
          const nudge = total > 1 ? (seen - (total - 1) / 2) * (barW + 2) : 0
          const x    = LANE_PAD + norm * usableW - barW / 2 + nudge
          const barH = Math.max(2, Math.round(vel * trackH))
          const y    = trackTop + (trackH - barH)
          const isDragging = note === velDragNote

          // The value isn't printed on the bars (close bars made the numbers
          // overlap): it's in the hover label, which follows a drag live
          // A note selected on the roll lights its bar in amber, so in a dense
          // passage you can see which bar belongs to the note you clicked
          const isHovered = note === velHoverNote
          ctx.fillStyle = editSelectedNotes.has(note) ? HAND_AMBER_HEX_STR
            : isDragging || isHovered ? VELOCITY_BAR_HEX_STR : `${VELOCITY_BAR_HEX_STR}bb`
          ctx.fillRect(x, y, barW, barH)

          velBars.push({ note, x, w: barW })
        }
      }

      const onVelPointerDown = (e: PointerEvent) => {
        if (!storeRef.current.noteEditorActive) return
        const canvas = velocityCanvasRef.current
        if (!canvas) return
        const r  = canvas.getBoundingClientRect()
        const cx = e.clientX - r.left
        // Last match wins (matches draw order — later entries render on top).
        let hit: { note: ToneNote; x: number; w: number } | undefined
        for (const b of velBars) { if (cx >= b.x && cx <= b.x + b.w) hit = b }
        if (!hit) return
        velDragNote    = hit.note
        velDragStartY  = e.clientY
        velDragStartVel = hit.note.velocity
        // Dragging a bar that's part of a real multi-selection shifts the
        // whole selection together — see velDragGroup's declaration above.
        if (editSelectedNotes.has(hit.note) && editSelectedNotes.size > 1) {
          velDragGroup = new Map()
          for (const n of editSelectedNotes) velDragGroup.set(n, n.velocity)
        } else {
          velDragGroup = null
        }
        canvas.style.cursor = 'grabbing'
        canvas.setPointerCapture(e.pointerId)
      }
      // ── Hover/drag label — "Velocity 96" next to the cursor (same label the
      // main roll uses for notes); a group drag shows the grabbed bar's value
      const velLabel = (n: ToneNote) => t`Velocity ${Math.round(Math.max(0, Math.min(1, n.velocity)) * 127)}`
      const onVelPointerMove = (e: PointerEvent) => {
        const canvas = velocityCanvasRef.current
        if (!canvas) return
        if (!velDragNote) {
          // Not dragging — hover cursor (grab over a bar) and the value label
          const r  = canvas.getBoundingClientRect()
          const cx = e.clientX - r.left
          let hit: ToneNote | null = null
          for (const b of velBars) { if (cx >= b.x && cx <= b.x + b.w) hit = b.note }
          canvas.style.cursor = hit ? 'grab' : 'default'
          if (hit !== velHoverNote) { velHoverNote = hit; dirtyRef.current = true }
          setEditTooltip(hit ? { x: e.clientX, y: e.clientY, label: velLabel(hit) } : null)
          return
        }
        const trackH = canvas.height - 20 - 6
        const delta  = (velDragStartY - e.clientY) / trackH
        if (velDragGroup) {
          for (const [n, startVel] of velDragGroup) n.velocity = Math.max(0, Math.min(1, startVel + delta))
        } else {
          velDragNote.velocity = Math.max(0, Math.min(1, velDragStartVel + delta))
        }
        setEditTooltip({ x: e.clientX, y: e.clientY, label: velLabel(velDragNote) })
      }
      const onVelPointerLeave = () => {
        if (velDragNote) return   // pointer capture keeps a drag going outside
        if (velHoverNote) { velHoverNote = null; dirtyRef.current = true }
        setEditTooltip(null)
      }
      const onVelPointerUp = (e: PointerEvent) => {
        if (!velDragNote) return
        const note        = velDragNote
        const originalVel = velDragStartVel
        const finalVel    = note.velocity
        const group       = velDragGroup
        velDragNote  = null
        velDragGroup = null
        if (velocityCanvasRef.current) velocityCanvasRef.current.style.cursor = 'default'
        try { velocityCanvasRef.current?.releasePointerCapture(e.pointerId) } catch {}
        if (group) {
          const originals = group
          const finals = new Map([...group.keys()].map(n => [n, n.velocity] as const))
          const changed = [...originals].some(([n, v]) => Math.abs((finals.get(n) ?? v) - v) >= 0.001)
          if (!changed) return
          history_push({
            touched: [...originals.keys()],
            description: `Velocity shift on ${originals.size} notes`,
            apply()  { for (const [n, v] of finals) n.velocity = v },
            revert() { for (const [n, v] of originals) n.velocity = v },
          })
          return
        }
        if (Math.abs(finalVel - originalVel) < 0.001) return
        history_push({
          note,
          description: `Velocity note midi=${note.midi}: ${originalVel.toFixed(2)} → ${finalVel.toFixed(2)}`,
          apply()  { note.velocity = finalVel },
          revert() { note.velocity = originalVel },
        })
      }

      // ── Register reset handler — toolbar Reset button rebuilds editMidi from _raw ──
      NES.onResetRequest = () => {
        const raw = ((storeRef.current.midi as any)?._unmovedRaw ?? (storeRef.current.midi as any)?._raw) as ArrayBuffer | undefined
        if (!raw) return
        NES.editMidi         = midiToEditableCopy(raw)
        copyHandTagsOntoEditBuffer(storeRef.current.midi, NES.editMidi)
        NES.history.clear()
        NES.dirty            = false
        NES.newNotes.clear()
        NES.editedNotes.clear()
        NES.needsFlatRebuild = true
        NES.hoverHint        = NES.defaultHint
        NES.onHistoryChange?.()
        NES.onHintChange?.()
      }

      // ── Reset hint when cursor leaves the canvas — selection-aware, so
      // "nothing selected" doesn't lie about an active selection just
      // because the mouse moved back onto the toolbar itself. ─────────────
      const onCanvasLeave = () => {
        if (!storeRef.current.noteEditorActive || editDrag) return   // a note being dragged keeps its length label
        setEditTooltip(null)
        const n = editSelectedNotes.size
        const hint = n > 0 ? t`Notes selected: ${n} · Right-click for options` : NES.defaultHint
        if (NES.hoverHint !== hint) {
          NES.hoverHint = hint
          NES.onHintChange?.()
        }
      }

      // ── Register edit handlers ────────────────────────────────────────────
      app.canvas.addEventListener('pointerdown',   onEditDown)
      app.canvas.addEventListener('pointermove',   onEditMove)
      app.canvas.addEventListener('pointerup',     onEditUp)
      app.canvas.addEventListener('pointercancel', onEditUp)
      app.canvas.addEventListener('contextmenu',   onEditContext)
      app.canvas.addEventListener('mouseleave',    onCanvasLeave)
      window.addEventListener('keydown', onEditKey, { capture: true })
      offEditKey = () => window.removeEventListener('keydown', onEditKey, { capture: true })
      velCanvas.addEventListener('pointerdown',   onVelPointerDown)
      velCanvas.addEventListener('pointermove',   onVelPointerMove)
      velCanvas.addEventListener('pointerup',     onVelPointerUp)
      velCanvas.addEventListener('pointercancel', onVelPointerUp)
      velCanvas.addEventListener('pointerleave',  onVelPointerLeave)

      // ── Initial draw ──────────────────────────────────────────────────────
      startKeyView()
      {
        const { keyView: v, keyViewLo: lo, keyViewHi: hi } = useStore.getState()
        lastKeySizeRef.current = `${v.v0}/${v.vw}/${lo}/${hi}`
      }
      applyResize(el.clientWidth || 800, el.clientHeight || 600, window.devicePixelRatio || 1)
      // Redraw every tick during playback or note editing (both need continuous
      // animation — scrolling playhead, drag previews, selection pulse). Otherwise
      // only redraw when dirtyRef was flagged by an actual relevant change, so an
      // idle piano roll doesn't burn a full core recomputing an unchanged frame
      // 60x/second.
      app.ticker.add(() => {
        const { playbackState, noteEditorActive } = storeRef.current
        if (playbackState !== 'playing' && !noteEditorActive && !dirtyRef.current) return
        dirtyRef.current = false
        drawFrame()
        drawVelocityLane()
      })

      // ── Real window/layout resizes — routed through the same applyResize +
      // last-requested-size check as drawFrame's own per-tick guard, so the
      // two paths can't fight each other (e.g. both resizing the same frame
      // to two different DPR readings taken a moment apart). ───────────────
      roInstance = new ResizeObserver(() => {
        if (!appRef.current) return
        const w = el.clientWidth, h = el.clientHeight
        const dpr = window.devicePixelRatio || 1
        if (w <= 0 || h <= 0) return
        if (w === lastSizeW && h === lastSizeH && dpr === lastSizeDpr) return
        applyResize(w, h, dpr)
      })
      roInstance.observe(el)
    })

    return () => {
      disposed = true
      offEditKey?.()
      roInstance?.disconnect()
      if (dprQuery && onDprChangeHandler) dprQuery.removeEventListener('change', onDprChangeHandler)
      NES.onResetRequest = null
      if (overlayCanvasRef.current) {
        try { overlayCanvasRef.current.remove() } catch {}
        overlayCanvasRef.current = null
        overlayCtxRef.current    = null
      }
      if (velocityCanvasRef.current) {
        try { velocityCanvasRef.current.remove() } catch {}
        velocityCanvasRef.current = null
        velocityCtxRef.current    = null
      }
      try { hitEffectsRef.current?.destroy() } catch {}
      hitEffectsRef.current = null
      if (appRef.current) {
        try { appRef.current.canvas.remove() } catch {}
        try { appRef.current.destroy(false) } catch {}
        appRef.current = null
      }
    }
  }, [])

  return (
    <div
      ref={containerRef}
      style={{ width: '100%', height: '100%', background: 'var(--bg)', overflow: 'hidden', position: 'relative' }}
    >
      <LoopOverlay />
      {/* ── Note-name tooltip — shown in edit mode when note is too small for inline text ── */}
      {editTooltip && (
        <div style={{
          position: 'fixed',
          left: editTooltip.x + 14,
          top:  editTooltip.y - (editTooltip.tall ? 44 : 28),
          zIndex: 9500,
          background: 'var(--pianoroll-tooltip-bg)',
          border: '1px solid var(--state-hover-border)',
          borderRadius: 'var(--radius-sm)',
          padding: '2px 8px',
          fontSize: 'var(--text-xs)',
          fontFamily: 'var(--font-mono)',
          color: 'var(--text-default)',
          pointerEvents: 'none',
          userSelect: 'none',
          whiteSpace: 'nowrap',
          boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
        }}>
          {editTooltip.label}
        </div>
      )}

      {contextMenu && (
        <div
          ref={placeNoteMenu}
          key={`${contextMenu.x},${contextMenu.y}`}
          role="menu"
          aria-label={t`Note actions`}
          onMouseDown={e => e.stopPropagation()}
          style={{
            position: 'fixed',
            left: contextMenu.x, top: contextMenu.y,
            zIndex: 9800,
            background: 'var(--panel)',
            border: '1px solid var(--state-hover-border)',
            borderRadius: 'var(--radius-sm)',
            padding: '4px 0',
            minWidth: 160,
            whiteSpace: 'nowrap',
            boxShadow: '0 4px 16px rgba(0,0,0,0.55)',
            fontFamily: 'var(--font-ui)',
            fontSize: 12,
          }}
        >
          {contextMenu.options.map((opt, i) => (
            <div
              key={i}
              role="menuitem"
              aria-disabled={opt.disabled}
              onClick={() => { if (!opt.disabled) opt.onClick() }}
              style={{
                padding: '6px 14px',
                display: 'flex', alignItems: 'center', gap: 8,
                cursor: opt.disabled ? 'default' : 'pointer',
                color: opt.disabled ? 'var(--text-disabled-icon)' : opt.destructive ? 'var(--status-error)' : 'var(--text-default)',
                opacity: opt.disabled ? 0.5 : 1,
              }}
              onMouseEnter={e => { if (!opt.disabled) (e.currentTarget as HTMLElement).style.background = 'var(--state-hover-overlay-white)' }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'transparent' }}
            >
              {opt.swatchColor && (
                <span style={{ width: 9, height: 9, borderRadius: 2, background: opt.swatchColor, flexShrink: 0 }} />
              )}
              {opt.label}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
