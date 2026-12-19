import { useEffect, useState, useReducer, useRef, useCallback, useMemo } from 'react'
import { PenLine, SquareDashed, CircleDashed, Hand, WholeWord, Numbers, Music4, Save, Magnet, Play, Pause, Check, Split, Undo2 } from 'lucide-react'
import { usePracticeAway, awayFromPractice, backToPractice } from '../../practice/editRoundTrip'
import { useStore } from '../../store'
import { NES, buildNoteEditSummary, noteEditsChangeMusic, type NETool } from '../../utils/noteEditorState'
import { confirmDialog } from '../../utils/confirmController'
import { getPianoRollAreaRect, getPianoRollCenterX } from '../../utils/modalAnchors'
import { modalCloseButtonStyle, modalCloseButtonHoverColor, modalCloseButtonIdleColor } from '../../utils/modalCloseButtonStyle'
import { HAND_ASSIGN_GROUPS } from '../../utils/keyboardGroups'
import OrfeoMark from '../OrfeoMark'
import { DragGrip } from '../DragGrip'
import { t } from '../../utils/i18n'
import { keepUnsavedAround } from '../../utils/sessionSave'
import { getLowConfidencePassages, estimateHandAccuracy } from '../../utils/handPreview'
import { goToPassage, togglePassagePlay, markPassageCorrect, fixPassageByHand } from '../../utils/handCheck'
import { pianoSet, guessAcrossPiano } from '../../practice/pianoSet'
import { currentSongPractice } from '../../practice/practiceMode'
import { handsFromOwnTracks } from '../../utils/practiceReadiness'
import { useLessonEdit, lessonTempoKey, lessonChanged, cancelLessonEdit } from '../../practice/lessonEdit'
import { openLessonArranger } from '../../practice/arrangerHands'
import LessonEditSection from './LessonEditSection'
import { saveEditedCopy, pianoIndexes, takeApproval, approveOnNextSave, continueToCheck } from '../../practice/handsSave'

// ── Toolbar SVG icons ─────────────────────────────────────────────────────────
const IconVelocity = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 12h-4l-3 9L9 3l-3 9H2"/>
  </svg>
)

const QUANT_LABELS: Record<number, string> = { 4: '1/4', 8: '1/8', 16: '1/16', 32: '1/32' }


