import { useEffect, useState, useCallback, useRef } from 'react'
import TopBar from './components/Transport/TopBar'
import PracticeTopBar from './components/Practice/PracticeTopBar'
import PracticeStrip from './components/Practice/PracticeStrip'
import ListenPanel from './components/Practice/ListenPanel'
import PracticeSummaryCard from './components/Practice/PracticeSummaryCard'
import PracticePickSong from './components/Practice/PracticePickSong'
import PracticeTrialCard from './components/Practice/PracticeTrialCard'
import PracticeReview from './components/Practice/PracticeReview'
import PracticeProgress from './components/Practice/PracticeProgress'
import ScoreView from './components/Practice/ScoreView'
import './practice/listen'      // Orfeo listens in practice mode
import './practice/waiting'     // the song waits for your notes
import './practice/session'     // every take kept, and how it went in words
import './practice/keyFingers'  // your fingering on the keyboard
import './practice/practiceLights'  // a lighted keyboard: the notes you play next
import './practice/devPlay'     // Dev Tools: playing without a keyboard
import { usePractice } from './practice/practiceMode'
import PianoRoll from './components/PianoRoll/PianoRoll'
import Keyboard from './components/Keyboard/Keyboard'
import KeyboardControls from './components/Keyboard/KeyboardControls'
import TrackPanel from './components/TrackPanel/TrackPanel'
import SettingsPanel from './components/SettingsPanel/SettingsPanel'
import SettingsWindow from './components/Settings/SettingsWindow'
import { useUpdateService } from './hooks/useUpdateCheck'
import { useSoundfontService } from './hooks/useSoundfonts'
import EmptyState from './components/EmptyState'
import { useStore, libraryRestored } from './store'
import { isPortableSize, keyboardFloats } from './utils/keyLayout'
import SmallKeyboardSpace from './components/Keyboard/SmallKeyboardSpace'
import FloatingKeyboard from './components/Keyboard/FloatingKeyboard'
import ChordExplorer from './components/ChordExplorer'
import ScaleExplorer from './components/ScaleExplorer'
import Solfege from './components/Solfege'
import VideoView from './components/VideoView'
import DocumentsView from './components/DocumentsView'
import DockedView, { type DocumentMiniViewer } from './components/DockedView'
import LockedChordModal from './components/LockedChordModal'
import QueueEndCard from './components/QueueEndCard'
import Tour from './components/Onboarding/Tour'
import { registerQueueOpener, queueStep } from './utils/queueControl'
import MidiEditor from './components/MidiEditor/MidiEditor'
import MixerConsole from './components/Mixer/MixerConsole'
import NoteEditorToolbar from './components/NoteEditor/NoteEditorToolbar'
import { ConfirmDialogHost } from './components/ConfirmDialog'
import Tooltip from './components/Tooltip'
import { confirmDialog, isConfirmOpen } from './utils/confirmController'
import { parseMidiBuffer } from './utils/midiParser'
import { detectKeyFromTracks, parseKeySignature } from './utils/keyDetection'
import {
  resolveAndTrackImport,
  confirmPendingImportBeforeSwitch,
  base64ToBytes,
  getCachePath,
} from './utils/foreignFormatImport'
import { useMidiFile } from './hooks/useMidiFile'
import { usePlayback } from './hooks/usePlayback'
import { useAudioEngine } from './hooks/useAudioEngine'
import { useMetronome } from './hooks/useMetronome'
import { useChordSequence } from './hooks/useChordSequence'
import { useMidiInput } from './hooks/useMidiInput'
import { runNoteEditorRoundTripTest } from './utils/noteEditorRoundTripTest'
import { runHandAssignmentTest } from './utils/handAssignmentTest'
import { runHandMetadataTest } from './utils/handMetadataTest'
import { runChordVocabularyTest } from './utils/chordVocabularyTest'
import { runBeatGridTest } from './utils/beatGridTest'
import { runTrackChordRoleTest } from './utils/trackChordRoleTest'
import { runChordSequenceBuilderTest } from './utils/chordSequenceBuilderTest'
import { runMidiDiagnosticsTest } from './utils/midiDiagnosticsTest'
import { NES } from './utils/noteEditorState'
import { isTapCapturing, registerTap, cancelTap } from './utils/tapTempoSession'
import { isCountingIn, cancelCountIn } from './utils/countInRunner'
import { stepEvents } from './utils/stepThrough'
import { useCountIn } from './hooks/useCountIn'
import { CountInOverlay } from './components/CountInOverlay'
import { useSupportNoteService } from './hooks/useSupportNote'
import { isExporting } from './audio/exportAudio'
import { SupportNote } from './components/SupportNote'
import { KeyboardRangePrompt } from './components/KeyboardRangePrompt'
import './hooks/keyLightsOutput'  // the song's notes on lighted keyboards
import { isTextEntry } from './utils/keyTarget'
import { t } from './utils/i18n'
import { confirmSongAway, willWarnAboutChanges } from './utils/unsavedPrompt'

