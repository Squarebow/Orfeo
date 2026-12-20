import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { ListOrdered, ChevronUp, ChevronDown, X, Settings2, Sparkles, GraduationCap } from 'lucide-react'
import { featValue, barIcon, popTitle, useDragAnywhere } from '../Practice/practiceBar'
import { DragGrip } from '../DragGrip'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { stepInView, nextInView, inView, type QueueView } from '../../utils/queueView'
import { useQueueView, useShownQueue, setCurrentQueueView, queueSongKind } from '../../practice/queueViewState'
import { usePractice } from '../../practice/practiceMode'
import { queueStep, openQueueAt } from '../../utils/queueControl'
import { getLibraryDragPaths, setLibraryDragPaths } from '../../utils/libraryDrag'
import { libraryDisplayName } from '../../utils/libraryNames'
import { LibrarySongName } from '../SettingsPanel/LibrarySongName'
import Tooltip from '../Tooltip'
import { holdWindowDrag } from '../ContextMenu'
import { nameStyle } from '../Settings/QuickRow'  // same look as a setting's name in Setup
import { PRACTICE_PREP_VISIBLE } from '../../utils/practiceReadiness'
import { useReadyScan, scanForPracticeReady, stopReadyScan, readyToAdd, rescanForLessons, checkOffered } from '../../practice/scanReady'
import { useHandPrescan, prescanLibrary } from '../../practice/handPrescan'

