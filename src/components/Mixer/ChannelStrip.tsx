import { useState, useRef, useLayoutEffect, useEffect, useCallback } from 'react'
import { Eye, GripVertical } from 'lucide-react'
import { useStore } from '../../store'
import { trackColorAsDrawn, isHomogeneousHandTrack } from '../../utils/handColors'
import { shownColour } from '../../theme/noteShades'
import { handHex } from '../../utils/handPalette'
import { t } from '../../utils/i18n'
import { trackLabel } from '../../utils/trackLabel'
import { useDevicePixelRatio } from '../../hooks/useDevicePixelRatio'
import MixerKnob from './MixerKnob'
import PianoKeysIcon from '../PianoKeysIcon'
import Tooltip, { TooltipBox, useHoverGuard } from '../Tooltip'
import { MarqueeText } from '../MarqueeText'
import {
  setChannelChorus,
  setChannelReverb,
  setChannelPan,
  setChannelVolume,
} from '../../audio/engine'

// ── VU meter constants ────────────────────────────────────────────────────────
const SEG_H    = 4    // segment height in CSS px
const SEG_GAP  = 2    // gap between segments
const SEG_UNIT = SEG_H + SEG_GAP
const VU_W     = 16   // canvas CSS width in px

// ── Draw VU — segmented bars in track color, no zone gradient ────────────────
// Active segments at full track color; inactive at dim (alpha 0.08).
function drawVU(
  canvas: HTMLCanvasElement,
  level: number,
  color: string,
  segs: number,
  canvasH: number,
) {
  const dpr = window.devicePixelRatio || 1
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)

  const activeSeg = Math.floor(level * segs)
  const w = VU_W * dpr

  ctx.fillStyle = color
  for (let i = 0; i < segs; i++) {
    const y = (canvasH - (i + 1) * SEG_UNIT) * dpr
    ctx.globalAlpha = i < activeSeg ? 1 : 0.08
    ctx.fillRect(0, y, w, SEG_H * dpr)
  }
  ctx.globalAlpha = 1
}

// ── EyeClosed — copied from TrackPanel (not yet exported from there) ──────────
function EyeClosed({ size = 12 }: { size?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="m15 18-.722-3.25"/>
      <path d="M2 8a10.645 10.645 0 0 0 20 0"/>
      <path d="m20 15-1.726-2.05"/>
      <path d="m4 15 1.726-2.05"/>
      <path d="m9 18 .722-3.25"/>
    </svg>
  )
}

// ── IBtn — icon button, matches TrackPanel's IBtn exactly. Stylish tooltip
// (title + description) tracked via React state; the color hover stays a
// direct DOM mutation (unchanged, cheap) since it doesn't need a re-render. ─
function IBtn({ children, onClick, active, title, description, activeColor = 'var(--text-amber)' }: {
  children: React.ReactNode
  onClick: () => void
  active?: boolean
  title?: string
  description?: string
  activeColor?: string
}) {
  const ref = useRef<HTMLButtonElement>(null)
  const [hover, setHover] = useState(false)
  useHoverGuard(ref, hover, setHover)  // the Mixer closes under the pointer
  return (
    <button
      ref={ref}
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: 26, height: 26, background: 'transparent',
        border: `1.5px solid ${active ? activeColor : 'var(--border2)'}`,
        cursor: 'pointer', borderRadius: 4, transition: 'color 0.1s, border-color 0.1s',
        color: active ? activeColor : 'var(--text-icon-inactive)', flexShrink: 0,
      }}
      onMouseEnter={e => { if (!active) e.currentTarget.style.color = 'var(--text-icon-hover)'; setHover(true) }}
      onMouseLeave={e => { e.currentTarget.style.color = active ? activeColor : 'var(--text-icon-inactive)'; setHover(false) }}
    >
      {children}
      {title && (
        <TooltipBox
          anchorRect={hover ? ref.current?.getBoundingClientRect() ?? null : null}
          // oneLine wants a single string — description is the more useful
          // half (what clicking actually does), title alone is just the
          // button's own state name (e.g. "Mute"), so it's the fallback.
          content={{ title: description ?? title }}
          visible={hover}
          oneLine
        />
      )}
    </button>
  )
}

