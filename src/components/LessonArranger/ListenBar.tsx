// ── The Lesson arranger folded: a small bar over the piano roll ─────────────
// ListenBar, step 2: the place loops on the roll; "The hands are right" moves
// on to the next by itself; Back to the list opens the arranger again. When
// the last place is done it becomes the Listen strip (step 3).
// ListenThroughBar, step 3: Play / Pause through the whole song, how much is
// heard, Approve the hands once you've reached the end, Back to the arranger.
// Both drag from anywhere but their buttons.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { currentSongPractice } from '../../practice/practiceMode'
import { confirmPlace, showPlace, approveArrangerHands } from '../../practice/arrangerHands'
import { passagesOf, togglePassagePlay, endHandCheck } from '../../utils/handCheck'
import { usePlayback } from '../../hooks/usePlayback'
import { reachedNow, songListenEnd, heardThrough, heardShare, useListenThrough } from '../../practice/listenThrough'

export default function ListenBar({ onFix }: { onFix: (track: number) => void }) {
  useStore(s => s.handCheckRev)
  const handCheck = useStore(s => s.handCheck)
  const playing = useStore(s => s.playbackState === 'playing')
  const st = currentSongPractice()
  const left = st && (st.state === 'check' || st.state === 'ready') ? st.left : null
  const places = left !== null ? passagesOf(left) : []
  const [pos, setPos] = useState({ x: Math.round(window.innerWidth / 2 - 330), y: 160 })
  const drag = useRef<{ dx: number; dy: number } | null>(null)
  useEffect(() => {
    const move = (e: MouseEvent) => { if (drag.current) setPos({ x: e.clientX - drag.current.dx, y: Math.max(0, e.clientY - drag.current.dy) }) }
    const up = () => { drag.current = null }
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  }, [])
  // every place done: on to step 3, listening to the whole song in its own strip
  useEffect(() => {
    if (left === null || places.length > 0) return
    endHandCheck()
    if (reachedNow() < 0.5) useStore.setState({ currentTime: 0 })
    useStore.getState().setLessonArranger({ folded: false, listening: true })
  }, [left, places.length])
  if (left === null) return null
  const i = handCheck?.index ?? 0
  const back = () => useStore.getState().setLessonArranger({ folded: false })
  const btn = { fontFamily: 'var(--font-ui)', fontSize: 12, padding: '4px 10px', borderRadius: 4, cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)' } as const
  return (
    <div className="app-no-drag orfeo-modal-glow"
      onMouseDown={e => { if ((e.target as HTMLElement).closest('[data-no-drag]')) return; drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y } }}
      style={{ position: 'fixed', left: pos.x, top: pos.y, zIndex: 900, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
        background: 'var(--bg-modal-header)', border: '1px solid var(--accent-amber-strong)', borderRadius: 6, fontFamily: 'var(--font-ui)', cursor: 'grab', userSelect: 'none' }}>
      <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-amber)' }}>{t`THE HANDS`}</span>
      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t`place ${Math.min(i + 1, places.length)} of ${places.length}`}</span>
      <button data-no-drag="true" style={btn} onClick={() => togglePassagePlay()}>{playing ? t`Pause` : t`▶ Play`}</button>
      <button data-no-drag="true" style={{ ...btn, border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: 'var(--text-amber)' }} onClick={() => confirmPlace()}>{t`The hands are right`}</button>
      <button data-no-drag="true" style={btn} onClick={() => { if (!handCheck) showPlace(left, 0); onFix(left) }}>{t`Fix`}</button>
      <button data-no-drag="true" style={btn} onClick={back}>{t`Back to the list`}</button>
    </div>
  )
}

/** Where a folded bar sits at first: the middle of the roll, near its top */
function useBarDrag(width: number) {
  const [pos, setPos] = useState({ x: Math.round(window.innerWidth / 2 - width / 2), y: 160 })
  const drag = useRef<{ dx: number; dy: number } | null>(null)
  useEffect(() => {
    const move = (e: MouseEvent) => { if (drag.current) setPos({ x: e.clientX - drag.current.dx, y: Math.max(0, e.clientY - drag.current.dy) }) }
    const up = () => { drag.current = null }
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  }, [])
  const onMouseDown = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('[data-no-drag]')) return; drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y } }
  return { pos, onMouseDown }
}