// ── Scan for practice-ready songs (practice/scanReady.ts): the last row of the
// playlist's Lessons view, in playback and in practice mode. The button has a
// row of its own (Clear on its right); what it found goes underneath.
// Dev mode only until 2.0.
const FOOT_H = 26
/** A plain button at the foot of the playlist: white words, a border */
function FootButton({ label, onClick, disabled = false, ...rest }: { label: string; onClick: () => void; disabled?: boolean } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'disabled'>) {
  return (
    <button {...rest} onClick={onClick} disabled={disabled}
      style={{ height: FOOT_H, boxSizing: 'border-box', padding: '0 10px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-popover)', background: 'none', whiteSpace: 'nowrap',
        color: 'var(--text-bright)', opacity: disabled ? 0.45 : 1, cursor: disabled ? 'default' : 'pointer', fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', fontWeight: 600 }}>
      {label}
    </button>
  )
}

function ScanReadyRow({ onClear, clearTitle, clearTip }: { onClear?: (() => void) | null; clearTitle: string; clearTip: string }) {
  const { running, rescanning, done, total, added, versions } = useReadyScan()
  // the background reading has looked at the whole Library: the answer is known, adding is instant
  const bgDone = useHandPrescan(s => !s.running && s.finished !== null)
  const reading = useHandPrescan(s => s.running)
  const readDone = useHandPrescan(s => s.done)
  const readTotal = useHandPrescan(s => s.total)
  const library = useStore(s => s.libraryFiles)
  const busy = rescanning || reading
  const kinds = useHandPrescan(s => s.kinds)
  const queued = useStore(s => s.queue.paths)
  // how many of them aren't in the queue yet
  const bg = useMemo(() => {
    if (!bgDone) return null
    return readyToAdd(queued).add.length
  }, [bgDone, queued, added, kinds, library])
  // "1 song added." belongs to the last press, not to the next time the list opens
  useEffect(() => () => { if (!useReadyScan.getState().running) useReadyScan.setState({ added: null, versions: 0 }) }, [])
  // ... and none whose file was deleted: asked when the list opens or changes,
  // and on coming back to Orfeo from the folder
  useEffect(() => {
    if (!bgDone) return
    const ask = () => void checkOffered()
    ask()
    window.addEventListener('focus', ask)
    return () => window.removeEventListener('focus', ask)
  }, [bgDone, queued, library])
  const row: React.CSSProperties = {
    width: '100%', padding: '8px 10px', borderTop: '1px solid var(--bg-tile)', textAlign: 'left',
    display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, fontFamily: 'var(--font-ui)', boxSizing: 'border-box',
  }
  if (running) {
    return (
      <div style={{ ...row, color: 'var(--text-muted)' }}>
        <Sparkles size={11} style={{ color: 'var(--text-amber)', flexShrink: 0 }} />
        <span style={{ flex: 1 }}>{t`Looking for songs ready to practise… ${done} of ${total}`}</span>
        <button onClick={stopReadyScan} style={{ padding: 0, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-amber)', fontSize: 10, fontFamily: 'var(--font-ui)', textDecoration: 'underline', textUnderlineOffset: 2 }}>
          {t`Stop`}
        </button>
      </div>
    )
  }
  return (
    <div style={{ ...row, flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
      {/* one row (19. 12., the user): Add is the amber one, Rescan and Clear plain */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', alignItems: 'center', gap: 6 }}>
        <Tooltip title={bg !== null ? t`Add practice-ready songs` : t`Scan for practice-ready songs`}
          description={bg !== null
            ? t`Adds the songs ready to practise to the end of the playlist. Orfeo found them while reading your Library in the background.`
            : t`Reads every song in your Library and adds the ones ready to practise to the end of the playlist.`}>
          <button onClick={() => void scanForPracticeReady()} disabled={bg === 0}
            style={{
              justifySelf: 'start', maxWidth: '100%', overflow: 'hidden', display: 'inline-flex', alignItems: 'center', gap: 6, height: FOOT_H, boxSizing: 'border-box', padding: '0 10px', borderRadius: 'var(--radius-sm)', cursor: bg === 0 ? 'default' : 'pointer',
              border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: 'var(--text-amber)', opacity: bg === 0 ? 0.55 : 1,
              fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', fontWeight: 600, whiteSpace: 'nowrap',
            }}>
            <Sparkles size={12} /> {bg === null ? t`Scan for practice-ready songs` : bg === 0 ? t`No new practice-ready songs` : bg === 1 ? t`Add 1 practice-ready song` : t`Add ${bg} practice-ready songs`}
          </button>
        </Tooltip>
        {/* the Library folder read again from disk; how far it is goes underneath */}
        <Tooltip title={t`Rescan the Library`} description={t`Looks through your Library folder again for lessons: songs added, changed or deleted since.`}>
          <FootButton label={t`Rescan`} onClick={() => void rescanForLessons()} disabled={busy} />
        </Tooltip>
        <Tooltip title={clearTitle} description={clearTip}>
          <FootButton label={t`Clear`} onClick={() => { useReadyScan.setState({ added: null, versions: 0 }); onClear?.() }} disabled={!onClear} />
        </Tooltip>
      </div>
      {busy && (
        <span style={{ color: 'var(--text-dim)', fontSize: 10, lineHeight: 1.4 }}>
          {readTotal > 0 ? t`Looking through the Library… ${readDone} of ${readTotal}` : t`Looking through the Library…`}
        </span>
      )}
      {added !== null && !busy && (
        <span style={{ color: 'var(--text-dim)', fontSize: 10, lineHeight: 1.4 }}>
          {added === 0 ? t`No new songs found.` : added === 1 ? t`1 song added.` : t`${added} songs added.`}
          {versions > 0 && (versions === 1 ? t` 1 other version of a song was left out.` : t` ${versions} other versions of songs were left out.`)}
        </span>
      )}
    </div>
  )
}

// ── The filter at the top of the playlist (utils/queueView.ts): All | Lessons
// in playback mode, Lessons | To prepare in practice mode, each with its count.
function ViewChips({ view }: { view: QueueView }) {
  const practice = usePractice(s => s.active)
  const options: { view: QueueView; label: string; tip: string }[] = practice
    ? [{ view: 'lessons', label: t`Lessons`, tip: t`Songs ready to practise.` },
       { view: 'prepare', label: t`To prepare`, tip: t`Songs that can become lessons. Open one to try it or to prepare its hands.` }]
    : [{ view: 'songs', label: t`Songs`, tip: t`Songs to listen to, or to practise as they are. Not lessons yet.` },
       { view: 'lessons', label: t`Lessons`, tip: t`Songs ready to practise.` }]
  const counts = { all: 0, songs: useShownQueue('songs').length, lessons: useShownQueue('lessons').length, prepare: useShownQueue('prepare').length }
  return (
    <div role="tablist" aria-label={t`Show`} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, padding: '6px 10px', borderBottom: '1px solid var(--bg-tile)' }}>
      {options.map(o => {
        const on = o.view === view
        return (
          <Tooltip key={o.view} title={o.label} description={o.tip} placement="bottom">
            <button role="tab" aria-selected={on} onClick={() => setCurrentQueueView(o.view)}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%', padding: '4px 8px', borderRadius: 'var(--radius-sm)', cursor: 'pointer',
                border: `1px solid ${on ? 'var(--accent-amber-strong)' : 'var(--border)'}`, background: on ? 'var(--accent-amber-subtle)' : 'none',
                color: on ? 'var(--text-amber)' : 'var(--text-muted)', fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', fontWeight: 600,
              }}>
              {o.label}
              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{counts[o.view]}</span>
            </button>
          </Tooltip>
        )
      })}
    </div>
  )
}

// ── Practice queue in the top bar (Settings › Practice queue), after the key ──
// A button showing how many songs are queued; a click drops down the queue:
// previous / next song, the list (click a song to open it, drag to reorder, × to
// take it out) and Clear queue. Songs come in from the Library with right-click ›
// Add to queue, or by dragging them onto the button or into the open list. The
// Library's folders are never replaced by it.
// While the open song is the queue's current one, hovering the button shows a
// small card instead of the plain tooltip: which song of how many, what happens
// when it ends, and a Queue settings link (a card, since a tooltip can't be clicked).

const ROW_HEIGHT = 32
const VISIBLE_ROWS = 8
const PANEL_W = 380

const label: CSSProperties = { fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.1em', fontFamily: 'var(--font-mono)', lineHeight: 1 }
// white names in every tab; the open song is the row with the tint, in bold (19. 12.)
const SONG: CSSProperties = { fontSize: 'var(--text-sm)', color: 'var(--text-bright)', fontFamily: 'var(--font-ui)' }
const SONG_CURRENT: CSSProperties = { ...SONG, fontWeight: 700 }

const iconBtn = (enabled: boolean): CSSProperties => ({
  display: 'flex', alignItems: 'center', justifyContent: 'center', width: 18, height: 18, padding: 0,
  border: 'none', background: 'none', borderRadius: 4, flexShrink: 0,
  color: enabled ? 'var(--text-bright)' : 'var(--text-muted)', opacity: enabled ? 1 : 0.4, cursor: enabled ? 'pointer' : 'default',
})

const norm = (p: string | undefined) => (p ?? '').replace(/\\/g, '/').toLowerCase()

// `practice`: practice mode's header look (icon + PLAYLIST), same list
/** `short`: practice mode in a narrow window, the icon and the number only */
export function QueueButton({ practice = false, short = false }: { practice?: boolean; short?: boolean } = {}) {
  // practice mode: the songs its tab shows; in the top bar the whole playlist,
  // so a song added to the other tab still counts
  const shownCount = useShownQueue(useQueueView()).length
  const allCount = useStore(s => s.queue.paths.length)
  const count = practice ? shownCount : allCount
  // the open song is the queue's current one (opened from the queue, or Alt + ↓ / ↑)
  const queued = useStore(s => {
    const cur = s.queue.paths[s.queue.index]
    return !!cur && norm(cur) === norm((s.midi as any)?._filePath as string | undefined)
  })
  const [open, setOpen] = useState<{ x: number; y: number } | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [card, setCard] = useState(false)
  const hideCard = useRef<ReturnType<typeof setTimeout> | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const showCard = () => { if (hideCard.current) clearTimeout(hideCard.current); setCard(true) }
  const leaveCard = () => { if (hideCard.current) clearTimeout(hideCard.current); hideCard.current = setTimeout(() => setCard(false), 180) }
  useEffect(() => () => { if (hideCard.current) clearTimeout(hideCard.current) }, [])
  useEffect(() => { if (open) setCard(false) }, [open])

  const place = () => {
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return null
    return { x: Math.max(8, Math.min(r.left, window.innerWidth - PANEL_W - 8)), y: r.bottom + 8 }
  }

  // Closes on a click outside (not a press: dragging a song in from the Library
  // keeps it open) or Esc
  useEffect(() => {
    if (!open) return
    const letGo = holdWindowDrag()   // a click in the header reaches the page while it's open
    const onClick = (e: MouseEvent) => {
      const n = e.target as Node
      if (!panelRef.current?.contains(n) && !btnRef.current?.contains(n)) setOpen(null)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    const onResize = () => setOpen(null)
    window.addEventListener('click', onClick, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onResize)
    return () => {
      letGo()
      window.removeEventListener('click', onClick, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  const takeLibraryDrop = () => {
    const paths = getLibraryDragPaths()
    if (paths?.length) useStore.getState().queueAdd(paths)
    setLibraryDragPaths(null)
  }

  const active = !!open || dragOver
  return (
    <>
      <Tooltip title={practice ? t`Playlist` : t`Practice queue`} description={practice ? t`Click to open your practice queue.` : t`Create your practice playlist.
Click to edit.`} placement="bottom" disabled={!!open || queued}>
        <button ref={btnRef} className="app-no-drag" aria-label={t`Practice queue: ${count} songs`} aria-expanded={!!open}
          onMouseEnter={() => { if (queued) showCard() }}
          onMouseLeave={leaveCard}
          onClick={() => { setCard(false); setOpen(o => o ? null : place()) }}
          onDragOver={e => { if (getLibraryDragPaths()) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDragOver(true) } }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => { e.preventDefault(); setDragOver(false); takeLibraryDrop() }}
          style={{
            display: 'flex', alignItems: 'center', gap: 6, height: 'var(--button-height)', padding: '0 var(--space-2)',
            background: dragOver ? 'var(--accent-amber-subtle)' : 'none',
            border: dragOver ? '1px dashed var(--text-amber)' : '1px solid transparent', borderRadius: 'var(--radius-md)',
            cursor: 'pointer', flexShrink: 0,
          }}>
          {practice ? (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <ListOrdered {...barIcon} />
              {!short && <span style={featValue}>{t`Playlist`}</span>}
              <span style={{ ...featValue, color: count ? 'var(--text-amber)' : 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{count}</span>
            </span>
          ) : <>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
            <span style={{ ...label, color: active ? 'var(--text-amber)' : 'var(--text-muted)' }}>{t`PRACTICE`}</span>
            <span style={{ ...label, color: active ? 'var(--text-amber)' : 'var(--text-muted)' }}>{t`QUEUE`}</span>
          </span>
          <span style={{ color: count ? 'var(--text-amber)' : 'var(--text-active)', fontFamily: 'var(--font-mono)', fontSize: 20, fontWeight: 700, minWidth: 14, textAlign: 'right', lineHeight: 1 }}>
            {count}
          </span>
          <ChevronDown size={11} style={{ color: active ? 'var(--text-amber)' : 'var(--text-muted)', flexShrink: 0,
            transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.12s' }} />
          </>}
        </button>
      </Tooltip>
      {card && queued && !open && btnRef.current && createPortal(
        <QueuedSongCard anchor={btnRef.current.getBoundingClientRect()} onEnter={showCard} onLeave={leaveCard} onDone={() => setCard(false)} practice={practice} />,
        document.body)}
      {open && createPortal(<QueuePanel panelRef={panelRef} x={open.x} y={open.y} onOpenSong={() => setOpen(null)} />, document.body)}
    </>
  )
}

// ── The card for a song opened from the queue ────────────────────────────────
function QueuedSongCard({ anchor, onEnter, onLeave, onDone, practice = false }: { anchor: DOMRect; onEnter: () => void; onLeave: () => void; onDone: () => void; practice?: boolean }) {
  const queue = useStore(s => s.queue)
  const action = useStore(s => s.queueEndAction)
  const tooltipsOn = useStore(s => s.tooltipsEnabled)
  const shown = useShownQueue(useQueueView())
  if (!tooltipsOn) return null
  const last = nextInView(queue, shown, 1) === null
  const at = shown.indexOf(queue.index)
  const ends: Record<typeof action, string> = {
    ask: t`a small card asks whether to play it again, go to the next song or stop the queue.`,
    next: last ? t`the queue is done: this is its last song.` : t`the next song starts after a 3-second countdown.`,
    repeat: t`it plays again, until you move on.`,
    stop: t`nothing happens: move on when you're ready.`,
  }
  const W = 260
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - W - 8))
  return (
    <div className="app-no-drag orfeo-modal-glow" onMouseEnter={onEnter} onMouseLeave={onLeave}
      style={{
        position: 'fixed', top: anchor.bottom + 6, left, width: W, zIndex: 99999,
        background: 'var(--bg-tooltip)', border: '1px solid var(--accent-amber-strong)', borderRadius: 6, padding: '6px 10px',
        display: 'flex', flexDirection: 'column', gap: 5,
        '--_modal-shadow': 'var(--elevation-strip)',
      } as CSSProperties}>
      <div style={{ fontSize: 9, fontFamily: 'var(--font-ui)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-amber)', whiteSpace: 'nowrap' }}>
        {t`Practice queue`}
        <span style={{ textTransform: 'none', letterSpacing: '0.02em' }}>{at === -1 ? t`: ${shown.length} songs` : t`: song ${at + 1} of ${shown.length}`}</span>
      </div>
      <div style={{ fontSize: 10, fontFamily: 'var(--font-ui)', lineHeight: 1.4, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span>{t`Press Play when you're ready. When this song ends, ${ends[action]}`}</span>
        {!practice && <span>{t`Alt + ↓ and Alt + ↑ open the next and previous song, going round at either end.`}</span>}
      </div>
      <button onClick={() => { onDone(); useStore.getState().openSettingsWindow('midi-files-library') }}
        style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 4, padding: 0, border: 'none', background: 'none', cursor: 'pointer',
          fontSize: 10, fontFamily: 'var(--font-ui)', color: 'var(--text-amber)', textDecoration: 'underline', textUnderlineOffset: 2 }}>
        <Settings2 size={10} />
        {t`Queue settings`}
      </button>
    </div>
  )
}

function QueuePanel({ panelRef, x, y, onOpenSong }: { panelRef: React.RefObject<HTMLDivElement | null>; x: number; y: number; onOpenSong: () => void }) {
  const queue = useStore(s => s.queue)
  const openPath = useStore(s => (s.midi as any)?._filePath as string | undefined)
  const songFirst = useStore(s => s.librarySongFirst)
  const practising = usePractice(s => s.active)
  const { off, dragProps } = useDragAnywhere('playlist')
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  const [libraryOver, setLibraryOver] = useState(false)
  // which of the playlist's songs show (utils/queueView.ts), and a word when
  // songs dropped in went to another view
  const view = useQueueView()
  const shown = useShownQueue(view)
  const [note, setNote] = useState<string | null>(null)
  const hasPrev = stepInView(queue, shown, -1) !== null
  const hasNext = stepInView(queue, shown, 1) !== null
  // opening the playlist looks at the Library again: a song approved or
  // changed since shows where it belongs at once
  useEffect(() => { if (PRACTICE_PREP_VISIBLE) void prescanLibrary() }, [])
  const clearShown = () => {
    const s = useStore.getState()
    if (view === 'all') s.queueClear()
    else s.queueRemoveMany(shown.map(i => s.queue.paths[i]))
  }
  const clearTitle = view === 'lessons' ? t`Clear lessons` : view === 'all' ? t`Clear queue` : t`Clear these songs`
  const clearTip = view === 'all' ? t`Takes every song out of the playlist. The files stay where they are.` : t`Takes the songs in this tab out of the playlist. The other tab keeps its songs, and the files stay where they are.`
  const tellIfElsewhere = (paths: string[]) => {
    if (view === 'all' || !paths.length) return
    const away = paths.filter(p => !inView(view, queueSongKind(p)))
    if (!away.length) { setNote(null); return }
    const where = usePractice.getState().active ? (view === 'lessons' ? t`To prepare` : t`Lessons`) : (view === 'lessons' ? t`Songs` : t`Lessons`)
    setNote(away.length === 1 ? t`1 song added; it shows under ${where}.` : t`${away.length} songs added; they show under ${where}.`)
  }

  const accepts = () => dragFrom !== null || !!getLibraryDragPaths()
  const finishDrag = () => { setDragFrom(null); setDropAt(null); setLibraryOver(false) }
  const dropOn = (index: number) => {
    const fromLibrary = getLibraryDragPaths()
    if (dragFrom !== null) useStore.getState().queueMove(dragFrom, dragFrom < index ? index - 1 : index)
    else if (fromLibrary?.length) {
      // dropped in the middle: the new songs go where they were dropped
      const before = useStore.getState().queue.paths.length
      useStore.getState().queueAdd(fromLibrary)
      const added = useStore.getState().queue.paths.length - before
      for (let k = 0; k < added; k++) useStore.getState().queueMove(before + k, index + k)
      tellIfElsewhere(useStore.getState().queue.paths.slice(index, index + added))
      setLibraryDragPaths(null)
    }
    finishDrag()
  }

  return (
    <div ref={panelRef} className="app-no-drag orfeo-modal-glow" role="dialog" aria-label={t`Practice queue`}
      onDragOver={e => { if (accepts()) { e.preventDefault(); if (dragFrom === null) setLibraryOver(true) } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) { setLibraryOver(false); setDropAt(null) } }}
      onDrop={e => { e.preventDefault(); dropOn(queue.paths.length) }}
      style={{
        position: 'fixed', left: x + off.x, top: y + off.y, width: PANEL_W, zIndex: 1000,
        background: 'var(--bg-modal)', border: `1px solid ${libraryOver ? 'var(--text-amber)' : 'var(--accent-amber-strong)'}`,
        borderRadius: 'var(--radius-md)', overflow: 'hidden',
        '--_modal-shadow': 'var(--elevation-popover)',
      } as React.CSSProperties}>
      {/* Header: name, count, previous / next song */}
      <div {...dragProps} style={{ cursor: 'grab', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', minHeight: 30, boxSizing: 'border-box',
        background: 'var(--bg-row)', borderBottom: '1px solid var(--bg-tile)' }}>
        <DragGrip />
        <span style={{ flex: 1, fontFamily: 'var(--font-ui)', ...nameStyle, ...popTitle }}>{t`Your practice queue playlist`}</span>
        <Tooltip title={t`Previous song (Alt+↑)`} oneLine>
          <button aria-label={t`Previous song`} disabled={!hasPrev} style={iconBtn(hasPrev)} onClick={() => queueStep(-1)}><ChevronUp size={13} /></button>
        </Tooltip>
        <Tooltip title={t`Next song (Alt+↓)`} oneLine>
          <button aria-label={t`Next song`} disabled={!hasNext} style={iconBtn(hasNext)} onClick={() => queueStep(1)}><ChevronDown size={13} /></button>
        </Tooltip>
        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-bright)', fontFamily: 'var(--font-mono)', flexShrink: 0, minWidth: 14, textAlign: 'right' }}>{shown.length}</span>
      </div>
      {PRACTICE_PREP_VISIBLE && <ViewChips view={view} />}

      <div className="amber-scroll" style={{ maxHeight: ROW_HEIGHT * VISIBLE_ROWS, overflowY: 'auto' }}>
        {shown.length === 0 ? (
          <div style={{ minHeight: ROW_HEIGHT * 2, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '8px 16px', boxSizing: 'border-box', textAlign: 'center',
            fontSize: 10, lineHeight: 1.45, color: libraryOver ? 'var(--text-amber)' : 'var(--text-muted)', fontFamily: 'var(--font-ui)' }}>
            {libraryOver ? t`Drop here to add to the queue`
              : view === 'lessons' && !usePractice.getState().active ? t`No lessons in the playlist yet. Add the ones ready to practise below, or make a song a lesson in the Lesson arranger.`
              : view === 'lessons' ? t`No lessons in the playlist yet. Add the songs ready to practise below, or pick a song in To prepare and approve its hands.`
              : view === 'prepare' ? t`Nothing to prepare: every song here is a lesson. Add songs from the Library with right-click › Add to queue, or drag them here.`
              : t`Right-click songs in the Library › Add to queue, or drag them here`}
          </div>
        ) : shown.map((i, at) => {
          const path = queue.paths[i]
          const current = i === queue.index
          const lesson = view === 'lessons' || (view === 'all' && queueSongKind(path) === 'lesson')
          const isOpen = current && norm(path) === norm(openPath)
          return (
            <div key={path}
              draggable
              onDragStart={e => { setDragFrom(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', path) }}
              onDragEnd={finishDrag}
              onDragOver={e => { if (accepts()) { e.preventDefault(); e.stopPropagation(); setDropAt(i) } }}
              onDrop={e => { e.preventDefault(); e.stopPropagation(); dropOn(i) }}
              onClick={() => { onOpenSong(); void openQueueAt(i, false) }}
              style={{ height: ROW_HEIGHT, boxSizing: 'border-box', display: 'grid', gridTemplateColumns: `18px ${lesson ? '14px ' : ''}minmax(0, 1fr) auto`,
                alignItems: 'center', gap: 6, padding: '0 6px 0 10px', cursor: 'pointer',
                background: isOpen ? 'var(--accent-amber-subtle)' : 'transparent',
                borderBottom: '1px solid var(--border-row)',
                borderTop: dropAt === i ? '2px solid var(--text-amber)' : '2px solid transparent',
                opacity: dragFrom === i ? 0.5 : 1 }}
              onMouseEnter={e => { if (!isOpen) e.currentTarget.style.background = 'var(--bg-tile)' }}
              onMouseLeave={e => { if (!isOpen) e.currentTarget.style.background = 'transparent' }}>
              <span style={{ fontSize: 9, fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', textAlign: 'right' }}>{at + 1}</span>
              {/* the lesson hat stays put in front while a long name scrolls */}
              {lesson && (
                <Tooltip title={t`Lesson`} description={t`Ready to practise.`} oneLine>
                  <span style={{ display: 'flex' }}><GraduationCap size={14} aria-label={t`Lesson`} style={{ color: 'var(--text-amber)' }} /></span>
                </Tooltip>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <LibrarySongName path={path} name={libraryDisplayName(path.split(/[\\/]/).pop() ?? path, songFirst)} spanStyle={isOpen ? SONG_CURRENT : SONG} />
              </div>
              <Tooltip title={t`Remove from queue`} oneLine>
                <button aria-label={t`Remove from queue`} onClick={e => { e.stopPropagation(); useStore.getState().queueRemove(path) }}
                  style={{ display: 'flex', padding: 2, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
                  onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)' }}
                  onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)' }}>
                  <X size={10} />
                </button>
              </Tooltip>
            </div>
          )
        })}
      </div>
      {note && (
        <div role="status" style={{ padding: '6px 10px', borderTop: '1px solid var(--bg-tile)', fontSize: 10, lineHeight: 1.4, color: 'var(--text-dim)', fontFamily: 'var(--font-ui)' }}>{note}</div>
      )}
      {/* Clear: only what this tab shows. In Lessons it's at the end of the Add row */}
      {view === 'lessons'
        ? <ScanReadyRow clearTitle={clearTitle} clearTip={clearTip} onClear={shown.length > 0 ? clearShown : null} />
        : shown.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '8px 10px', borderTop: '1px solid var(--bg-tile)' }}>
            <Tooltip title={clearTitle} description={clearTip}><FootButton label={t`Clear`} onClick={clearShown} /></Tooltip>
          </div>
        )}
    </div>
  )
}