// ── Fader constants ───────────────────────────────────────────────────────────
const HANDLE_H = 20
const HANDLE_W = 46

// ── Fader tick marks — alternating major/minor on both sides of the track ────
// Major ticks at every 4th position; minor between them.
const FADER_TICK_COUNT = 13
const FADER_MAJOR_EVERY = 4
// Reserve space at the top of the fader so the dB pill and handle never overlap
const FADER_TOP_PAD = 24

// ── ChannelStrip props ────────────────────────────────────────────────────────
export interface ChannelStripProps {
  trackIndex: number
  // ── Drag-to-reorder — locked (piano/keys) strips render no grip and never
  // participate; set by MixerConsole.tsx, same pattern as TrackPanel's group
  // drag-reorder. ───────────────────────────────────────────────────────────
  locked?: boolean
  isDragging?: boolean
  onDragStart?: () => void
  onDragEnd?: () => void
  onDrop?: () => void
}

// ── ChannelStrip — single 108×480 mixer channel strip ────────────────────────
export default function ChannelStrip({ trackIndex, locked, isDragging, onDragStart, onDragEnd, onDrop }: ChannelStripProps) {

  // ── Store reads ───────────────────────────────────────────────────────────
  const audioEngine  = useStore(s => s.audioEngine)
  // ── Select only this channel's own track object, not the whole `tracks`
  // array. `updateTrack` replaces the array on every fader mousemove (dozens
  // of times a second); since unchanged entries keep their original object
  // reference, subscribing to `s.tracks` as a whole made every ChannelStrip
  // re-render on every OTHER channel's drag tick too — 8 strips re-rendering
  // per pixel of one drag, which is what was making playback stutter while
  // dragging. Narrowing the selector to just this track lets zustand bail
  // out (reference-equal) for every strip except the one actually moving. ──
  const track        = useStore(s => s.tracks.find(t => t.index === trackIndex))
  const updateTrack  = useStore(s => s.updateTrack)
  const midi         = useStore(s => s.midi)
  // Console stays mounted (display:none) after first open so internal state
  // survives hide/show — gate the VU rAF loop below on this, not just mount.
  const mixerOpen    = useStore(s => s.mixerOpen)

  const parsedTrack = midi?.tracks.find((t: any) => t.index === trackIndex)

  const knobsDisabled = audioEngine === 'gm'

  // ── Fallback track color — resolved from var(--track-color-fallback) once on mount ───
  // Canvas 2D fillStyle (VU meter, below) can't consume a var() string directly, so this
  // ref caches the resolved value; index.css stays the single source of truth for it.
  const fallbackColorRef = useRef('#808080')
  useEffect(() => {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--track-color-fallback').trim()
    if (v) fallbackColorRef.current = v
  }, [])

  // ── Derived display data ──────────────────────────────────────────────────
  const trackName   = trackLabel(track) ?? (parsedTrack as any)?.name ?? ''
  // Fallback color for tracks with no assigned color — also feeds the Canvas VU-meter
  // fillStyle below, and Canvas 2D can't resolve a var() string, so fallbackColorRef
  // resolves var(--track-color-fallback) from index.css once on mount (see below);
  // '#808080' here only covers the sliver of first render before that effect runs.
  const ownColor    = (track as any)?.color   ?? (parsedTrack as any)?.color   ?? fallbackColorRef.current
  // a hand's own track in its hand's colour, as on the piano roll (the meter's canvas needs the plain hex)
  const trackColor  = trackColorAsDrawn(ownColor, parsedTrack?.notes)
  const { lh, rh }  = handHex()
  const meterColor  = isHomogeneousHandTrack(parsedTrack?.notes ?? []) ? (parsedTrack!.notes[0].hand === 'L' ? lh : rh) : ownColor
  // MIDI channel from the file (0-based) — NOT the same as trackIndex
  const midiChannel = (parsedTrack as any)?.channel ?? 0

  const muted        = track?.muted        ?? false
  const solo         = track?.solo         ?? false
  const visible      = track?.visible      ?? true
  const showOnKeyboard = track?.showOnKeyboard ?? false

  // ── Knob/fader state — lives in store (per-track), seeded from CC data on
  // file load — lets MixerConsole diff against mixerBaseline on close to
  // detect unsaved changes and offer to persist them back into the file. ──
  const [dragging, setDragging] = useState(false)
  const chorus = track?.chorus ?? 0
  const reverb = track?.reverb ?? 0
  const pan    = track?.pan    ?? 0
  const volume = track?.volume ?? 1

  // ── Knob handlers — update store and send CC to the Samples engine ───────
  const handleChorus = useCallback((v: number) => { updateTrack(trackIndex, { chorus: v }); setChannelChorus(midiChannel, v) }, [trackIndex, midiChannel, updateTrack])
  const handleReverb = useCallback((v: number) => { updateTrack(trackIndex, { reverb: v }); setChannelReverb(midiChannel, v) }, [trackIndex, midiChannel, updateTrack])
  const handlePan    = useCallback((v: number) => { updateTrack(trackIndex, { pan: v });    setChannelPan(midiChannel, v)    }, [trackIndex, midiChannel, updateTrack])

  // ── VU meter — refs avoid re-renders in the rAF loop ─────────────────────
  const vuRef    = useRef<HTMLCanvasElement>(null)
  const vuLevel  = useRef(0)
  const colorRef = useRef(meterColor)
  const rafRef   = useRef(0)

  // ── Keep colorRef current so rAF closure always sees the latest track color ─
  useEffect(() => { colorRef.current = meterColor }, [meterColor])

  // ── VU+Fader section height — measured via ResizeObserver ─────────────────
  const sectionRef = useRef<HTMLDivElement>(null)
  const [sectionH, setSectionH] = useState(250)

  useLayoutEffect(() => {
    const el = sectionRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSectionH(e.contentRect.height))
    ro.observe(el)
    setSectionH(el.getBoundingClientRect().height)
    return () => ro.disconnect()
  }, [])

  // Derived VU canvas height from section height (8px top padding, 0px bottom)
  const vuCanvasH = Math.max(30, sectionH - 8)
  const vuSegs    = Math.max(5, Math.floor(vuCanvasH / SEG_UNIT))

  // ── Resize canvas when section height OR device pixel ratio changes ────────
  // Without the dpr dependency, a live Windows-scaling change left the
  // backing store sized for the OLD ratio while drawVU (below) kept reading
  // a fresh devicePixelRatio every frame — new-ratio coordinates drawn onto
  // an old-ratio-sized canvas, clipped/mis-scaled until something else
  // happened to change the panel's layout height. ────────────────────────
  const dpr = useDevicePixelRatio()
  useLayoutEffect(() => {
    const canvas = vuRef.current
    if (!canvas) return
    canvas.width  = VU_W * dpr
    canvas.height = vuCanvasH * dpr
    canvas.style.width  = VU_W + 'px'
    canvas.style.height = vuCanvasH + 'px'
  }, [vuCanvasH, dpr])

  // ── VU subscription — watches currentTime to scan active notes by velocity ─
  // Uses useStore.subscribe (not useStore hook) so velocity updates don't cause
  // re-renders; the rAF loop picks up the ref values each frame instead.
  useEffect(() => {
    const unsub = useStore.subscribe(state => {
      const { currentTime, playbackState, midi: md, tracks: tks } = state
      if (playbackState !== 'playing' || !md) return
      const tr = tks.find(t => t.index === trackIndex)
      if (!tr || tr.muted) return
      const pt = md.tracks.find((t: any) => t.index === trackIndex)
      if (!pt) return

      let maxVel = 0
      for (const note of pt.notes) {
        // Notes are sorted by time — skip once past current window
        if (note.time > currentTime + 0.02) break
        if (currentTime < note.time + note.duration && note.velocity > maxVel)
          maxVel = note.velocity
      }
      // Scale by the channel's fader volume so dragging it visibly moves the
      // meter — previously this showed raw note velocity only, so the meter
      // never reacted to the fader at all.
      if (maxVel > 0) vuLevel.current = maxVel * tr.volume
    })
    return unsub
  }, [trackIndex])

  // ── rAF decay loop — decays level each frame, redraws segmented bars ────────
  // Gated on mixerOpen: this component stays mounted (display:none) after
  // first open, and rAF keeps firing regardless of CSS visibility — without
  // this guard the canvas fill-rect loop runs forever after the Mixer closes.
  useEffect(() => {
    if (!mixerOpen) return
    const loop = () => {
      vuLevel.current = Math.max(0, vuLevel.current - 0.013)
      if (vuRef.current) {
        drawVU(vuRef.current, vuLevel.current, shownColour(colorRef.current), vuSegs, vuCanvasH)
      }
      rafRef.current = requestAnimationFrame(loop)
    }
    rafRef.current = requestAnimationFrame(loop)
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current) }
  }, [vuSegs, vuCanvasH, mixerOpen])

  // ── Fader drag ────────────────────────────────────────────────────────────
  const handleFaderMouseDown = useCallback((e: React.MouseEvent) => {
    if (muted) return
    e.preventDefault()
    e.stopPropagation()
    setDragging(true)
    const startY   = e.clientY
    const startVol = volume
    const travel   = sectionH - 8 - HANDLE_H - FADER_TOP_PAD

    const onMove = (me: MouseEvent) => {
      const v = Math.max(0, Math.min(1, startVol + -(me.clientY - startY) / travel))
      updateTrack(trackIndex, { volume: v })
      setChannelVolume(midiChannel, v)
    }
    const onUp = () => {
      setDragging(false)
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup',   onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup',   onUp)
  }, [muted, volume, sectionH, trackIndex, midiChannel, updateTrack])

  // Muted → fader slides gracefully to bottom (0) in 150ms ease-out
  const visualVolume = muted ? 0 : volume
  const handleTop    = FADER_TOP_PAD + (1 - visualVolume) * (sectionH - 8 - HANDLE_H - FADER_TOP_PAD)

  // dB readout: standard unity mapping (volume 1 = 0 dB, 0 = −∞)
  const dbText = volume === 0 ? '−∞' : (20 * Math.log10(volume)).toFixed(1)

  return (
    <div
      onDragOver={!locked ? (e) => e.preventDefault() : undefined}
      onDrop={!locked ? (e) => { e.preventDefault(); onDrop?.() } : undefined}
      style={{
        width: 120, height: 574, flexShrink: 0,
        background: 'var(--bg-tile)',
        border: '1px solid var(--border2)',
        borderRadius: 'var(--radius-md)',
        display: 'flex', flexDirection: 'column',
        overflow: 'hidden',
        userSelect: 'none',
        position: 'relative',
        opacity: isDragging ? 0.4 : 1,
      }}>

      {/* ── Track name bar ────────────────────────────────────────────────── */}
      <div style={{
        height: 30, flexShrink: 0, display: 'flex', alignItems: 'center',
        borderBottom: '1px solid var(--border)', overflow: 'hidden',
      }}>
        <div style={{ width: 3, alignSelf: 'stretch', background: trackColor, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0, paddingLeft: 6, paddingRight: 4 }}>
          <MarqueeText
            name={trackName}
            spanStyle={{ fontSize: 'var(--text-xs)', color: 'var(--text-dim)', fontWeight: 500 }}
          />
        </div>
        {!locked && (
          <Tooltip title={t`Reorder`} description={t`Drag this strip left/right to change its position in the Mixer`}>
          <button
            draggable
            onMouseDown={(e) => e.stopPropagation()}
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); onDragStart?.() }}
            onDragEnd={onDragEnd}
            style={{
              background: 'none', border: 'none', cursor: 'grab',
              color: 'var(--text-inactive)', display: 'flex', alignItems: 'center',
              padding: '0 5px 0 2px', flexShrink: 0,
            }}
          >
            <GripVertical size={11} />
          </button>
          </Tooltip>
        )}
      </div>

      {/* ── Chorus knob ───────────────────────────────────────────────────── */}
      <div style={{
        height: 66, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        overflow: 'hidden',
      }}>
        <MixerKnob
          value={chorus} onChange={handleChorus}
          accentColor="var(--knob-chorus)" size={52}
          disabled={knobsDisabled} label={'Chorus'} labelOffset={-10}
          title={'Chorus'} description={t`Thickens the tone`}
          disabledHint={t`Switch to the Studio or Native engine to use Chorus.`}
        />
      </div>

      {/* ── Reverb knob ───────────────────────────────────────────────────── */}
      <div style={{
        height: 66, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        overflow: 'hidden',
      }}>
        <MixerKnob
          value={reverb} onChange={handleReverb}
          accentColor="var(--knob-reverb)" size={52}
          disabled={knobsDisabled} label={'Reverb'} labelOffset={-10}
          title={'Reverb'} description={t`Adds room/space ambience`}
          disabledHint={t`Switch to the Studio or Native engine to use Reverb.`}
        />
      </div>

      {/* ── Pan knob — L/R flanking labels ───────────────────────────────── */}
      <div style={{
        height: 66, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        overflow: 'hidden',
        gap: 6,
      }}>
        <span style={{
          fontSize: 9, fontFamily: 'var(--font-mono)', letterSpacing: '0.06em',
          color: 'var(--text-dimmest)', fontWeight: 700, lineHeight: 1,
          marginBottom: 14,
        }}>L</span>
        <MixerKnob
          value={pan} onChange={handlePan}
          accentColor="var(--knob-amber)" size={52}
          disabled={knobsDisabled} bipolar label={t`Pan`}
          title={t`Pan`} description={t`Left/right position in the stereo field`}
          disabledHint={t`Switch to the Studio or Native engine to use Pan.`}
        />
        <span style={{
          fontSize: 9, fontFamily: 'var(--font-mono)', letterSpacing: '0.06em',
          color: 'var(--text-dimmest)', fontWeight: 700, lineHeight: 1,
          marginBottom: 14,
        }}>R</span>
      </div>

      {/* ── Mute overlay — grey wash over entire strip; M button sits above it ── */}
      {muted && (
        <div style={{
          position: 'absolute', inset: 0,
          background: 'rgba(0, 0, 0, 0.45)',
          borderRadius: 'var(--radius-md)',
          pointerEvents: 'none',
          zIndex: 1,
        }} />
      )}

      {/* ── M / S / Eye / Keyboard buttons ───────────────────────────────── */}
      <div style={{
        height: 46, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        gap: 3, padding: 0,
        position: 'relative', zIndex: 2,
      }}>
        <IBtn
          onClick={() => useStore.getState().setTrackMuted(trackIndex, !muted)}
          active={muted} title={muted ? t`Unmute` : t`Mute`}
          description={muted ? t`Unmute audio` : t`Mute audio`}
          activeColor="var(--status-error)"
        >
          <span style={{ fontSize: 14, fontWeight: 700, fontFamily: 'var(--font-mono)', lineHeight: 1 }}>M</span>
        </IBtn>
        <IBtn
          onClick={() => updateTrack(trackIndex, { solo: !solo })}
          active={solo} title={solo ? t`Unsolo` : t`Solo`}
          description={solo ? t`Unsolo track` : t`Solo track`}
          activeColor="var(--text-amber)"
        >
          <span style={{ fontSize: 14, fontWeight: 700, fontFamily: 'var(--font-mono)', lineHeight: 1 }}>S</span>
        </IBtn>
        <IBtn
          onClick={() => updateTrack(trackIndex, { visible: !visible })}
          active={true} title={visible ? t`Hide in roll` : t`Show in roll`}
          description={visible ? t`Hide notes on the Piano Roll` : t`Show notes on the Piano Roll`}
          activeColor={visible ? 'var(--status-success-text)' : 'var(--status-error-hover)'}
        >
          {visible ? <Eye size={14} /> : <EyeClosed size={14} />}
        </IBtn>
        <IBtn
          onClick={() => updateTrack(trackIndex, { showOnKeyboard: !showOnKeyboard })}
          active={showOnKeyboard} title={showOnKeyboard ? t`Lit on keyboard` : t`Not lit on keyboard`}
          description={showOnKeyboard ? t`Notes light up on keyboard` : t`Notes won’t light up on the keyboard`}
          activeColor="var(--text-amber)"
        >
          <PianoKeysIcon />
        </IBtn>
      </div>

      {/* ── VU meter + Fader (flex-grow, fills remaining height) ──────────── */}
      <div ref={sectionRef} style={{
        flex: 1, minHeight: 0,
        display: 'flex', gap: 6,
        padding: '8px 8px 0',
      }}>

        {/* VU meter — driven by MIDI velocity via useStore.subscribe */}
        <div style={{ display: 'flex', alignItems: 'flex-end', flexShrink: 0 }}>
          <canvas ref={vuRef} style={{ display: 'block', imageRendering: 'pixelated' }} />
        </div>

        {/* ── Fader ─────────────────────────────────────────────────────── */}
        <div style={{ flex: 1, position: 'relative', cursor: muted ? 'not-allowed' : 'default' }}>

          {/* Fader tick marks — major every 4th, minor between, on both sides.
              The floor tick (bottom of travel) swaps its dashes for "−∞" /
              "dB" text instead, like a hardware fader's printed minimum. ── */}
          {Array.from({ length: FADER_TICK_COUNT }, (_, i) => {
            const travel   = sectionH - 8 - HANDLE_H - FADER_TOP_PAD
            const y        = FADER_TOP_PAD + HANDLE_H / 2 + i * (travel / (FADER_TICK_COUNT - 1))
            const isMajor  = i % FADER_MAJOR_EVERY === 0
            const isFloor  = i === FADER_TICK_COUNT - 1
            const tickW    = isMajor ? 7 : 4
            const tickH    = 1
            const color    = isMajor ? 'var(--fader-tick-major)' : 'var(--fader-tick-minor)'
            if (isFloor) {
              return (
                <div key={i}>
                  <span style={{
                    position: 'absolute', right: 'calc(50% + 5px)', top: y,
                    transform: 'translateY(-50%)', whiteSpace: 'nowrap',
                    fontSize: 9, fontFamily: 'var(--font-mono)', color: 'var(--text-dim)',
                  }}>
                    −∞
                  </span>
                  <span style={{
                    position: 'absolute', left: 'calc(50% + 5px)', top: y,
                    transform: 'translateY(-50%)', whiteSpace: 'nowrap',
                    fontSize: 9, fontFamily: 'var(--font-mono)', color: 'var(--text-dim)',
                  }}>
                    dB
                  </span>
                </div>
              )
            }
            return (
              <div key={i}>
                {/* Left tick */}
                <div style={{
                  position: 'absolute',
                  right: `calc(50% + 3.5px)`,
                  top: y - tickH / 2,
                  width: tickW, height: tickH,
                  background: color, borderRadius: 1,
                }} />
                {/* Right tick */}
                <div style={{
                  position: 'absolute',
                  left: `calc(50% + 3.5px)`,
                  top: y - tickH / 2,
                  width: tickW, height: tickH,
                  background: color, borderRadius: 1,
                }} />
              </div>
            )
          })}

          {/* Fader track — thin vertical line, centered */}
          <div style={{
            position: 'absolute',
            left: '50%', transform: 'translateX(-50%)',
            width: 3, borderRadius: 2,
            top: FADER_TOP_PAD + HANDLE_H / 2, bottom: HANDLE_H / 2,
            background: 'var(--border2)',
          }} />

          {/* Fader handle — amber pill with score lines; slides on mute */}
          <div
            onMouseDown={handleFaderMouseDown}
            tabIndex={muted ? -1 : 0}
            role="slider"
            aria-label={t`Channel volume`}
            aria-valuemin={0}
            aria-valuemax={1}
            aria-valuenow={volume}
            aria-disabled={muted}
            onKeyDown={e => {
              if (muted) return
              const step = (e.shiftKey ? 5 : 1) * 0.02
              let delta = 0
              if (e.key === 'ArrowUp' || e.key === 'ArrowRight') delta = step
              else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') delta = -step
              else if (e.key === 'Home') { e.preventDefault(); updateTrack(trackIndex, { volume: 0 }); setChannelVolume(midiChannel, 0); return }
              else if (e.key === 'End') { e.preventDefault(); updateTrack(trackIndex, { volume: 1 }); setChannelVolume(midiChannel, 1); return }
              else return
              e.preventDefault()
              const v = Math.max(0, Math.min(1, volume + delta))
              updateTrack(trackIndex, { volume: v })
              setChannelVolume(midiChannel, v)
            }}
            style={{
              position: 'absolute',
              left: '50%', transform: 'translateX(-50%)',
              top: handleTop,
              width: HANDLE_W, height: HANDLE_H,
              borderRadius: HANDLE_H / 2,
              background: muted ? 'var(--state-disabled)' : 'var(--accent-fill)',
              boxShadow: muted ? 'none' : '0 1px 5px var(--accent-amber-shadow)',
              cursor: muted ? 'not-allowed' : 'grab',
              zIndex: 2,
              transition: dragging
                ? 'background 150ms ease-out, box-shadow 150ms ease-out'
                : 'top 150ms ease-out, background 150ms ease-out, box-shadow 150ms ease-out',
            }}
          >
            {/* Grip score lines */}
            {[0, 1, 2].map(i => (
              <div key={i} style={{
                position: 'absolute',
                left: 9, right: 9,
                top: Math.round(5 + i * 4),
                height: 1,
                background: muted ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.18)',
                borderRadius: 1,
              }} />
            ))}
          </div>

          {/* dB readout — absolute, top of fader area, centered on line */}
          <div style={{
            position: 'absolute',
            left: '50%', transform: 'translateX(-50%)',
            top: 0, zIndex: 1,
            fontSize: 'var(--text-xs)', fontFamily: 'var(--font-mono)',
            color: 'var(--text-dim)',
            background: 'var(--bg-tile)', borderRadius: 'var(--radius-sm)',
            padding: '1px 5px', letterSpacing: '0.02em',
            whiteSpace: 'nowrap', pointerEvents: 'none',
          }}>
            {dbText} dB
          </div>

        </div>
      </div>

      {/* ── VOL label — mirrors fader row structure so text centers on fader track ── */}
      <div style={{
        height: 24, flexShrink: 0,
        display: 'flex', padding: '0 8px', gap: 6,
      }}>
        {/* Spacer matching VU canvas width — shifts content right to fader zone */}
        <div style={{ width: VU_W, flexShrink: 0 }} />
        <div style={{ flex: 1, display: 'flex', alignItems: 'flex-start', justifyContent: 'center' }}>
          <span style={{
            fontSize: 10, fontFamily: 'var(--font-mono)', letterSpacing: '0.1em',
            textTransform: 'uppercase', color: 'var(--text-dimmest)',
          }}>
            {t`Vol`}
          </span>
        </div>
      </div>

      {/* ── Track identifier pill ─────────────────────────────────────────── */}
      <div style={{
        height: 26, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '0 6px',
      }}>
        <span style={{
          fontSize: 10, fontFamily: 'var(--font-mono)', letterSpacing: '0.08em',
          color: 'var(--text-dimmest)',
          textTransform: 'uppercase',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          maxWidth: '100%', textAlign: 'center',
        }}>
          {t`Track`} {trackIndex + 1}
        </span>
      </div>
    </div>
  )
}
