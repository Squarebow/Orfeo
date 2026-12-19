// ── The Lesson arranger folded: a small strip over the piano roll ───────────
// ListenBar, the hands: the places Orfeo isn't sure of, one at a time, looped
// on the roll: ‹ place 1 of 4 ›, Play, The hands are right (on to the next),
// Fix notes (the note editor on that place, then back here), Back to the
// arranger. It opens straight after the split (17. 12.: no list in a window
// covering the roll). When the last place is done it becomes the Listen strip.
// ListenThroughBar, listen: Play / Pause through the whole song, how much is
// heard in %, Approve the hands from 90 % (at once when every place was checked
// one by one), Back to the arranger.
// Both drag from anywhere but their buttons; nothing in them moves sideways
// when their words change (each changing word sits in a cell kept at its
// widest).
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { currentSongPractice } from '../../practice/practiceMode'
import { confirmPlace, showPlace, startHandsCheck, approveArrangerHands, useSongPlaces } from '../../practice/arrangerHands'
import { allChecked, toGo } from '../../practice/handPlaces'
import { passagesOf, togglePassagePlay, endHandCheck } from '../../utils/handCheck'
import { usePlayback } from '../../hooks/usePlayback'
import { stepNumber } from '../../practice/lessonArranger'
import { reachedNow, songListenEnd, heardThrough, heardShare, useListenThrough, takePlayOnOpen } from '../../practice/listenThrough'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { strip, stripLabel, stripText, btnSmall, btnPlain, btnLit } from './cardStyles'
import { DragGrip } from '../DragGrip'

/** One cell holding every word it may show, kept at the widest: the word
 *  changing never moves what's beside it */
function Cell({ show, all, style }: { show: string; all: string[]; style?: React.CSSProperties }) {
  return (
    <span style={{ display: 'inline-grid', ...style }}>
      {[...new Set([show, ...all])].map(w => <span key={w} aria-hidden={w !== show} style={{ gridArea: '1 / 1', visibility: w === show ? 'visible' : 'hidden', textAlign: 'center' }}>{w}</span>)}
    </span>
  )
}

