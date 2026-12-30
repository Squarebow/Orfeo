// ── A tablet on the music stand: Orfeo's own practice screen ────────────────
// The same falling notes, score and keyboard as on the computer, drawn here
// from the mirrored stores, with touch buttons underneath. Drag a finger up or
// down across the falling notes to loop those bars.
import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import PianoRoll from '../../components/PianoRoll/PianoRoll'
import Keyboard from '../../components/Keyboard/Keyboard'
import ScoreView from '../../components/Practice/ScoreView'
import { useStore, playbarOn } from '../../store'
import { usePractice } from '../../practice/practiceMode'
import { rollGeometry, hitLineY } from '../../utils/rollGeometry'
import { barAt } from '../../practice/loopBars'
import { t } from '../../utils/i18n'
import { press } from './tabletLink'
import { Compact, useShortScreen, useRemoteView, PlayButton, BarStartButton, TempoButtons, HandButtons, WaitButton, LoopButton, WayButtons, LogButton } from './RemoteButtons'

/** Where a finger on the falling notes is in the song (s). */
function timeAtFinger(el: HTMLElement, clientY: number): number {
  const s = useStore.getState()
  const r = el.getBoundingClientRect()
  const g = rollGeometry(r.height, s.zoomLevel, hitLineY(r.height, r.top, playbarOn(s), s.keyboardTopY))
  return s.currentTime + (g.py - (clientY - r.top)) / g.pps
}

function LoopByFinger() {
  const ref = useRef<HTMLDivElement>(null)
  const start = useRef<{ y: number; time: number } | null>(null)
  const [band, setBand] = useState<{ top: number; height: number } | null>(null)
  const down = (e: PointerEvent) => {
    if (!ref.current) return
    ref.current.setPointerCapture(e.pointerId)
    start.current = { y: e.clientY, time: timeAtFinger(ref.current, e.clientY) }
  }
  const move = (e: PointerEvent) => {
    if (!start.current || !ref.current) return
    const top = ref.current.getBoundingClientRect().top
    const a = start.current.y - top, b = e.clientY - top
    setBand({ top: Math.min(a, b), height: Math.abs(a - b) })
  }
  const up = (e: PointerEvent) => {
    const st = start.current
    start.current = null
    setBand(null)
    if (!st || !ref.current || Math.abs(e.clientY - st.y) < 24) return   // a tap, not a drag
    const s = useStore.getState()
    const t2 = timeAtFinger(ref.current, e.clientY)
    const from = barAt(Math.max(0, Math.min(st.time, t2)), s.barStarts)
    const to = barAt(Math.max(0, Math.max(st.time, t2)), s.barStarts)
    press({ action: 'loopBars', args: { startBar: from, endBar: Math.max(from, to) } })
  }
  return (
    <div ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setBand(null) }}
      style={{ position: 'absolute', inset: 0, zIndex: 5, touchAction: 'none' }}>
      {band && <div style={{ position: 'absolute', left: 0, right: 0, top: band.top, height: band.height, background: 'var(--accent-amber-tint-bg)', borderTop: '2px solid var(--text-amber)', borderBottom: '2px solid var(--text-amber)' }} />}
    </div>
  )
}

/** `corner`: the buttons at the right end of the top line */
export default function TabletScreen({ corner }: { corner: ReactNode }) {
  const view = usePractice((s) => s.view)
  const v = useRemoteView()
  const short = useShortScreen()
  return (
    <div style={{ height: '100%', display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr) auto auto', gridTemplateColumns: 'minmax(0, 1fr)', overflow: 'hidden' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto', alignItems: 'center', gap: 12, padding: 'env(safe-area-inset-top) 4px 0 14px', borderBottom: '1px solid var(--state-hover-bg)' }}>
        <div style={{ fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.title}</div>
        <div style={{ fontSize: 14, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>{t`Bar ${v.bar} of ${v.bars}`}</div>
        {corner}
      </div>
      {/* minmax(0, …): the notes' canvas has a width of its own, and would keep a turned phone's
          column as wide as before, with everything right of the left hand cut off */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: view === 'split' ? 'minmax(0, 1fr) minmax(0, 1fr)' : 'minmax(0, 1fr)', minHeight: 0 }}>
        {view !== 'roll' && <div data-score-area style={{ position: 'relative', minHeight: 0 }}><ScoreView /></div>}
        {view !== 'score' && (
          <div data-piano-roll-area style={{ position: 'relative', isolation: 'isolate', minHeight: 0, paddingTop: 6 }}>
            <PianoRoll />
            <LoopByFinger />
          </div>
        )}
      </div>
      <Keyboard />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: short ? 4 : 8, alignItems: 'center', justifyContent: 'center', padding: short ? '4px 6px calc(4px + env(safe-area-inset-bottom))' : '8px 10px calc(8px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--state-hover-bg)' }}>
        <Compact.Provider value={short}>
          <BarStartButton /><PlayButton /><TempoButtons /><HandButtons /><WaitButton /><LoopButton /><WayButtons /><LogButton />
        </Compact.Provider>
      </div>
    </div>
  )
}
