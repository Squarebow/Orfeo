import { create } from 'zustand'
import { useStore } from '../store'
import { useMidiSettings } from '../store/midiSettings'
import { deviceOf, isSimDevice, onPlayedKey, rangeOf } from '../hooks/useMidiInput'
import { cancelCountIn, isCountingIn } from '../utils/countInRunner'
import { keyboardConnected, leavePractice, usePractice } from './practiceMode'
import {
  CHORD_MS, FIRST_CHOICES, OneKey, addAnswer, answer, goOn, nextNote, noteId, notePool, readAnswers, readChoices, showMe, startRound,
  type Round, type TutorAnswers, type TutorChoices, type TutorNote,
} from './tutor'

// ── Tutor, running: the open card, its round, and the keyboard it listens to ──
// The rules are in tutor.ts. The Tutor owns the keyboard while it's open: it
// closes as soon as something else wants it (a song playing, an Explorer,
// practice mode, the Note Editor), so two never listen at once.

interface Tutor {
  open: boolean
  test: boolean            // opened from Dev Tools: nothing kept
  choices: TutorChoices
  round: Round
  answers: TutorAnswers    // what the next note is picked by
}
export const useTutor = create<Tutor>(() => ({ open: false, test: false, choices: FIRST_CHOICES, round: startRound(null), answers: {} }))
export const tutorOpen = () => useTutor.getState().open

// ── Kept in Orfeo's settings file: the choices, and the answers given on a
// real keyboard. A simulated keyboard's answers only last until Orfeo closes ──
let kept: TutorAnswers = {}
let loaded = false
void window.electronAPI?.getPrefs?.().then((p: any) => {
  kept = readAnswers(p?.tutorAnswers)
  useTutor.setState({ choices: readChoices(p?.tutorChoices), answers: kept })
  loaded = true
}).catch(() => { loaded = true })
const save = (what: Record<string, unknown>) => { if (loaded) window.electronAPI?.setPrefs?.(what)?.catch?.(() => {}) }

function remember(note: TutorNote | null, right: boolean | null, device: string): void {
  if (!note || right === null) return
  const s = useTutor.getState(), id = noteId(note), d = deviceOf(device)
  useTutor.setState({ answers: addAnswer(s.answers, id, right) })
  if (s.test || !d || isSimDevice(d)) return
  kept = addAnswer(kept, id, right)
  save({ tutorAnswers: kept })
}

// ── The next note ────────────────────────────────────────────────────────────
// (one key alone can't be asked over and over: that's no choice either)
function pool(c: TutorChoices): TutorNote[] {
  const notes = notePool(c, rangeOf(useMidiSettings.getState().activeDevice))
  return notes.some(n => n.midi !== notes[0].midi) ? notes : []
}
function pick(last: TutorNote | null): TutorNote | null {
  const { choices, answers } = useTutor.getState()
  return nextNote(pool(choices), answers, last)
}

let nextTimer: ReturnType<typeof setTimeout> | null = null
let keyTimer: ReturnType<typeof setTimeout> | null = null
let oneKey = new OneKey()
function clearTimers(): void {
  if (nextTimer) clearTimeout(nextTimer)
  if (keyTimer) clearTimeout(keyTimer)
  nextTimer = keyTimer = null
  oneKey = new OneKey()
}
function newRound(): void {
  clearTimers()
  useStore.getState().clearExplorerKeys()
  useTutor.setState(s => ({ round: startRound(pick(s.round.note)) }))
}

/** How long the name of a note you got right stays before the next one */
const NEXT_MS = 900
function judge(midi: number, device: string): void {
  const before = useTutor.getState().round
  const { round, kept: right } = answer(before, midi)
  if (round === before) return
  useTutor.setState({ round })
  remember(before.note, right, device)
  if (round.state !== 'right') return
  nextTimer = setTimeout(() => {
    nextTimer = null
    useStore.getState().clearExplorerKeys()
    useTutor.setState(s => ({ round: goOn(s.round, pick(s.round.note)) }))
  }, NEXT_MS)
}