export default function ListenBar({ onFix }: { onFix: (track: number) => void }) {
  const midi = useStore(s => s.midi)
  const handCheck = useStore(s => s.handCheck)
  const playing = useStore(s => s.playbackState === 'playing')
  const flow = useStore(s => s.lessonArranger.flow) ?? [2, 3, 4]
  const st = currentSongPractice()
  const hands = st && (st.state === 'check' || st.state === 'ready') ? { left: st.left, right: st.right } : null
  const left = hands?.left ?? null
  const list = useSongPlaces()
  const places = list?.places ?? []
  const open = toGo(list)
  const { pos, onMouseDown } = useBarDrag(780)
  const [started, setStarted] = useState(false)
  // the check runs from here too: the strip opens straight after a split or a
  // save, with the window never shown. The place you're on (the list keeps it,
  // also across Fix notes: practice/handPlaces.ts) loops on the roll at once.
  useEffect(() => {
    setStarted(false)
    if (!hands) return
    const c = startHandsCheck(hands.left, hands.right)
    if (toGo(c) > 0) showPlace(hands.left, c.at)
    setStarted(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [midi, hands?.left, hands?.right])
  // every place done: on to listening to the whole song, in its own strip
  useEffect(() => {
    if (!started || left === null || open > 0) return
    endHandCheck()
    if (reachedNow() < 0.5) useStore.setState({ currentTime: 0 })
    useStore.getState().setLessonArranger({ folded: false, listening: true })
  }, [started, left, open])
  if (left === null) return null
  const n = places.length
  const i = list?.at ?? 0
  const done = !!places[i]?.done
  // all the places stay in the count; what's still to check beside it
  const word = (k: number, ticked: boolean, left: number) => t`place ${k} of ${n}${ticked ? ' ✓' : ''} · ${left} to go`
  const go = (to: number) => { if (n) showPlace(left, (to + n) % n) }
  const back = () => { if (useStore.getState().playbackState === 'playing') useStore.setState({ playbackState: 'paused' }); useStore.getState().setLessonArranger({ folded: false }) }
  const chev: React.CSSProperties = { ...btnPlain, padding: '4px 6px' }
  return (
    <div className="app-no-drag orfeo-modal-glow" onMouseDown={onMouseDown} style={{ ...strip, left: pos.x, top: pos.y }}>
      <DragGrip />
      <span style={stripLabel}>{t`${stepNumber(flow, 2)} · The hands`}</span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <button data-no-drag="true" style={chev} disabled={n < 2} title={t`The place before`} onClick={() => go(i - 1)}><ChevronLeft size={15} /></button>
        <Cell show={n ? word(i + 1, done, open) : t`no places`} all={[word(n, true, n), t`no places`]} style={stripText} />
        <button data-no-drag="true" style={chev} disabled={n < 2} title={t`The next place`} onClick={() => go(i + 1)}><ChevronRight size={15} /></button>
      </span>
      <button data-no-drag="true" style={btnPlain} onClick={() => togglePassagePlay()}><Cell show={playing ? t`Pause` : t`▶ Play`} all={[t`Pause`, t`▶ Play`]} /></button>
      <button data-no-drag="true" style={{ ...btnSmall, fontWeight: 600 }} onClick={() => hands && confirmPlace(hands.left, hands.right)}>{t`The hands are right`}</button>
      <button data-no-drag="true" style={btnPlain} onClick={() => { if (!handCheck) showPlace(left, i); onFix(left) }}>{t`Fix notes`}</button>
      <button data-no-drag="true" style={btnPlain} onClick={back}>{t`Back to the arranger`}</button>
    </div>
  )
}

/** Where a folded strip sits at first: the middle of the roll, near its top */
function useBarDrag(width: number) {
  const [pos, setPos] = useState({ x: Math.max(8, Math.round(window.innerWidth / 2 - width / 2)), y: 160 })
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

// ── Listen, as a strip over the roll ────────────────────────────────────────
export function ListenThroughBar() {
  const playing = useStore(s => s.playbackState === 'playing')
  const flow = useStore(s => s.lessonArranger.flow) ?? [2, 3, 4]
  const st = currentSongPractice()
  const hands = st && (st.state === 'check' || st.state === 'ready') ? { left: st.left, right: st.right } : null
  useListenThrough(s => s.reached)
  useStore(s => Math.floor(s.currentTime))   // the bar fills as the song plays
  const { play, pause } = usePlayback()
  const { pos, onMouseDown } = useBarDrag(640)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const list = useSongPlaces()
  const places = !hands ? 0 : list ? toGo(list) : passagesOf(hands.left).length
  // every place was checked one by one: Approve is there at once, no second
  // round through the whole song first (19. 12., the user's 3rd test)
  const checked = allChecked(list)
  // places still to check (Check the hands again on a song with some): the place-by-place strip
  // no two hands to listen to (a one-hand lesson, an arrangement still to split): the arranger says what's next
  useEffect(() => {
    if (!hands) useStore.getState().setLessonArranger({ listening: false })
    else if (places > 0) useStore.getState().setLessonArranger({ listening: false, folded: true })
  }, [hands, places])
  useEffect(() => { if (takePlayOnOpen() && hands && places === 0) play() }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  if (!hands) return null
  const end = songListenEnd()
  const reached = reachedNow()
  const heard = checked || heardThrough(reached, end)
  // the % from the start, while playing and at the end: 100 % once you're there
  const share = checked ? 100 : Math.round(heardShare(reached, end) * 100)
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
  return (
    <div className="app-no-drag orfeo-modal-glow" onMouseDown={onMouseDown} style={{ ...strip, left: pos.x, top: pos.y }}>
      <DragGrip />
      <span style={stripLabel}>{t`${stepNumber(flow, 3)} · Listen`}</span>
      <button data-no-drag="true" style={{ ...btnSmall, fontWeight: 600 }} onClick={() => (playing ? pause() : void play())}><Cell show={playing ? t`Pause` : t`▶ Play`} all={[t`Pause`, t`▶ Play`]} /></button>
      <span title={checked ? t`You've checked every place Orfeo wasn't sure of` : t`How much of the song you've heard or scrolled through`} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 110, height: 5, borderRadius: 2, background: 'var(--bg-tile)', overflow: 'hidden' }}>
          <span style={{ display: 'block', height: '100%', width: `${share}%`, background: 'var(--accent-amber-strong)' }} />
        </span>
        <Cell show={checked ? t`100 % checked` : t`${share} % heard`} all={[t`100 % heard`, t`100 % checked`]} style={stripText} />
      </span>
      {/* Approve, or what it waits for, in one cell of the wider one's size; lit once it's there */}
      <span style={{ display: 'inline-grid', alignItems: 'center' }}>
        <button data-no-drag="true" aria-hidden={!heard} tabIndex={heard ? 0 : -1}
          style={{ ...btnSmall, ...btnLit, gridArea: '1 / 1', visibility: heard ? 'visible' : 'hidden', opacity: saving ? 0.6 : 1 }}
          disabled={saving || !heard} onClick={() => void approve()}>{saving ? t`Saving…` : t`Approve the hands`}</button>
        <span style={{ ...stripText, gridArea: '1 / 1', visibility: heard ? 'hidden' : 'visible', fontSize: 12, textAlign: 'center' }}>{t`Approve appears at 90 %`}</span>
      </span>
      {error && <span style={{ ...stripText, color: 'var(--text-amber)' }}>{error}</span>}
      <button data-no-drag="true" style={btnPlain} onClick={back}>{t`Back to the arranger`}</button>
    </div>
  )
}