// ── NoteEditorToolbar ─────────────────────────────────────────────────────────
// Floating draggable toolbar — appears when noteEditorActive is true.
// Reads/writes NES.* directly; subscribes to NES.onHistoryChange for re-renders.
export default function NoteEditorToolbar() {
  const noteEditorActive        = useStore(s => s.noteEditorActive)
  const setNoteEditorActive     = useStore(s => s.setNoteEditorActive)
  const noteEditorEnabled       = useStore(s => s.noteEditorEnabled)
  const noteEditorToolbarX      = useStore(s => s.noteEditorToolbarX)
  const noteEditorToolbarY      = useStore(s => s.noteEditorToolbarY)
  const setNoteEditorToolbarPos = useStore(s => s.setNoteEditorToolbarPos)
  const unsoloTrackForEdit      = useStore(s => s.unsoloTrackForEdit)
  const soloTrackForEdit        = useStore(s => s.soloTrackForEdit)
  const noteEditorSoloTrackIndex = useStore(s => s.noteEditorSoloTrackIndex)
  // ── Display-relevant signature, not the live `tracks` array — same root
  // cause as TrackPanel.tsx/etc: the only read below (line ~402) is group/
  // isDrum, but every fader/pan/chorus/reverb drag replaced the whole array.
  const trackSignature = useStore(s => s.tracks.map(t => `${t.index}:${t.group ?? ''}:${t.isDrum}`).join('|'))
  const tracks                  = useMemo(() => useStore.getState().tracks, [trackSignature])
  const velocityPanelOpen       = useStore(s => s.velocityPanelOpen)
  const setVelocityPanelOpen    = useStore(s => s.setVelocityPanelOpen)

  // ── Force re-render on history changes (push/undo/redo) ───────────────────
  const [, forceUpdate] = useReducer((x: number) => x + 1, 0)

  // ── Local display state ───────────────────────────────────────────────────
  const [hintText,        setHintText]      = useState(NES.hoverHint)
  const [snapEnabled,     setSnapDisplay]   = useState(NES.snapRef.current)
  const [quantize,        setQuantizeDisplay] = useState(NES.quantizeDivisorRef.current)
  const [showNoteNames,   setNoteNamesDisplay] = useState(NES.showNoteNamesRef.current)
  const [activeTool,      setActiveToolDisplay] = useState<NETool>(NES.activeTool)
  const [reassignHands,   setReassignHandsDisplay] = useState(NES.reassignHandsMode)
  const [quantizeOpen,    setQuantizeOpen]  = useState(false)
  const [quantizePos,     setQuantizePos]   = useState({ top: 0, left: 0 })
  const [showCloseConfirm, setShowCloseConfirm] = useState(false)
  // came here from practice mode: the buttons lead back there (practice/editRoundTrip.ts)
  const away = usePracticeAway(s => s.away !== null)
  // ── The Note & Lesson editor (16. 12.): lesson mode is whether the open song
  // is a lesson, not how the editor was opened. A lesson saves with Save the
  // lesson below (tempo and key with it), so Save & Reload steps aside. ────
  const midiNow = useStore(s => s.midi)
  const handRev = useStore(s => s.handCheckRev)
  const isLesson = useMemo(() => { const st = currentSongPractice(); return st?.state === 'ready' || st?.state === 'one-hand' }, [midiNow, handRev, trackSignature])
  const lessonOn = useLessonEdit(s => s.on)
  // Fix notes from the Lesson arranger's hands strip: only the note editor,
  // one way back, to the strip on the same place (17. 12., the user: no hands
  // panel, no lesson part, never "Back to practice" in the middle of arranging)
  const fixing = useStore(s => s.lessonArranger.back)
  useEffect(() => {
    if (!noteEditorActive || !isLesson || useLessonEdit.getState().on) return
    const s = useStore.getState()
    useLessonEdit.setState({ on: true, from: awayFromPractice() ? 'practice' : 'library', bpm: s.bpm, transpose: s.detectedKey?.transpose ?? 0 })
  }, [noteEditorActive, isLesson])
  // ── Icon hover hint — replaces native `title` tooltips for every icon in
  // this panel. Hovering an icon shows its description in the row-3
  // tooltip section instead of a browser tooltip popup; moving off it
  // reverts to the normal tool-based context-aware text. Scoped entirely
  // to hovering inside the panel — the piano roll's own hover hints
  // (NES.hoverHint) are untouched. ───────────────────────────────────────
  const [iconHint, setIconHint] = useState<string | null>(null)
  // the passage-check choices (Play, The hands are right, Fix by hand) show theirs all in amber
  const [iconHintAmber, setIconHintAmber] = useState(false)
  const quantizeBtnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const handler = () => setActiveToolDisplay(NES.activeTool)
    NES.onToolChange = handler
    return () => { if (NES.onToolChange === handler) NES.onToolChange = null }
  }, [])
  useEffect(() => {
    const handler = () => setReassignHandsDisplay(NES.reassignHandsMode)
    NES.onReassignHandsModeChange = handler
    return () => { if (NES.onReassignHandsModeChange === handler) NES.onReassignHandsModeChange = null }
  }, [])

  useEffect(() => {
    // Cleanup compared NES.onHistoryChange to `forceUpdate` (the dispatch),
    // but the assignment stores a NEW wrapper closure `() => forceUpdate()`
    // — never equal, so cleanup could never actually null the stale
    // handler. A resize/move interaction that pushed to history could then
    // silently update a detached instance's handler (left behind by an
    // earlier hot-reload) instead of the currently-rendered toolbar's, so
    // its Undo icon never re-rendered enabled — Ctrl+Z and the context
    // menu's Undo both read NES.history fresh each time, so they worked
    // regardless. Store the actual handler reference so cleanup can match it.
    const handler = () => forceUpdate()
    NES.onHistoryChange = handler
    return () => { if (NES.onHistoryChange === handler) NES.onHistoryChange = null }
  }, [])

  // ── Subscribe to hover hint changes from PianoRoll — context-aware: the
  // hint changes with tool/hover/selection state as the mouse moves. ───────
  useEffect(() => {
    const handler = () => setHintText(NES.hoverHint)
    NES.onHintChange = handler
    return () => { if (NES.onHintChange === handler) NES.onHintChange = null }
  }, [])

  // ── Force-exit edit mode when noteEditorEnabled is toggled off ────────────
  useEffect(() => {
    if (!noteEditorEnabled && noteEditorActive) {
      setNoteEditorActive(false)
      NES.reset()
    }
  }, [noteEditorEnabled, noteEditorActive, setNoteEditorActive])

  // ── Save handler — shown as a button in the toolbar, also registered on NES ──
  // Returns true on successful save, false if cancelled or failed. The save
  // reloads the song; keepUnsavedAround puts the player's other unsaved
  // changes (Mixer, tempo & key, shown / lights / mute) back on top of it.
  // editing a lesson saves its tempo and key too, so those aren't put back on top
  const handleSave = useCallback((): Promise<boolean> => keepUnsavedAround(saveNoteEdits, new Set(useLessonEdit.getState().on ? ['notes', 'tempoKey'] : ['notes'])), [])
  const saveNoteEdits = async (): Promise<boolean> => {
    // taken first, so an approval never waits for some later save
    // Edit the lesson: saved as a lesson, with the song's tempo and key (practice/lessonEdit.ts)
    const lesson = useLessonEdit.getState().on
    const tempoKey = lesson ? lessonTempoKey() : null
    const approve = takeApproval() || lesson
    const sourcePath = (useStore.getState().midi as any)?._filePath as string | undefined
    if (!sourcePath || !NES.editMidi) return false
    // The piano saved as two tracks, Left Hand and Right Hand (practice/
    // handsSave.ts), the hands and fingering kept in the file
    const storeNow = useStore.getState()
    // Approve always saves the piano as its two hand tracks, named for the
    // hands, so the approval lasts (a two-staff file has no other mark of it)
    const checking = approve ? currentSongPractice() : null
    const piano = NES.reassignHandsMode && storeNow.noteEditorSoloTracks && storeNow.noteEditorSoloTracks.length > 0
      ? pianoIndexes(storeNow.noteEditorSoloTracks[0])
      : checking?.state === 'check' ? [checking.left, checking.right] : []
    const ok = await saveEditedCopy({
      editMidi: NES.editMidi, piano, approve,
      changesMusic: noteEditsChangeMusic(NES.history.appliedDescriptions()) || !!tempoKey,
      tempoKey,
      summary: [
        lesson ? 'Edited the lesson' : approve && !NES.history.appliedDescriptions().length ? 'Approved the hands' : buildNoteEditSummary(NES.history.appliedDescriptions()),
        lesson && NES.history.appliedDescriptions().length ? buildNoteEditSummary(NES.history.appliedDescriptions()) : '',
        tempoKey?.summary ?? '',
      ].filter(Boolean).join(', '),
    })
    if (!ok) return false

    NES.dirty = false
    // Once saved, edits are no longer "unsaved" — clear the new/edited
    // note markers so the roll drops the outline-only fill and pulsing
    // border and everything renders with normal properties again.
    NES.newNotes.clear()
    NES.editedNotes.clear()
    NES.needsFlatRebuild = true
    NES.onHistoryChange?.()
    {
      // setMidi() just rebuilt `tracks` fresh from the reloaded file (all
      // visible by default) — it has no memory of the Hand toggle's visual
      // isolation, which lived only in the old (now-replaced) tracks array.
      // Re-solo the piano track post-reload if Hand mode is still on, or
      // the roll silently un-isolates back to all-11-tracks-visible right
      // after every save. noteEditorSoloTrackIndex is cleared first since
      // it may still equal the new piano track's index from before reload
      // — soloTrackForEdit would read that as "already soloed" and toggle
      // it OFF instead of re-applying it.
      // Deferred one tick — setMidi's `tracks` replacement can still be
      // getting picked up by other subscribers/effects reacting to the
      // same state change (e.g. TrackPanel, PianoRoll's store-ref sync);
      // running this synchronously right after setMidi risked a later
      // effect's own re-render clobbering the isolation right back.
      setTimeout(() => {
        if (!NES.reassignHandsMode) return
        const freshTracks = useStore.getState().tracks
        const kbTrack = freshTracks.find(t => HAND_ASSIGN_GROUPS.has(t.group) && !t.isDrum)
        if (kbTrack) {
          useStore.setState({ noteEditorSoloTrackIndex: null, noteEditorSoloTracks: null, preSoloTrackVisibility: null })
          useStore.getState().soloTrackForEdit(kbTrack.index, { keepPlayhead: true, also: pianoSet(freshTracks, kbTrack.index) })
        }
      }, 0)
    }
    return true
  }

  // ── Register save handler on NES so SettingsPanel and app-close can call it ──
  useEffect(() => {
    NES.onSaveRequest = handleSave
    return () => { if (NES.onSaveRequest === handleSave) NES.onSaveRequest = null }
  }, [handleSave])

  // ── Close handler — defined before early return (it's a useCallback/hook) ─
  const doClose = useCallback(async () => {
    if (NES.dirty || lessonChanged()) {
      setShowCloseConfirm(true)
      return
    }
    // came from practice mode: straight back there, at the bar you left
    // (not from the arranger's Fix notes: back to its strip, arrangerHands.ts)
    if (awayFromPractice() && !useStore.getState().lessonArranger.back) { void backToPractice(); return }
    unsoloTrackForEdit()
    setNoteEditorActive(false)
    NES.reset()
  }, [setNoteEditorActive, unsoloTrackForEdit])

  // Fix notes: saved (hands alone into this version; changed notes, a new
  // one), then back to the arranger's strip (arrangerHands.ts reopens it)
  const backToHands = useCallback(async () => {
    if (NES.dirty && !(await handleSave())) return
    unsoloTrackForEdit()
    setNoteEditorActive(false)
    NES.reset()
  }, [handleSave, setNoteEditorActive, unsoloTrackForEdit])

  const doConfirmSaveAndClose = useCallback(async () => {
    setShowCloseConfirm(false)
    const saved = await handleSave()
    if (!saved) return   // user cancelled save dialog — stay in editor
    if (awayFromPractice() && !useStore.getState().lessonArranger.back) { void backToPractice(); return }
    unsoloTrackForEdit()
    setNoteEditorActive(false)
    NES.reset()
  }, [handleSave, setNoteEditorActive, unsoloTrackForEdit])

  const doConfirmDiscardAndClose = useCallback(() => {
    setShowCloseConfirm(false)
    // a lesson: the tempo and the key go back too (Cancel)
    if (useLessonEdit.getState().on) { cancelLessonEdit(); return }
    if (awayFromPractice() && !useStore.getState().lessonArranger.back) { void backToPractice(); return }
    unsoloTrackForEdit()
    setNoteEditorActive(false)
    NES.reset()
  }, [setNoteEditorActive, unsoloTrackForEdit])

  // ── Drag state ────────────────────────────────────────────────────────────
  const [pos, setPos]   = useState({ x: noteEditorToolbarX, y: noteEditorToolbarY })
  const posRef          = useRef({ x: noteEditorToolbarX, y: noteEditorToolbarY })
  const panelRef        = useRef<HTMLDivElement>(null)
  const dragState       = useRef<{ startX: number; startY: number; startPosX: number; startPosY: number } | null>(null)

  // ── Default position: horizontally centered on the piano roll. Always
  // recomputed on open, same as every other modal in the app. ──────────────
  useEffect(() => {
    const roll = getPianoRollAreaRect()
    if (!roll) return
    const w = panelRef.current?.offsetWidth ?? 400
    const next = { x: Math.max(0, Math.round(getPianoRollCenterX() - w / 2) + 320), y: Math.max(44, Math.round(roll.top + 12)) }
    posRef.current = next
    setPos(next)
  }, [])

  // ── Clamp into the current viewport — a position saved while the window
  // was larger (e.g. OS fullscreen) can otherwise render half off-screen
  // once the window shrinks back down. Runs on mount and on resize/
  // fullscreen transitions, for both the default and a user-dragged
  // position alike. ─────────────────────────────────────────────────────────
  useEffect(() => {
    const clamp = () => {
      const panelW = panelRef.current?.offsetWidth ?? 400
      const panelH = panelRef.current?.offsetHeight ?? 44
      setPos(p => {
        const next = {
          x: Math.max(0, Math.min(window.innerWidth - panelW, p.x)),
          // 44, not 0 — keeps the top edge (and its close button) clear of
          // the 40px titleBarOverlay (electron/main.ts) where Windows draws
          // its own window controls on top of everything in the DOM.
          y: Math.max(44, Math.min(window.innerHeight - panelH, p.y)),
        }
        if (next.x === p.x && next.y === p.y) return p
        posRef.current = next
        return next
      })
    }
    clamp()
    const raf = requestAnimationFrame(clamp) // re-clamp once the panel's real size is measured
    window.addEventListener('resize', clamp)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', clamp) }
  }, [])

  const onMouseMove = useCallback((e: MouseEvent) => {
    const ds = dragState.current
    if (!ds) return
    const panelW = panelRef.current?.offsetWidth ?? 400
    const panelH = panelRef.current?.offsetHeight ?? 44
    const next = {
      x: Math.max(0, Math.min(window.innerWidth - panelW, ds.startPosX + (e.clientX - ds.startX))),
      y: Math.max(44, Math.min(window.innerHeight - panelH, ds.startPosY + (e.clientY - ds.startY))),
    }
    posRef.current = next
    setPos(next)
  }, [])
  const onMouseUp = useCallback(() => {
    if (dragState.current) {
      dragState.current = null
      setNoteEditorToolbarPos(posRef.current.x, posRef.current.y)
    }
  }, [setNoteEditorToolbarPos])

  useEffect(() => {
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup',   onMouseUp)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup',   onMouseUp)
    }
  }, [onMouseMove, onMouseUp])

  // ── Close quantize dropdown on outside click ──────────────────────────────
  useEffect(() => {
    if (!quantizeOpen) return
    const handle = (e: MouseEvent) => {
      if (quantizeBtnRef.current && !quantizeBtnRef.current.contains(e.target as Node)) {
        setQuantizeOpen(false)
      }
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [quantizeOpen])

  // ── Setters — update NES ref AND local display state ──────────────────────
  const setSnap = (v: boolean) => {
    NES.snapRef.current = v
    setSnapDisplay(v)
  }
  const setQuantize = (d: typeof NES.quantizeDivisorRef.current) => {
    NES.quantizeDivisorRef.current = d
    setQuantizeDisplay(d)
    setQuantizeOpen(false)
  }
  const toggleNoteNames = () => {
    const next = !NES.showNoteNamesRef.current
    NES.showNoteNamesRef.current = next
    setNoteNamesDisplay(next)
  }
  // read straight from NES on each render (setting a finger turns it on from the roll)
  const toggleFingers = () => {
    NES.showFingersRef.current = !NES.showFingersRef.current
    forceUpdate()
  }
  const doUndo = () => {
    if (NES.history.undo()) { NES.syncEditedNotes(); NES.needsFlatRebuild = true; NES.onHistoryChange?.() }
  }
  const doRedo = () => {
    if (NES.history.redo()) { NES.syncEditedNotes(); NES.needsFlatRebuild = true; NES.onHistoryChange?.() }
  }
  const doReset = async () => {
    if (NES.dirty) {
      const choice = await confirmDialog({
        title: t`Reset Note Editor`,
        message: t`Discard all changes in this editing session?`,
        buttons: [t`Discard`, t`Cancel`],
        destructiveIndex: 0,
      })
      if (choice !== 0) return
    }
    NES.onResetRequest?.()
  }
  const openQuantize = () => {
    if (quantizeBtnRef.current) {
      const r = quantizeBtnRef.current.getBoundingClientRect()
      setQuantizePos({ top: r.bottom + 4, left: r.left })
    }
    setQuantizeOpen(v => !v)
  }
  // Clicking the already-active tool turns it back off (returns to Select,
  // the default) instead of doing nothing — click = active, click again =
  // inactive, same toggle behavior every other mode button here already has.
  const setTool = (t: NETool) => {
    const next = NES.activeTool === t ? 'select' : t
    NES.activeTool = next
    setActiveToolDisplay(next)
  }
  // ── Reassign-hands toggle — separate from the Settings LH/RH algorithm
  // toggle; this only controls whether the editor shows hand colors and
  // Assign LH/RH right now. Turning it on visually isolates the piano/keys
  // track on the roll and keyboard (soloTrackForEdit hides every other
  // track's `visible` — audio is untouched, purely visual), forcing it even
  // if some other track happens to be soloed — correction always happens on
  // exactly one track anyway, so there's never a reason to be looking at 11
  // others while doing it. Turning it back off restores whatever was
  // visible before — the isolation is scoped to Hand mode, not a permanent
  // visibility change. ──────────────────────────────────────────────────
  // ── Hand mode is on whenever the editor opens: players come here to fix the
  // piano's hands. It goes to the piano (or organ) track, unless the editor
  // was opened on another kind of track, which stays as it is. ─────────────
  useEffect(() => {
    if (NES.reassignHandsMode) return
    const eligible = (tr: { group: string; isDrum?: boolean }) => HAND_ASSIGN_GROUPS.has(tr.group) && !tr.isDrum
    const solo = noteEditorSoloTrackIndex !== null ? tracks.find(tr => tr.index === noteEditorSoloTrackIndex) : undefined
    if (solo && !eligible(solo)) return
    const kbTrack = solo ?? tracks.find(eligible)
    if (!kbTrack) return
    NES.reassignHandsMode = true
    setReassignHandsDisplay(true)
    // the piano as one instrument: its one or two tracks together (practice/pianoSet.ts)
    const set = pianoSet(tracks, kbTrack.index)
    if (noteEditorSoloTrackIndex !== kbTrack.index || set.length > 1) soloTrackForEdit(kbTrack.index, { keepPlayhead: true, also: set })
    guessAcrossPiano(set)
  // once, as the editor opens
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleReassignHands = () => {
    const next = !NES.reassignHandsMode
    NES.reassignHandsMode = next
    setReassignHandsDisplay(next)
    if (next) {
      const kbTrack = tracks.find(t => HAND_ASSIGN_GROUPS.has(t.group) && !t.isDrum)
      // keepPlayhead — engaging hand-reassign mode must not move the playhead;
      // the user is paused at a specific bar to correct a note they just heard.
      if (kbTrack) {
        const set = pianoSet(tracks, kbTrack.index)
        if (noteEditorSoloTrackIndex !== kbTrack.index || set.length > 1) soloTrackForEdit(kbTrack.index, { keepPlayhead: true, also: set })
        guessAcrossPiano(set)
      }
    } else {
      unsoloTrackForEdit()
    }
  }

  const canUndo = NES.history.canUndo
  const canRedo = NES.history.canRedo

  // ── Static per-tool blurb (line 1) + live hover-driven hint (line 2) —
  // context-aware: line 2 changes with tool/hover/selection state as
  // PianoRoll's updateHoverState reports it, falling back to a per-tool
  // idle blurb when the cursor is outside the roll (NES.defaultHint). ──────
  const toolTooltip: Record<NETool, [string, string]> = {
    select: [t`Select — click/shift-click notes, drag to move/resize`, t`Drag empty space to pan · Shift+wheel to scrub finely`],
    pen:    [t`Pen — Alt+click empty space to add a note`, t`Click a note to mark it for delete`],
    marquee:[t`Marquee — drag a box over a cluster to select it`, t`Shift+drag adds to the current selection`],
    lasso:  [t`Lasso — drag through notes to select them`, t`Shift+drag adds to the current selection`],
  }
  const [tipLine1, tipLine2] = toolTooltip[activeTool]

  // ── Renders "Label — description" text with the label dimmed-amber —
  // shared by tipLine1 and every icon's hover hint so they read as one
  // consistent system. ──────────────────────────────────────────────────
  const renderTip = (text: string) => {
    const dashIdx = text.indexOf(' — ')
    if (dashIdx === -1) return text
    return (
      <>
        <span style={{ color: 'var(--accent-amber-tooltip-text)', fontWeight: 700 }}>{text.slice(0, dashIdx)}</span>
        {text.slice(dashIdx)}
      </>
    )
  }
  // ── Icon hover handlers — set/clear the row-3 hint instead of a native
  // `title` tooltip. ────────────────────────────────────────────────────
  const hintHandlers = (hint: string) => ({
    onMouseEnter: () => setIconHint(hint),
    onMouseLeave: () => setIconHint(null),
  })

  return (
    <div
      ref={panelRef}
      role="toolbar"
      aria-label={t`Note Editor toolbar`}
      className="orfeo-modal-glow"
      style={{
        position: 'fixed',
        left: pos.x, top: pos.y,
        zIndex: 9700,
        width: 680,
        background: 'var(--bg-modal-header)',
        border: '1px solid var(--state-hover-border)',
        borderRadius: 'var(--radius-md)',
        display: 'flex',
        flexDirection: 'column',
        userSelect: 'none',
        cursor: 'default',
      }}
    >
      {/* ── Row 1: header — logo+title, permanent solo hint (centered), close.
          Grid, not flex+absolute-centering. Side tracks are both a fixed
          168px (equal to each other by construction) so the middle hint
          track is always truly centered on the row regardless of the close
          button's width — 168px was measured against the title's actual
          rendered width (logo 16 + gap 6 + "MIDI NOTE EDITOR" text ~133,
          i.e. ~155px) plus headroom (16. 12.: "NOTE AND LESSON EDITOR",
          ~215px, plus the drag grip, so 256px), not against whatever happened to be in
          the right column, so removing/adding a right-side icon can never
          make the title clip or throw off centering (see CLAUDE.md's CSS
          Grid layout convention). ──────────────────────────────────────── */}
      <div
        onMouseDown={e => {
          e.preventDefault()
          dragState.current = { startX: e.clientX, startY: e.clientY, startPosX: pos.x, startPosY: pos.y }
        }}
        style={{ display: 'grid', gridTemplateColumns: '256px minmax(0,1fr) 256px', alignItems: 'center', minHeight: 32, padding: '4px 8px', gap: 6, cursor: 'grab' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <DragGrip />
          <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            <OrfeoMark height={16} />
          </div>
          <span style={{
            fontSize: 14, fontWeight: 700, letterSpacing: '0.08em',
            color: 'var(--text-amber)', textTransform: 'uppercase',
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>
            {fixing ? t`NOTE EDITOR` : t`NOTE AND LESSON EDITOR`}
          </span>
        </div>
        <div style={{
          fontSize: 11, color: 'var(--text-muted)', textAlign: 'center',
          whiteSpace: 'normal', lineHeight: 1.3,
          // only while no track is chosen; its room stays, so nothing moves
          visibility: noteEditorSoloTrackIndex === null ? 'visible' : 'hidden',
        }}>
          {t`Click a track in the Tracks panel to solo it for editing`}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
          <button
            onMouseDown={e => e.stopPropagation()}
            onClick={() => void doClose()}
            style={modalCloseButtonStyle}
            onMouseEnter={e => { e.currentTarget.style.color = modalCloseButtonHoverColor; setIconHint(t`Close — exit edit mode`) }}
            onMouseLeave={e => { e.currentTarget.style.color = modalCloseButtonIdleColor; setIconHint(null) }}
          >
            ✕
          </button>
        </div>
      </div>

      {/* only where there's a second section to tell it from (Fix notes has just the notes) */}
      {!fixing && <div style={{ padding: '6px 8px 0', fontSize: 10, lineHeight: 'normal', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: isLesson ? 'var(--text-amber)' : 'var(--text-dim)', borderTop: '1px solid var(--border2)' }}>{t`Note editor`}</div>}

      {/* ── Row 2: TOOLS + MODES — one row, two groups with breathing room
          between them, instead of stacked rows that fought the panel for
          height and made the tooltip row below feel cramped. ─────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', height: 40, padding: '4px 8px', gap: 10, borderTop: fixing ? '1px solid var(--state-hover-bg)' : 'none' }}>
        <span style={rowLabelStyle}>{t`TOOLS`}</span>
        <ToolBtn active={activeTool === 'marquee'} onClick={() => setTool('marquee')} onHint={setIconHint} hint={t`Marquee — drag a box over a cluster to select it`}>
          <SquareDashed size={13} />
        </ToolBtn>
        <ToolBtn active={activeTool === 'lasso'} onClick={() => setTool('lasso')} onHint={setIconHint} hint={t`Freehand select — drag through notes to select them`}>
          <CircleDashed size={13} />
        </ToolBtn>
        <ToolBtn active={activeTool === 'pen'} onClick={() => setTool('pen')} onHint={setIconHint} hint={t`Pen — Alt+click to add, click a note to mark for delete`}>
          <PenLine size={13} />
        </ToolBtn>
        <button onClick={doUndo} disabled={!canUndo} {...hintHandlers(t`Undo — revert the last edit (Ctrl+Z)`)} style={iconBtnStyle(!canUndo)}><span style={{ display: 'inline-block', transform: 'rotate(-45deg)' }}>↺</span></button>
        <button onClick={doRedo} disabled={!canRedo} {...hintHandlers(t`Redo — reapply the last undone edit (Ctrl+Y)`)} style={iconBtnStyle(!canRedo)}><span style={{ display: 'inline-block', transform: 'rotate(45deg)' }}>↻</span></button>

        <div style={{ flex: 1 }} />

        <span style={rowLabelStyle}>{t`MODES`}</span>
        <ToolBtn active={showNoteNames} onClick={toggleNoteNames} onHint={setIconHint} hint={t`Note names — show pitch labels on notes`}>
          <WholeWord size={16} />
        </ToolBtn>

        <ToolBtn active={NES.showFingersRef.current} onClick={toggleFingers} onHint={setIconHint} hint={t`Finger numbers — show the fingering on notes`}>
          <Numbers size={15} />
        </ToolBtn>

        <ToolBtn active={reassignHands} onClick={toggleReassignHands} onHint={setIconHint} hint={t`Reassign hands — show LH/RH colors and enable Assign LH/RH`}>
          <Hand size={13} />
        </ToolBtn>

        {/* ── Velocity lane toggle — no blink/nudge, ever: static white,
            amber only while the lane is actually open. ────────────────── */}
        <button
          onClick={() => setVelocityPanelOpen(!velocityPanelOpen)}
          {...hintHandlers(velocityPanelOpen ? t`Velocity lane — hide the velocity editor` : noteEditorSoloTrackIndex !== null ? t`Velocity lane — edit velocity for the soloed track` : t`Velocity lane — solo a track to edit its velocity`)}
          style={{
            ...btnBase,
            width: 28, padding: 0, justifyContent: 'center',
            // Amber only when the lane is actually open (truly "active") —
            // a soloed track alone used to turn this amber too, which read
            // as "on" even though nothing was toggled. The blink nudge
            // below still pulses (as a white icon now) to draw attention
            // when a track's soloed and the lane isn't open yet.
            color:       velocityPanelOpen ? 'var(--text-amber)' : 'var(--text-muted)',
            borderColor: velocityPanelOpen ? 'var(--accent-amber-active-border)' : 'var(--state-hover-bg)',
            background:  velocityPanelOpen ? 'var(--accent-amber-active-bg)'     : 'transparent',
          }}
        >
          <IconVelocity />
        </button>

        <ToolBtn active={snapEnabled} onClick={() => setSnap(!snapEnabled)} onHint={setIconHint} hint={snapEnabled ? t`Snap ON — moving, resizing or adding a note rounds its timing to the grid` : t`Snap OFF — moved/resized/added notes keep their exact dragged timing`}>
          <Magnet size={13} />
        </ToolBtn>

        <div style={{ position: 'relative' }}>
          <button
            ref={quantizeBtnRef}
            onClick={openQuantize}
            aria-haspopup="listbox"
            aria-expanded={quantizeOpen}
            {...hintHandlers(t`Quantize grid — the grid unit Snap rounds to (currently 1/${quantize}); has no effect while Snap is off`)}
            style={{ ...btnBase, minWidth: 44, gap: 6, fontFamily: 'var(--font-mono)', fontSize: 10 }}
          >
            <Music4 size={12} color="var(--text-amber)" />
            <span style={{ display: 'inline-block', width: 24, textAlign: 'left' }}>{QUANT_LABELS[quantize]}</span>
          </button>
          {quantizeOpen && (
            <div
              role="listbox"
              aria-label={t`Quantize grid resolution`}
              onMouseDown={e => e.stopPropagation()}
              style={{
                position: 'fixed',
                top: quantizePos.top, left: quantizePos.left,
                zIndex: 50001,
                background: 'var(--panel)', border: '1px solid var(--state-hover-border)',
                borderRadius: 4, overflow: 'hidden', minWidth: 64,
                boxShadow: '0 4px 16px rgba(0,0,0,0.55)',
              }}
            >
              {([4, 8, 16, 32] as const).map(d => (
                <div
                  key={d}
                  role="option"
                  aria-selected={d === quantize}
                  onClick={() => setQuantize(d)}
                  style={{
                    padding: '6px 14px', cursor: 'pointer', fontSize: 12,
                    fontFamily: 'var(--font-mono)',
                    color:      d === quantize ? 'var(--text-amber)' : 'var(--text-default)',
                    background: d === quantize ? 'var(--accent-amber-selected-bg)' : 'transparent',
                  }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'var(--state-hover-overlay-white)' }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = d === quantize ? 'var(--accent-amber-selected-bg)' : 'transparent' }}
                >
                  1/{d}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Hands: step through the passages worth a look (Hand mode only) ── */}
      {reassignHands && !fixing && <HandPassagesRow onHint={(h, amber) => { setIconHint(h); setIconHintAmber(!!h && !!amber) }} />}

      {/* ── Row 3: dynamic tooltip (left, ~2/3) + Reset/Save (right, ~1/3) ──
          Both columns are fixed-fraction (flex-basis on a fixed-width
          parent), never resizing the panel itself. The tooltip column is a
          fixed two lines tall (2 × line-height): one-line icon hints and the
          two-line tool blurb used to grow and shrink the whole editor as the
          mouse moved over it. Every hint fits two lines (measured; the
          longest, Quantize grid, takes exactly two). ─────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 8, padding: '6px 8px', borderTop: '1px solid var(--state-hover-bg)' }}>
        <div style={{
          flex: '2 1 0%', minWidth: 0, fontSize: 12, color: 'var(--text-muted)',
          fontStyle: 'italic', lineHeight: 1.4, whiteSpace: 'normal', wordBreak: 'break-word',
          height: '2.8em', overflow: 'hidden',
        }}>
          {iconHint ? (
            iconHintAmber ? <div style={{ color: 'var(--text-amber)' }}>{iconHint}</div> : <div>{renderTip(iconHint)}</div>
          ) : (
            <>
              <div>{renderTip(tipLine1)}</div>
              <div>{hintText || tipLine2}</div>
            </>
          )}
        </div>
        <div style={{ flex: '1 1 0%', display: 'flex', gap: 6, minWidth: 0 }}>
          {/* ── Colors/icon/behavior match the Playback Editor's Cancel/Save &
              Reload footer buttons exactly (MidiEditor.tsx) — just not their
              fixed width, this row's two columns stay equal-flex. ────────── */}
          <button
            onClick={() => void doReset()}
            style={{
              ...btnBase, flex: 1, justifyContent: 'center', fontSize: 12,
              color: 'var(--text-muted)', borderColor: 'var(--border2)', background: 'transparent',
              whiteSpace: 'nowrap', padding: '0 4px', transition: 'all 0.12s',
            }}
            onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)'; e.currentTarget.style.borderColor = 'var(--accent-amber-strong)'; setIconHint(t`Reset — discard all edits and restore original`) }}
            onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'var(--border2)'; setIconHint(null) }}
          >
            {t`Reset`}
          </button>
          {fixing ? (
            <button
              onClick={() => void backToHands()}
              {...hintHandlers(t`Back to the hands: your changes are saved into this version, and the strip comes back on the same place.`)}
              style={{
                ...btnBase, flex: 1, justifyContent: 'center', fontSize: 12, fontWeight: 600,
                color: 'var(--text-near-black)', border: 'none', background: 'var(--text-amber)',
                whiteSpace: 'nowrap', padding: '0 4px', gap: 5,
              }}
            >
              <Undo2 size={12} /> {t`Back to the hands`}
            </button>
          ) : lessonOn && !away ? null : away ? (
            <button
              onClick={() => void doClose()}
              {...hintHandlers(t`Back to practice mode, at the bar you left. With changes, it asks whether to save them first.`)}
              style={{
                ...btnBase, flex: 1, justifyContent: 'center', fontSize: 12, fontWeight: 600,
                color: 'var(--text-near-black)', border: 'none', background: 'var(--text-amber)',
                whiteSpace: 'nowrap', padding: '0 4px', gap: 5,
              }}
            >
              <Undo2 size={12} /> {t`Back to practice`}
            </button>
          ) : (
          <button
            onClick={() => void handleSave()}
            {...hintHandlers(t`Save & Reload — changed notes make a new version (_ORFEO_vN); hands alone save into the same copy`)}
            style={{
              ...btnBase, flex: 1, justifyContent: 'center', fontSize: 12, fontWeight: 600,
              color: 'var(--text-near-black)', border: 'none', background: 'var(--text-amber)',
              whiteSpace: 'nowrap', padding: '0 4px', gap: 5,
            }}
          >
            <Save size={12} /> {t`Save & Reload`}
          </button>
          )}
        </div>
      </div>

      {/* ── Lesson editor: tempo, key, Save the lesson, Cancel ──────────── */}
      {!fixing && <LessonEditSection isLesson={isLesson} btnBase={btnBase}
        onHint={h => { setIconHint(h); setIconHintAmber(false) }}
        onMakeLesson={() => {
          if (NES.dirty) { setIconHint(t`Save or discard your note changes first, then make it a lesson.`); setIconHintAmber(true); return }
          const from = awayFromPractice() ? 'practice' : 'editor'
          unsoloTrackForEdit()
          setNoteEditorActive(false)
          NES.reset()
          openLessonArranger(from)
        }} />}

      {/* ── Unsaved-changes close confirmation strip ──────────────────────── */}
      {showCloseConfirm && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 6,
          height: 32, padding: '0 10px',
          borderTop: '1px solid var(--state-hover-bg)',
          background: 'var(--accent-amber-tint-bg)',
        }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
            {t`Unsaved changes —`}
          </span>
          <button
            onClick={() => void doConfirmSaveAndClose()}
            style={{ ...btnBase, borderColor: 'var(--accent-amber-active-border)', color: 'var(--text-amber)', background: 'var(--accent-amber-active-bg)', fontSize: 11 }}
          >
            {away ? t`Save & back to practice` : t`Save & Exit`}
          </button>
          <button
            onClick={doConfirmDiscardAndClose}
            style={{ ...btnBase, borderColor: 'var(--status-error-border)', color: 'var(--status-error)', fontSize: 11 }}
          >
            {away ? t`Discard & back` : t`Discard`}
          </button>
          <button
            onClick={() => setShowCloseConfirm(false)}
            style={{ ...btnBase, fontSize: 11 }}
          >
            {t`Cancel`}
          </button>
        </div>
      )}

    </div>
  )
}

// ── Shared style atoms ────────────────────────────────────────────────────────
// fontSize matches the Reset/Save & Reload buttons below (9.5) — was 9,
// visibly smaller than the button row's text.
const rowLabelStyle: React.CSSProperties = {
  fontSize: 12, fontWeight: 700, letterSpacing: '0.1em',
  color: 'var(--text-dimmest)', textTransform: 'uppercase', flexShrink: 0,
}

const btnBase: React.CSSProperties = {
  height: 26, padding: '0 8px', fontSize: 11,
  fontFamily: 'var(--font-ui)',
  background: 'transparent', border: '1px solid var(--state-hover-bg)',
  borderRadius: 'var(--radius-sm)',
  color: 'var(--text-default)',
  cursor: 'pointer', display: 'flex', alignItems: 'center',
  transition: 'border-color 0.1s, color 0.1s', flexShrink: 0,
}

function iconBtnStyle(disabled: boolean): React.CSSProperties {
  return {
    width: 28, height: 26, padding: 0, fontSize: 16, lineHeight: 1,
    fontFamily: 'system-ui, sans-serif',
    background: 'transparent', border: '1px solid var(--state-hover-bg)',
    borderRadius: 'var(--radius-sm)',
    color:   disabled ? 'var(--text-disabled-icon)' : 'var(--text-default)',
    cursor:  disabled ? 'default' : 'pointer',
    opacity: disabled ? 0.65 : 1,
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  }
}

// `hint` replaces the native `title` tooltip — shown in the row-3 tooltip
// section on hover instead of a browser popup, via `onHint`.
function ToolBtn({ active, onClick, hint, onHint, children, wide }: {
  active: boolean; onClick: () => void; hint: string; onHint: (h: string | null) => void
  children: React.ReactNode; wide?: boolean
}) {
  return (
    <button
      onClick={onClick}
      style={{
        ...btnBase,
        width: wide ? 'auto' : 28, padding: wide ? '0 8px' : 0, justifyContent: 'center',
        color:       active ? 'var(--text-amber)' : 'var(--text-muted)',
        borderColor: active ? 'var(--accent-amber-active-border)' : 'var(--state-hover-bg)',
        background:  active ? 'var(--accent-amber-active-bg)'     : 'transparent',
      }}
      onMouseEnter={e => { if (!active) e.currentTarget.style.color = 'var(--text-amber)'; onHint(hint) }}
      onMouseLeave={e => { if (!active) e.currentTarget.style.color = 'var(--text-muted)'; onHint(null) }}
    >
      {children}
    </button>
  )
}

// ── Passages worth a look ─────────────────────────────────────────────────────
// The soloed piano's passages where Orfeo was least sure of the hands (the
// same ones the Playback Editor marks). ‹ › loop the previous / next one; while
// one is looped, a line under the row says what to do and three buttons sit at
// the right below it (Play, The hands are right, Fix by hand: utils/handCheck.ts).
// Hidden when nothing is marked or the hands are simply the song's own two
// hand tracks (not Orfeo's split still to be checked: handsFromOwnTracks).
function HandPassagesRow({ onHint }: { onHint: (h: string | null, amber?: boolean) => void }) {
  const midi = useStore(s => s.midi)
  const solo = useStore(s => s.noteEditorSoloTrackIndex)
  const hc = useStore(s => s.handCheck)
  const rev = useStore(s => s.handCheckRev)
  const playing = useStore(s => s.playbackState === 'playing')
  const barStarts = useStore(s => s.barStarts)
  const soloSet = useStore(s => s.noteEditorSoloTracks)
  // the whole piano: its one or two tracks, in time order
  const notes = useMemo(() => {
    const ids = soloSet ?? (solo !== null ? [solo] : [])
    return ids.flatMap(i => midi?.tracks.find(tr => tr.index === i)?.notes ?? []).sort((a, b) => a.time - b.time)
  }, [midi, solo, soloSet, rev])
  const passages = useMemo(() => getLowConfidencePassages(notes), [notes, rev])
  const estimate = useMemo(() => estimateHandAccuracy(notes), [notes, rev])
  const fromScore = handsFromOwnTracks(midi as any, solo)
  // Prepare for practice walked every passage: one step left, saving
  const prepared = useStore(s => s.handCheckDone)
  // the piano is two hand tracks already, Orfeo's split or the file's own two
  // parts whose hands Orfeo worked out: the last step is Approve
  const toApprove = useMemo(() => {
    const st = midi ? currentSongPractice() : null
    return st?.state === 'check' && !!soloSet?.includes(st.left) && soloSet.includes(st.right)
  }, [midi, soloSet])
  if (solo !== null && prepared && passages.length === 0 && toApprove) {
    // Approve: saved without the "not checked yet" mark, and the song is
    // ready (practice/handsSave.ts); from practice mode, back there at once
    const approve = async () => {
      approveOnNextSave()
      let ok: boolean | undefined
      try { ok = await NES.onSaveRequest?.() } finally { takeApproval() }
      if (ok && awayFromPractice()) void backToPractice()
    }
    return (
      <div style={{ borderTop: '1px solid var(--state-hover-bg)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', columnGap: 16, padding: '8px 8px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <span style={{ ...rowLabelStyle, lineHeight: '26px' }}>{t`HANDS`}</span>
          <p style={{ margin: 0, fontSize: 11, color: 'var(--text-amber)', lineHeight: 1.45 }}>
            {awayFromPractice()
              ? t`Nothing left that Orfeo is unsure of. Listen right through (each hand alone too), fix any note still in the wrong hand, then Approve: the song is ready to practise, and you're back in practice mode.`
              : t`Nothing left that Orfeo is unsure of. Listen right through (each hand alone too), fix any note still in the wrong hand, then Approve: the song is ready to practise.`}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <button onClick={approve}
            onMouseEnter={() => onHint(t`Approve the hands: the song is ready to practise`, true)} onMouseLeave={() => onHint(null)}
            style={{ ...btnBase, gap: 5, fontWeight: 600, background: 'var(--text-amber)', border: '1px solid var(--text-amber)', color: 'var(--bg-modal-header)' }}>
            <Check size={12} /> {t`Approve`}
          </button>
        </div>
      </div>
    )
  }
  if (solo !== null && prepared && passages.length === 0) {
    // Save: the piano becomes a Left Hand and a Right Hand track (practice/pianoSet.ts),
    // Orfeo's split, still to be approved
    const splitAndSave = async () => { if (await NES.onSaveRequest?.()) continueToCheck() }
    return (
      <div style={{ borderTop: '1px solid var(--state-hover-bg)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', columnGap: 16, padding: '8px 8px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <span style={{ ...rowLabelStyle, lineHeight: '26px' }}>{t`HANDS`}</span>
          <p style={{ margin: 0, fontSize: 11, color: 'var(--text-amber)', lineHeight: 1.45 }}>
            {awayFromPractice()
              ? t`Every passage checked. Listen right through (each hand alone too), then Split & Save: each hand gets its own track. Then a last listen and Approve, and you're back in practice mode.`
              : t`Every passage checked. Listen right through (each hand alone too), then Split & Save: each hand gets its own track. Then a last listen and Approve, and the song is ready to practise.`}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <button onClick={splitAndSave}
            onMouseEnter={() => onHint(t`Save the piano as a Left Hand and a Right Hand track`, true)} onMouseLeave={() => onHint(null)}
            style={{ ...btnBase, gap: 5, fontWeight: 600, background: 'var(--text-amber)', border: '1px solid var(--text-amber)', color: 'var(--bg-modal-header)' }}>
            <Split size={12} /> {t`Split & Save`}
          </button>
        </div>
      </div>
    )
  }
  if (solo === null || fromScore || passages.length === 0) return null

  const checking = hc && hc.track === solo ? hc : null
  const at = checking ? checking.index : -1
  const p = checking ? passages[at] : undefined
  const barOf = (time: number) => { let b = 0; for (let i = 0; i < barStarts.length; i++) if (barStarts[i] <= time + 1e-6) b = i; return b + 1 }
  const bars = p ? (barOf(p.start) === barOf(p.end) ? t`bar ${barOf(p.start)}` : t`bars ${barOf(p.start)}–${barOf(p.end)}`) : ''
  const choice = (primary: boolean): React.CSSProperties => ({
    ...btnBase, gap: 5, fontWeight: 600,
    ...(primary
      ? { background: 'var(--text-amber)', border: '1px solid var(--text-amber)', color: 'var(--bg-modal-header)' }
      : { color: 'var(--text-amber)', borderColor: 'var(--accent-amber-active-border)' }),
  })
  return (
    // Two columns: on the left the HANDS label with the words under it; on the
    // right the passage controls at the top and, while checking, the three
    // choices at the bottom right
    <div style={{ borderTop: '1px solid var(--state-hover-bg)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto',
      columnGap: 16, padding: '8px 8px' }}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
      <span style={{ ...rowLabelStyle, lineHeight: '26px' }}>{t`HANDS`}</span>
      {/* one paragraph: how sure Orfeo is, then (while checking) what to do */}
      <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.45 }}>
        {estimate !== null
          ? (passages.length === 1
            ? t`The hands are about ${estimate}% likely right, with 1 passage worth a look.`
            : t`The hands are about ${estimate}% likely right, with ${passages.length} passages worth a look.`)
          : (passages.length === 1 ? t`1 passage is worth a look.` : t`${passages.length} passages are worth a look.`)}
        {checking && ' '}
        {checking && (checking.panel
          ? t`Orfeo isn't sure about the hands in this one: listen to the loop, then keep them or fix them.`
          : t`Fix the hands on the piano roll: select notes, right-click and choose Assign to Left Hand or Right Hand, then go on with ›.`)}
      </p>
    </div>
    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {checking ? (
        <>
          <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--text-amber)', whiteSpace: 'nowrap' }}>
            {t`Passage ${at + 1} of ${passages.length}`} · {bars}
          </span>
          <button onClick={() => goToPassage(solo, at - 1)} disabled={at <= 0}
            onMouseEnter={() => onHint(t`Previous passage — loop the passage before this one`)} onMouseLeave={() => onHint(null)}
            style={iconBtnStyle(at <= 0)}>‹</button>
          <button onClick={() => goToPassage(solo, at + 1)} disabled={at >= passages.length - 1}
            onMouseEnter={() => onHint(t`Next passage — loop the next passage worth a look`)} onMouseLeave={() => onHint(null)}
            style={iconBtnStyle(at >= passages.length - 1)}>›</button>
        </>
      ) : (
        <button onClick={() => goToPassage(solo, 0)}
          onMouseEnter={() => onHint(t`Check the passages — loop each one and decide: keep the hands or fix them`)} onMouseLeave={() => onHint(null)}
          style={{ ...btnBase, color: 'var(--text-amber)', borderColor: 'var(--accent-amber-active-border)' }}>{t`Check the passages`}</button>
      )}
    </div>
    {checking && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
          <button onClick={togglePassagePlay} style={choice(false)}
            onMouseEnter={() => onHint(t`Play the passage on a loop, or pause it`, true)} onMouseLeave={() => onHint(null)}>
            {playing ? <Pause size={12} /> : <Play size={12} />} {playing ? t`Pause` : t`Play`}
          </button>
          <button onClick={markPassageCorrect} style={choice(true)}
            onMouseEnter={() => onHint(t`Keep the hands as they are and go to the next passage`, true)} onMouseLeave={() => onHint(null)}>
            <Check size={12} /> {t`The hands are right`}
          </button>
          <button onClick={fixPassageByHand} style={choice(false)}
            onMouseEnter={() => onHint(t`Stop the loop and fix the hands on the piano roll yourself`, true)} onMouseLeave={() => onHint(null)}>
            <PenLine size={12} /> {t`Fix by hand`}
          </button>
        </div>
    )}
    </div>
    </div>
  )
}

function VSep() {
  return <div style={{ width: 1, height: 20, background: 'var(--state-hover-bg)', margin: '0 3px', flexShrink: 0 }} />
}