export default function App() {
  // ── Update status + sound-set progress: one listener each for the app's
  // whole life (their off* calls remove every listener on the channel), so
  // they live here, not in the drawer — it unmounts in presentation mode. ──
  useUpdateService()
  useSoundfontService()
  useSupportNoteService()
  const midi = useStore((s) => s.midi)
  // 25 / 37 / 49 keys always float; 61 / 73 / 88 keep the docked or floating choice
  const floatKeyboard = useStore(keyboardFloats)
  const portableKeyboard = useStore(s => isPortableSize(s.keyboardSize))
  const appTheme = useStore((s) => s.appTheme)
  const presentationMode = useStore((s) => s.presentationMode)
  const practicing = usePractice((s) => s.active)
  const scoreView = usePractice((s) => s.active && s.view === 'score')
  // Split: the score above, the piano roll below it (by the keyboard), half and half
  const splitView = usePractice((s) => s.active && s.view === 'split')
  const noteEditorActive = useStore((s) => s.noteEditorActive)
  const cofInline = useStore((s) => s.scaleExplorerOpen) && !practicing
  const solfegeInline = useStore((s) => s.solfegeInline) && !practicing
  const videoInline = useStore((s) => s.videoInline) && !practicing
  const documentsInline = useStore((s) => s.documentsInline) && !practicing
  const [miniViewer, setMiniViewer] = useState<DocumentMiniViewer | null>(null)
  const [miniSlot, setMiniSlot] = useState<HTMLDivElement | null>(null)
  const [mainViewerSlot, setMainViewerSlot] = useState<HTMLDivElement | null>(null)
  const [hasOpenedVideo, setHasOpenedVideo] = useState(false)
  const onVideoOpened = useCallback(() => setHasOpenedVideo(true), [])
  const mini = documentsInline ? miniViewer : null
  const targetFor = (viewer: DocumentMiniViewer, full: boolean) =>
    full ? mainViewerSlot : mini === viewer ? miniSlot : null
  const videoTarget = targetFor('video', videoInline)
  // Keep each section mounted once first opened, so switching between them
  // never resets its state (CoF selection, Solfège key, video playback).
  const [everCof, setEverCof] = useState(false)
  const [everSolfege, setEverSolfege] = useState(false)
  const [everVideo, setEverVideo] = useState(false)
  const [everDocuments, setEverDocuments] = useState(false)
  useEffect(() => { if (cofInline || mini === 'circle') setEverCof(true) }, [cofInline, mini])
  useEffect(() => { if (solfegeInline || mini === 'solfege') setEverSolfege(true) }, [solfegeInline, mini])
  useEffect(() => { if (videoInline) setEverVideo(true) }, [videoInline])
  useEffect(() => { if (documentsInline) setEverDocuments(true) }, [documentsInline])
  const anyInline = cofInline || solfegeInline || videoInline || documentsInline
  const dockKeyboard = anyInline || !floatKeyboard || (!midi && portableKeyboard)
  const { openFile } = useMidiFile()
  const { play, pause, stop } = usePlayback()
  useAudioEngine()
  useMidiInput()
  useMetronome()
  useCountIn()
  useChordSequence()

  // ── Mixer Console — Ctrl+Shift+M toggles open; also wired to the Console drawer icon ──

  // ── Drag-and-drop state ───────────────────────────────────────────────────
  const [isDragOver, setIsDragOver] = useState(false)
  const [dropError, setDropError]   = useState<string | null>(null)
  const dropErrorTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ── Presentation Mode header hover reveal ─────────────────────────────────
  const [headerVisible, setHeaderVisible] = useState(false)
  const hideHeaderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ── Show a timed error message, clearing any previous timer ──────────────
  const showDropError = useCallback((msg: string) => {
    if (dropErrorTimer.current) clearTimeout(dropErrorTimer.current)
    setDropError(msg)
    dropErrorTimer.current = setTimeout(() => setDropError(null), 2500)
  }, [])

  // ── App zoom hint — "Zoom 125%", shown briefly whenever the level changes,
  // from either the Ctrl +/-/0 shortcuts (main process, before-input-event)
  // or the Settings → Appearance control. Both funnel through the same
  // main-process zoom:changed push, so this is the one place that reacts to
  // either source. Same transient-toast shape as the drop-error message
  // above, just a shorter 1s window since this is informational, not
  // something the user needs to read and act on. ───────────────────────────
  const [zoomHint, setZoomHint] = useState<string | null>(null)
  const zoomHintTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    const onZoomChanged = ({ percent, capped }: { percent: number; capped: boolean }) => {
      if (zoomHintTimer.current) clearTimeout(zoomHintTimer.current)
      setZoomHint(capped ? t`Zoom ${percent}% (max)` : t`Zoom ${percent}%`)
      zoomHintTimer.current = setTimeout(() => setZoomHint(null), 1000)
    }
    window.electronAPI.onZoomChanged(onZoomChanged)
    return () => window.electronAPI.offZoomChanged(onZoomChanged)
  }, [])

  // ── Parse and load a MIDI file by OS path into the player ───────────────
  // Handles foreign formats (MusicXML, Guitar Pro) by converting via alphaTab.
  // Checks for a valid on-disk cache before converting; sets pendingImportedFile
  // when conversion is done in-memory and not yet written to disk.
  // loadRequestIdRef guards against overlapping loads (e.g. two files dropped in
  // quick succession) racing to setMidi() out of order — see the matching guard
  // in SettingsPanel.tsx's handleLoadFile for the library-click equivalent.
  const loadRequestIdRef = useRef(0)
  const loadFileIntoPlayer = useCallback(async (filePath: string) => {
    const requestId = ++loadRequestIdRef.current
    const canGo = await confirmSongAway(t`Save your changes before opening this file?`, t`Open Without Saving`, t`Save All & Open`)
    if (!canGo || requestId !== loadRequestIdRef.current) return

    const proceed = await confirmPendingImportBeforeSwitch(filePath)
    if (!proceed || requestId !== loadRequestIdRef.current) return // user cancelled — stay on current file

    const result = await window.electronAPI.loadMidiFromPath(filePath)
    if (!result || requestId !== loadRequestIdRef.current) return

    let base64    = result.base64
    let resolvedFilePath = filePath
    let parseName = result.fileName
    const libraryFolder = (useStore.getState() as any).libraryFolder as string | null ?? null

    try {
      const resolved = await resolveAndTrackImport(filePath, base64, result.fileName, libraryFolder)
      base64 = resolved.base64
      resolvedFilePath = resolved.filePath
      parseName = resolved.fileName
    } catch (e: any) {
      showDropError(e?.message ?? t`Could not convert this file to MIDI.`)
      return
    }
    if (requestId !== loadRequestIdRef.current) return

    const bytes  = base64ToBytes(base64)
    // _filePath = original source, or the on-disk .mid cache once a foreign-format
    // import has been saved — editing tools must save against a real .mid, not
    // the foreign source file (see resolveAndTrackImport).
    const parsed = parseMidiBuffer(bytes.buffer as ArrayBuffer, parseName, resolvedFilePath)
    useStore.getState().setMidi(parsed)
    const raw = parsed as any
    if (raw._keySignature != null) {
      useStore.getState().setDetectedKey(parseKeySignature(raw._keySignature.key, raw._keySignature.scale))
    } else {
      useStore.getState().setDetectedKey(detectKeyFromTracks(parsed.tracks))
    }
  }, [showDropError])

  // ── Load a dropped file by its real OS path ───────────────────────────────
  // Stops playback, copies into the library if the file is external, rescans,
  // then parses and loads directly — does not call store.loadLibraryFile because
  // parseMidiBuffer is not imported in store/index.ts and would fail at runtime.
  const loadDroppedFilePath = useCallback(async (filePath: string) => {
    stop()

    // Cast needed: library fields are implemented but not declared in OrfeoStore interface
    const store         = useStore.getState() as any
    const libraryFolder = store.libraryFolder as string | null

    if (!libraryFolder) {
      // No library configured — load directly from wherever the file lives
      await loadFileIntoPlayer(filePath)
      return
    }

    const normLib  = libraryFolder.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase()
    const normFile = filePath.replace(/\\/g, '/').toLowerCase()
    const isInside = normFile.startsWith(normLib + '/')

    if (isInside) {
      await loadFileIntoPlayer(filePath)
      return
    }

    // File is outside the library — copy in, rescan, then load the copy
    try {
      const destPath = await window.electronAPI.copyMidiToLibrary(filePath, libraryFolder)
      const files    = await window.electronAPI.scanMidiFolder(libraryFolder)
      store.setLibraryFiles(files)
      await loadFileIntoPlayer(destPath)
    } catch (err) {
      console.error('[Orfeo] copyMidiToLibrary failed:', err)
      showDropError(t`Could not copy file into library.`)
    }
  }, [stop, showDropError, loadFileIntoPlayer])

  // ── Open with Orfeo: a song double-clicked in the system ──────────────────
  // Opens where it lives, or, with "Add to Library on double click" on, is
  // copied into the Library first exactly as a dropped file is. The double
  // click was the choice, so no "replace the open file?" question; the unsaved
  // changes warning still comes first. A song from launch waits until the
  // saved Library is back, so it opens with the same settings as any other.
  // ── Practice queue: how a queued song is opened (the usual way, so the unsaved
  // changes warning still comes first) and started; used by ↓ / ↑, the queue's
  // buttons and the end-of-song card (utils/queueControl.ts) ──
  const queueOpenRef = useRef<(path: string, autoplay: boolean) => Promise<void>>(async () => {})
  queueOpenRef.current = async (path: string, autoplay: boolean) => {
    stop()
    await loadFileIntoPlayer(path)
    const open = (useStore.getState().midi as any)?._filePath as string | undefined
    const same = !!open && open.replace(/\\/g, '/').toLowerCase() === path.replace(/\\/g, '/').toLowerCase()
    // a moment for the new song's sound to load before it starts
    if (autoplay && same) setTimeout(() => { void play() }, 350)
  }
  useEffect(() => {
    registerQueueOpener((path, autoplay) => queueOpenRef.current(path, autoplay))
    return () => registerQueueOpener(null)
  }, [])
  const replaySong = useCallback(() => { stop(); setTimeout(() => { void play() }, 150) }, [stop, play])

  const openWithRef = useRef<(filePath: string) => void>(() => {})
  openWithRef.current = (filePath: string) => {
    if (useStore.getState().openWithAddsToLibrary) { void loadDroppedFilePath(filePath); return }
    stop(); void loadFileIntoPlayer(filePath)
  }
  useEffect(() => {
    const api = window.electronAPI
    if (!api?.takeOpenWithFile) return
    api.onOpenWithFile(filePath => openWithRef.current(filePath))
    void libraryRestored.then(() => api.takeOpenWithFile()).then(filePath => { if (filePath) openWithRef.current(filePath) })
  }, [])

  // ── Validate that a DataTransfer item is a supported file format ─────────────
  function isSupportedFile(file: File): boolean {
    return /\.(mid|midi|kar|musicxml|xml|mxl|gp|gp3|gp4|gp5|gpx|cap)$/i.test(file.name)
  }

  // ── dragover: prevent browser default navigation + show highlight ─────────
  // OS file drags trigger the import overlay. Internal drags (TrackPanel/
  // Console/Library row reorders — no 'Files' type) still get preventDefault
  // here so the cursor stays a plain 'move' whenever the pointer crosses a
  // gap between row-level drop targets — without it, Chromium falls back to
  // the native no-drop icon in every such gap, which reads as a blinking
  // red circle during any internal drag.
  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) { e.preventDefault(); return }
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(true)
  }, [])

  // ── dragleave: only clear highlight when leaving the container entirely ────
  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return
    if (e.currentTarget.contains(e.relatedTarget as Node)) return
    setIsDragOver(false)
  }, [])

  // ── drop: validate, then load or confirm ─────────────────────────────────
  const handleDrop = useCallback(async (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)

    const file = e.dataTransfer.files[0]
    if (!file) return

    if (!isSupportedFile(file)) {
      showDropError(t`Unsupported file type. Orfeo accepts .mid, .musicxml, .mxl, .gp/.gp5, .cap, and .kar files.`)
      return
    }

    const filePath = window.electronAPI.getPathForFile(file)

    if (useStore.getState().midi !== null && !willWarnAboutChanges()) {
      // A file is already loaded — ask before replacing. With unsaved changes the
      // warning about them is the one question, asked as the song loads
      const fileName = filePath.replace(/\\/g, '/').split('/').pop() ?? filePath
      const label    = fileName.length > 40 ? fileName.slice(0, 37) + '…' : fileName
      const choice   = await confirmDialog({
        message: t`Load "${label}"? This will replace the currently open file.`,
        buttons: [t`Load File`, t`Cancel`],
      })
      if (choice === 0) await loadDroppedFilePath(filePath)
    } else {
      await loadDroppedFilePath(filePath)
    }
  }, [loadDroppedFilePath, showDropError])


  // ── Dev-only: expose Phase 0 round-trip test on window ───────────────────
  useEffect(() => {
    if (import.meta.env.DEV) {
      (window as any).__orfeoNoteEditorRoundTripTest = runNoteEditorRoundTripTest
      ;(window as any).__orfeoHandAssignmentTest = runHandAssignmentTest
      ;(window as any).__orfeoHandMetadataTest = runHandMetadataTest
      ;(window as any).__orfeoChordVocabularyTest = runChordVocabularyTest
      ;(window as any).__orfeoBeatGridTest = runBeatGridTest
      ;(window as any).__orfeoTrackChordRoleTest = runTrackChordRoleTest
      ;(window as any).__orfeoChordSequenceBuilderTest = runChordSequenceBuilderTest
      ;(window as any).__orfeoMidiDiagnosticsTest = runMidiDiagnosticsTest
    }
  }, [])

  // ── Resolve all pending state before closing — single authoritative handler ─
  // main.ts sends app:save-before-close on every close attempt; this handler
  // runs each check in sequence via confirmDialog() and only calls confirmClose()
  // when everything is resolved. Returning without calling confirmClose() leaves
  // the app open (user cancelled one of the dialogs).
  useEffect(() => {
    const handler = async () => {
      // 1. Every change to the song, in one window (the save badge's list)
      if (!(await confirmSongAway(t`Save your changes before Orfeo closes?`, t`Close Without Saving`, t`Save All & Close`))) return

      // 2. Pending imported file (MusicXML/GP converted but not yet saved as .mid)
      const pending = useStore.getState().pendingImportedFile
      if (pending) {
        const libraryFolder = (useStore.getState() as any).libraryFolder as string | null ?? null
        const cachePath = getCachePath(pending.sourcePath, libraryFolder)
        const choice = await confirmDialog({
          message: t`Save imported file "${pending.fileName}" as a MIDI file?`,
          detail: t`The original file is never modified.`,
          buttons: [t`Save as MID`, t`Don't Save`, t`Cancel`],
        })
        if (choice === 2) return  // Cancel — leave app open
        if (choice === 0) {
          await (window.electronAPI as any).writeCachedImport(cachePath, pending.midiBase64)
        }
        useStore.getState().setPendingImportedFile(null)
      }

      // Nothing left pending — tell main process it is safe to close
      window.electronAPI.confirmClose()
    }
    window.electronAPI.onSaveBeforeClose(handler)
    return () => window.electronAPI.offSaveBeforeClose()
  }, [])

  // ── Presentation Mode side effects — OS fullscreen + Note Editor teardown ──
  useEffect(() => {
    window.electronAPI.setFullScreen(presentationMode)
    if (presentationMode) {
      setHeaderVisible(false)
      useStore.getState().setNoteEditorActive(false)
    }
  }, [presentationMode])

  // ── Unsolo edit track when Note Editor exits ─────────────────────────────
  useEffect(() => {
    let prev = useStore.getState().noteEditorActive
    return useStore.subscribe((s) => {
      if (!s.noteEditorActive && prev) useStore.getState().unsoloTrackForEdit()
      prev = s.noteEditorActive
    })
  }, [])

  // ── Enter Presentation Mode with NES dirty-check guard ───────────────────
  // If Note Editor has unsaved changes, prompts Save/Discard/Cancel before
  // entering. Mirrors the pattern in SettingsPanel.handleLoadFile.
  const enterPresentationMode = useCallback(async () => {
    const { noteEditorActive } = useStore.getState()
    if (noteEditorActive && NES.dirty) {
      const choice = await confirmDialog({
        title: t`Unsaved Changes`,
        message: t`Save note editor changes before entering Presentation Mode?`,
        detail: t`Your edits will be preserved in the file.`,
        buttons: [t`Save`, t`Discard`, t`Cancel`],
      })
      if (choice === 2) return
      if (choice === 0) {
        const ok = await NES.onSaveRequest?.()
        if (!ok) return
      }
      NES.dirty = false
    }
    useStore.getState().setPresentationMode(true)
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl + , opens/closes Settings from anywhere — even while typing in its search box
      if (e.ctrlKey && e.key === ',') {
        e.preventDefault()
        const s = useStore.getState()
        if (s.settingsWindowOpen) s.closeSettingsWindow(); else s.openSettingsWindow()
        return
      }
      if (isTextEntry(e.target)) return
      // A popup is asking something: the song stays out of it. Space would also press
      // its focused button, and it should take a deliberate click or Enter
      if (isConfirmOpen()) { if (e.key === ' ') e.preventDefault(); return }
      // Settings window open: only Esc (it closes itself) and Ctrl + , get through
      if (useStore.getState().settingsWindowOpen && e.key !== 'Escape' && !(e.ctrlKey && e.key === ',')) return
      const { playbackState } = useStore.getState()
      switch (e.key) {
        case 'F11':
          e.preventDefault()
          if (useStore.getState().presentationMode) useStore.getState().setPresentationMode(false)
          else enterPresentationMode()
          break
        case ' ':
          e.preventDefault()
          // During a Tap Tempo session Space is a tap, not play/pause
          if (isTapCapturing()) { if (!e.repeat) registerTap(); break }
          // Space during a count-in stops it (nothing plays)
          if (isCountingIn()) { cancelCountIn(); break }
          // An export pauses the song and keeps it paused until it finishes
          if (isExporting()) break
          // An Explorer that paused the song keeps Space for itself
          if ((useStore.getState().chordExplorerOpen || useStore.getState().scaleExplorerOpen) && useStore.getState().explorerPausesPlayback) break
          if (playbackState === 'playing') pause()
          else play()
          break
        case 'ArrowRight':
        case 'ArrowLeft': {
          // → / ← step to the next / previous played event (Shift: a bar).
          // A focused fader or knob uses the arrows itself (and has already
          // handled this press), so leave those alone.
          if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) break
          if ((e.target as HTMLElement | null)?.closest?.('[role="slider"], input[type="range"], select, [contenteditable="true"]')) break
          const s = useStore.getState()
          if (!s.stepThroughEnabled || !s.midi || s.chordExplorerOpen || s.scaleExplorerOpen || s.lockedChordModalOpen || s.tapSession || isCountingIn()) break
          e.preventDefault()
          stepEvents(e.key === 'ArrowRight' ? 1 : -1, e.shiftKey)
          break
        }
        case 'ArrowDown':
        case 'ArrowUp': {
          // Alt + ↓ / ↑ go to the next / previous song in the practice queue (Option on a
          // Mac). With Alt, so plain arrows keep scrolling a list you've clicked into. A
          // focused fader or knob uses the arrows itself, so leave those alone.
          if (!e.altKey || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) break
          if ((e.target as HTMLElement | null)?.closest?.('[role="slider"], input[type="range"], select, [contenteditable="true"]')) break
          const s = useStore.getState()
          if (s.chordExplorerOpen || s.scaleExplorerOpen || s.lockedChordModalOpen || s.tapSession || isCountingIn()) break
          if (queueStep(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault()
          break
        }
        case 'Escape':
          // The Settings window closes itself on Escape — never stop the song
          if (useStore.getState().settingsWindowOpen) break
          if (isCountingIn()) { cancelCountIn(); break }
          if (useStore.getState().tapSession) { cancelTap(); break }
          if (useStore.getState().presentationMode) { useStore.getState().setPresentationMode(false); break }
          // Chord Explorer, Scale Explorer, and the Locked Chord modal all have
          // their own Escape handler (closes the panel without stopping
          // playback) — none of them call stopPropagation, and this listener
          // (registered at app mount) fires before theirs, so skip stop() here
          // while any is open or it would fire in addition to the close.
          if (useStore.getState().chordExplorerOpen || useStore.getState().scaleExplorerOpen || useStore.getState().lockedChordModalOpen) break
          stop()
          break
        case 'o':
        case 'O':
          if (e.ctrlKey) { e.preventDefault(); openFile() }
          break
        case 'm':
        case 'M':
          if (e.ctrlKey && e.shiftKey) {
            e.preventDefault()
            const s = useStore.getState()
            s.setMixerOpen(!s.mixerOpen)
          }
          break
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [play, pause, stop, openFile, enterPresentationMode])

  // ── Global: a slider lets go of focus when the mouse does ───────────────
  // Otherwise it keeps the keyboard after a drag, and lights up its amber ring
  // at the next key press. A click event can't do this: a drag released off the
  // slider sends its click elsewhere. Reaching a slider with Tab keeps focus.
  useEffect(() => {
    const handleMouseUp = () => {
      const el = document.activeElement
      if (el instanceof HTMLInputElement && el.type === 'range') el.blur()
    }
    document.addEventListener('mouseup', handleMouseUp, true)
    return () => document.removeEventListener('mouseup', handleMouseUp, true)
  }, [])

  // ── Global: blur non-text controls after a real mouse click ─────────────
  // `:focus-visible` (index.css) is spec-correct, not buggy — but it isn't
  // "did THIS keypress activate THIS element," it's "is the page's input
  // modality currently keyboard AND does this element currently have
  // focus." A mouse click leaves a button focused (normal browser
  // behavior); the very next keypress ANYWHERE — including Space for
  // play/pause, which is a global shortcut here and doesn't even depend on
  // focus — flips that modality flag and the stale-focused button suddenly
  // shows its ring, for a keypress that had nothing to do with it. Blurring
  // right after a genuine mouse click removes the stale focus so there's
  // nothing left for a later keypress to light up.
  // `event.detail === 0` is what distinguishes a real pointer click from a
  // synthetic 'click' the browser fires when Enter/Space activates a
  // focused element via the keyboard — that case is skipped so real
  // keyboard activation keeps its ring exactly as intended. Text-entry
  // elements are excluded since clicking into an input must keep it
  // focused to type. ─────────────────────────────────────────────────────
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (e.detail === 0) return
      const el = e.target
      // Element, not HTMLElement — most of this app's buttons render an SVG
      // icon as their visible content, and a click's real target is often
      // that <svg>/<path>, not the <button> itself. SVGElement is NOT an
      // HTMLElement (separate DOM interfaces), so the HTMLElement check
      // silently rejected every icon-button click before ever reaching
      // .closest() — confirmed live via a real CDP-dispatched click on the
      // Play button, which stayed focused because of exactly this. .closest()
      // itself works fine starting from an SVG element in any current browser.
      if (!(el instanceof Element)) return
      const focusable = el.closest<HTMLElement>('button, a[href], [role="button"], [tabindex]')
      if (!focusable) return
      if (focusable.matches('input, textarea, select') || focusable.isContentEditable) return
      focusable.blur()
    }
    document.addEventListener('click', handleClick, true)
    return () => document.removeEventListener('click', handleClick, true)
  }, [])

  return (
    <div className={appTheme === 'warm' ? 'theme-warm' : ''} style={{ width: '100vw', height: '100vh', background: appTheme === 'warm' ? 'var(--bg-warm)' : 'var(--bg-modal-header)', overflow: 'hidden', display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-ui)' }}>

      {/* ── Presentation Mode: TopBar slides in from top on hover ─────────────
          In normal mode TopBar is in-flow; in PM it becomes a fixed overlay. ── */}
      {practicing ? (
        // ── Practice mode: its own narrow top bar, nothing else around the roll ──
        <><PracticeTopBar /><PracticePickSong /><ListenPanel /><PracticeSummaryCard /><PracticeTrialCard /><PracticeReview /><PracticeProgress /></>
      ) : presentationMode ? (
        <>
          {/* Hover zone — 8px strip at top edge that reveals the header ────── */}
          <div
            style={{
              position: 'fixed', top: 0, left: 0, right: 0, height: 8,
              zIndex: 10001,
              pointerEvents: headerVisible ? 'none' : 'auto',
            }}
            onMouseEnter={() => {
              if (hideHeaderTimerRef.current) clearTimeout(hideHeaderTimerRef.current)
              setHeaderVisible(true)
            }}
          />
          {/* Sliding TopBar wrapper — translates up when hidden ────────────── */}
          <div
            style={{
              position: 'fixed', top: 0, left: 0, right: 0, zIndex: 10000,
              transform: headerVisible ? 'translateY(0)' : 'translateY(-100%)',
              transition: 'transform 0.25s ease',
            }}
            onMouseEnter={() => {
              if (hideHeaderTimerRef.current) clearTimeout(hideHeaderTimerRef.current)
            }}
            onMouseLeave={() => {
              if (hideHeaderTimerRef.current) clearTimeout(hideHeaderTimerRef.current)
              hideHeaderTimerRef.current = setTimeout(() => setHeaderVisible(false), 400)
            }}
          >
            <TopBar />
            <div style={{ height: 1, background: 'var(--state-hover-bg)' }} />
          </div>
        </>
      ) : (
        <>
          <TopBar />
          {/* ── Full-width separator — sibling to TopBar so it renders below the ─
              Electron native title-bar chrome and spans all columns reliably ── */}
          <div style={{ height: 1, background: 'var(--state-hover-bg)', flexShrink: 0 }} />
        </>
      )}

      {/* ── Drop zone — spans the full area below TopBar including both drawers ── */}
      <div
        style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}
        onDragEnter={handleDragOver}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {!presentationMode && !practicing && <SettingsPanel />}
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, overflow: 'hidden' }}>
          {/* (always in this place, so the piano roll below never starts again when the view changes) */}
          {midi && splitView ? <div data-score-area style={{ flex: 1, minHeight: 0, position: 'relative' }}><ScoreView /></div> : null}
          <div data-piano-roll-area style={{ flex: 1, minHeight: 0, position: 'relative', paddingTop: 6 }}>
            {everDocuments && (
              <div inert={!documentsInline} style={{ position: 'absolute', inset: 0, zIndex: 3, opacity: documentsInline ? 1 : 0 }}>
                <DocumentsView miniViewer={miniViewer} onMiniViewerChange={setMiniViewer} miniSlotRef={setMiniSlot}
                  hasOpenedVideo={hasOpenedVideo} />
              </div>
            )}
            <div ref={setMainViewerSlot} style={{
              position: 'absolute', inset: 0, zIndex: 3,
              pointerEvents: cofInline || solfegeInline || videoInline ? 'auto' : 'none',
            }} />
            {everVideo && (
              <DockedView target={videoTarget}>
                <VideoView active={Boolean(videoTarget)} compact={mini === 'video'} onVideoOpened={onVideoOpened} />
              </DockedView>
            )}
            {everCof && (
              <DockedView target={targetFor('circle', cofInline)}>
                <ScaleExplorer inline compact={mini === 'circle'} />
              </DockedView>
            )}
            {everSolfege && (
              <DockedView target={targetFor('solfege', solfegeInline)}>
                <Solfege compact={mini === 'solfege'} />
              </DockedView>
            )}
            {!anyInline && (midi ? <PianoRoll /> : <EmptyState compact={portableKeyboard} />)}
            {midi && scoreView && <ScoreView />}
            <CountInOverlay />
          </div>
          {!dockKeyboard && <SmallKeyboardSpace />}
          {practicing && <PracticeStrip />}
          {dockKeyboard && <Keyboard />}
          {dockKeyboard && !practicing && <KeyboardControls />}
        </div>
        {!presentationMode && !practicing && <TrackPanel />}

        {/* ── Drag-over highlight overlay — pointer-events none so it doesn't ─
            block any child interaction; visible only while dragging ── */}
        {isDragOver && (
          <div style={{
            position: 'absolute', inset: 0,
            border: '2px solid var(--text-amber)',
            borderRadius: 4,
            background: 'var(--accent-amber-tint-bg)',
            pointerEvents: 'none',
            zIndex: 9000,
          }} />
        )}
      </div>

      {!dockKeyboard && <FloatingKeyboard />}
      <SettingsWindow />
      <ChordExplorer />
      <LockedChordModal />
      <QueueEndCard replay={replaySong} />
      <Tour />

      {/* ── Drop error toast — briefly shown for invalid file types. Click-to-
          dismiss alongside the 2.5s auto-clear timeout — if the user's eyes
          were on the file they dropped rather than this bottom-center toast,
          the explanation could otherwise vanish before it's read. ────────── */}
      {dropError && (
        <Tooltip title={t`Dismiss`} description={t`Click anywhere on this message to close it.`}>
        <div
          role="alert"
          onClick={() => {
            if (dropErrorTimer.current) clearTimeout(dropErrorTimer.current)
            setDropError(null)
          }}
          style={{
            position: 'fixed', bottom: 32, left: '50%', transform: 'translateX(-50%)',
            background: 'var(--bg-panel2)', border: '1px solid var(--drag-handle-dot)',
            borderRadius: 6, padding: '8px 18px',
            color: 'var(--text-default)', fontSize: 'var(--text-sm)',
            cursor: 'pointer', zIndex: 9900,
            boxShadow: '0 4px 16px rgba(0,0,0,0.5)',
          }}>
          {dropError}
        </div>
        </Tooltip>
      )}

      {/* ── Zoom level hint — briefly shown on Ctrl +/-/0 or the Settings →
          Appearance control, no click-to-dismiss (it clears itself quickly
          and carries nothing worth pausing to read/dismiss). ─────────────── */}
      {zoomHint && (
        <div
          role="status"
          style={{
            position: 'fixed', bottom: 32, left: '50%', transform: 'translateX(-50%)',
            background: 'var(--bg-panel2)', border: '1px solid var(--drag-handle-dot)',
            borderRadius: 6, padding: '8px 18px',
            color: 'var(--text-default)', fontSize: 'var(--text-sm)',
            pointerEvents: 'none', zIndex: 9900,
            boxShadow: '0 4px 16px rgba(0,0,0,0.5)',
          }}>
          {zoomHint}
        </div>
      )}

      <SupportNote />
      <KeyboardRangePrompt />

      {/* ── Mixer Console — floating modal, toggled via Ctrl+Shift+M or Console drawer icon ── */}
      <MixerConsole />

      {/* ── MIDI Playback Editor — floating modal, opened via Track Panel pencil icon ── */}
      <MidiEditor />

      {/* ── Note Editor Toolbar — floating draggable toolbar, toggled via pencil icon or Ctrl+Shift+N.
          Mounted only while active (not always-rendered with its own internal early return) — its
          Snap/Quantize/Note-names/Reassign-hands/Tool display state is all local useState seeded
          once from the NES module singleton, and NES.reset() (called on every close) mutates that
          singleton but has no way to push the change into an already-mounted component's state.
          Keeping the component always-mounted meant every one of those toggles silently kept
          whatever it displayed last across a close/reopen — most visibly Reassign Hands: NES.reset()
          correctly zeroed the real NES.reassignHandsMode, but the toolbar kept showing the OLD
          (stale) amber "on" state, so the very next click computed its `next` value off the real
          (already-false) NES value instead of the display's (stale-true) one — silently reading as
          unresponsive on that first click, and meanwhile every reassign-mode code path elsewhere
          (PianoRoll's context menu, hand-coloring) was correctly reading the real off value, so LH/
          RH options never appeared even though the icon looked on. Forcing a real unmount/remount
          on every open makes every local useState re-seed fresh from NES, which is what every
          consumer already assumed. ── */}
      {noteEditorActive && <NoteEditorToolbar />}

      {/* ── Confirm Dialog — themed replace for all native confirm/messageBox popups ── */}
      <ConfirmDialogHost />

    </div>
  )
}