// ── Step 3 · Listen, as a strip over the roll ───────────────────────────────
export function ListenThroughBar() {
  const playing = useStore(s => s.playbackState === 'playing')
  const st = currentSongPractice()
  const hands = st && (st.state === 'check' || st.state === 'ready') ? { left: st.left, right: st.right } : null
  useListenThrough(s => s.reached)
  useStore(s => Math.floor(s.currentTime))   // the bar fills as the song plays
  const { play, pause } = usePlayback()
  const { pos, onMouseDown } = useBarDrag(560)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const places = hands ? passagesOf(hands.left) : []
  // places still to check (Check the hands again on a song with some): the place-by-place bar
  // no two hands to listen to (a one-hand lesson, an arrangement still to split): the arranger says what's next
  useEffect(() => {
    if (!hands) useStore.getState().setLessonArranger({ listening: false })
    else if (places.length > 0) useStore.getState().setLessonArranger({ listening: false, folded: true })
  }, [hands, places.length])
  if (!hands) return null
  const end = songListenEnd()
  const reached = reachedNow()
  const heard = heardThrough(reached, end)
  const share = Math.round(heardShare(reached, end) * 100)
  const back = () => { if (useStore.getState().playbackState === 'playing') pause(); useStore.getState().setLessonArranger({ listening: false }) }
  const approve = async () => {
    if (saving) return
    setSaving(true); setError(null)
    if (useStore.getState().playbackState === 'playing') pause()
    const ok = await approveArrangerHands(hands.left, hands.right).catch(() => false)
    setSaving(false)
    // a lesson now: the arranger opens again, on Ready
    if (ok) useStore.getState().setLessonArranger({ listening: false })
    else setError(t`That didn't save.`)
  }
  const btn = { fontFamily: 'var(--font-ui)', fontSize: 12, padding: '4px 10px', borderRadius: 4, cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)' } as const
  const amber = { ...btn, border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: 'var(--text-amber)', fontWeight: 600 } as const
  return (
    <div className="app-no-drag orfeo-modal-glow" onMouseDown={onMouseDown}
      style={{ position: 'fixed', left: pos.x, top: pos.y, zIndex: 900, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
        background: 'var(--bg-modal-header)', border: '1px solid var(--accent-amber-strong)', borderRadius: 6, fontFamily: 'var(--font-ui)', cursor: 'grab', userSelect: 'none' }}>
      <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-amber)' }}>{t`3 · LISTEN`}</span>
      <button data-no-drag="true" style={amber} onClick={() => (playing ? pause() : void play())}>{playing ? t`Pause` : t`▶ Play`}</button>
      <span title={t`How much of the song you've heard or scrolled through`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ width: 90, height: 4, borderRadius: 2, background: 'var(--bg-tile)', overflow: 'hidden' }}>
          <span style={{ display: 'block', height: '100%', width: `${share}%`, background: 'var(--accent-amber-strong)' }} />
        </span>
        {/* both words in one cell, the wider one's room kept: nothing beside it moves */}
        <span style={{ display: 'inline-grid', fontSize: 12, color: 'var(--text-muted)' }}>
          <span style={{ gridArea: '1 / 1', visibility: heard ? 'visible' : 'hidden' }}>{t`heard`}</span>
          <span style={{ gridArea: '1 / 1', visibility: heard ? 'hidden' : 'visible' }}>{t`${share} % heard`}</span>
          <span aria-hidden style={{ gridArea: '1 / 1', visibility: 'hidden' }}>{t`100 % heard`}</span>
        </span>
      </span>
      {/* Approve, or what it waits for, in one cell of the wider one's size */}
      <span style={{ display: 'inline-grid', alignItems: 'center' }}>
        <button data-no-drag="true" aria-hidden={!heard} tabIndex={heard ? 0 : -1} style={{ ...amber, gridArea: '1 / 1', visibility: heard ? 'visible' : 'hidden', opacity: saving ? 0.6 : 1 }} disabled={saving || !heard} onClick={() => void approve()}>{saving ? t`Saving…` : t`Approve the hands`}</button>
        <span style={{ gridArea: '1 / 1', visibility: heard ? 'hidden' : 'visible', fontSize: 11, color: 'var(--text-dim)', textAlign: 'center' }}>{t`Approve appears at the end`}</span>
      </span>
      {error && <span style={{ fontSize: 11, color: 'var(--text-amber)' }}>{error}</span>}
      <button data-no-drag="true" style={btn} onClick={back}>{t`Back to the arranger`}</button>
    </div>
  )
}