// ── Listening: keys going down only, and one at a time ───────────────────────
onPlayedKey(k => {
  if (!k.on || !tutorOpen() || useTutor.getState().round.state !== 'ask') return
  // "press your lowest key", or a setting being tried out: not an answer
  if (useMidiSettings.getState().rangePrompt || useStore.getState().settingsWindowOpen) return
  if (keyTimer) clearTimeout(keyTimer)
  keyTimer = null
  if (oneKey.press(k.at) === 'chord') {
    useTutor.setState(s => ({ round: { ...s.round, chord: true, pressed: null } }))
    return
  }
  keyTimer = setTimeout(() => { keyTimer = null; if (oneKey.alone() && tutorOpen()) judge(k.note, k.device) }, CHORD_MS)
})

// ── What the card does ───────────────────────────────────────────────────────
export function openTutor(test = false): void {
  if (tutorOpen()) { if (test !== useTutor.getState().test) { closeTutor() } else return }
  leavePractice()
  if (isCountingIn()) cancelCountIn()
  const s = useStore.getState()
  if (s.playbackState === 'playing') useStore.setState({ playbackState: 'paused' })
  if (s.chordExplorerOpen) s.setChordExplorerOpen(false)
  if (s.scaleExplorerOpen) s.setScaleExplorerOpen(false)
  s.clearLockedKeys()
  useTutor.setState({ open: true, test })
  newRound()
}
export function closeTutor(): void {
  if (!tutorOpen()) return
  clearTimers()
  useStore.getState().clearExplorerKeys()
  const { test } = useTutor.getState()
  useTutor.setState({ open: false, test: false, ...(test ? { choices: chosen ?? useTutor.getState().choices, answers: kept } : {}) })
  chosen = null
}
let chosen: TutorChoices | null = null   // the player's own choices, while a test tries others
export function setTutorChoices(next: Partial<TutorChoices>): void {
  const { choices, test } = useTutor.getState()
  const merged = { ...choices, ...next }
  if (test) chosen ??= choices; else save({ tutorChoices: merged })
  useTutor.setState({ choices: merged })
  if (Object.keys(next).some(k => k !== 'showName')) newRound()   // other notes: a new round
}
export const anotherRound = newRound
/** Show me: the note's name, and its key lit */
export function showNote(): void {
  const before = useTutor.getState().round
  const { round, kept: right } = showMe(before)
  if (round === before || !before.note) return
  if (keyTimer) clearTimeout(keyTimer)
  keyTimer = null
  useTutor.setState({ round })
  remember(before.note, right, useMidiSettings.getState().activeDevice)
  useStore.getState().setExplorerKeys(new Set([before.note.midi]), new Map([[before.note.midi, 'var(--roll-amber)']]))
}

// ── Something else wants the keyboard: the Tutor steps aside ─────────────────
useStore.subscribe((s, was) => {
  if (!tutorOpen()) return
  if ((s.playbackState === 'playing' && was.playbackState !== 'playing') || (s.chordExplorerOpen && !was.chordExplorerOpen)
    || (s.scaleExplorerOpen && !was.scaleExplorerOpen) || (s.noteEditorActive && !was.noteEditorActive)
    || (s.tapSession && !was.tapSession) || (s.presentationMode && !was.presentationMode)) closeTutor()
})
usePractice.subscribe((p, was) => { if (p.active && !was.active) closeTutor() })

// Another keyboard: a note it hasn't got is swapped for one it has. Unplugged:
// the round waits, and a key on its way is forgotten
useMidiSettings.subscribe((m, was) => {
  if (!tutorOpen() || (m.devices === was.devices && m.activeDevice === was.activeDevice && m.keyRanges === was.keyRanges && m.simRanges === was.simRanges)) return
  if (!keyboardConnected()) { if (keyTimer) clearTimeout(keyTimer); keyTimer = null; oneKey = new OneKey(); return }
  const { round, choices } = useTutor.getState()
  if (round.state !== 'ask' || (round.note && pool(choices).some(n => noteId(n) === noteId(round.note!)))) return
  useStore.getState().clearExplorerKeys()
  useTutor.setState({ round: { ...round, note: pick(null), slipped: false, shown: false, pressed: null, chord: false } })
})
