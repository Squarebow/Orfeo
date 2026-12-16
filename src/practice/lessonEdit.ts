// ── Edit the lesson ─────────────────────────────────────────────────────────
// A ready lesson opened in the Note & Lesson editor to change anything: notes,
// hands, fingering, and the song's tempo and key (its Lesson editor section,
// NoteEditor/LessonEditSection.tsx; on whenever the open song is a lesson). Save
// makes one new version that is still a lesson; Cancel puts back the notes,
// the tempo and the key as they were when editing began (7. 12., the Lesson
// arranger plan, step 3 · Ready).
import { create } from 'zustand'
import { useStore } from '../store'
import { NES } from '../utils/noteEditorState'
import { computeTempoKeyPayload } from '../utils/tempoKeySave'
import { awayFromPractice, backToPractice } from './editRoundTrip'

export type LessonEditFrom = 'arranger' | 'practice' | 'library'

interface LessonEditState { on: boolean; from: LessonEditFrom; bpm: number; transpose: number }
export const useLessonEdit = create<LessonEditState>(() => ({ on: false, from: 'arranger', bpm: 0, transpose: 0 }))

/** The open lesson in the Note Editor, with the tempo and key it has now kept for Cancel */
export function openLessonEdit(from: LessonEditFrom): void {
  const s = useStore.getState()
  if (!s.midi) return
  useLessonEdit.setState({ on: true, from, bpm: s.bpm, transpose: s.detectedKey?.transpose ?? 0 })
  // from the arranger: closing the Note Editor comes back to it, on Ready (arrangerHands.ts)
  if (s.midiEditorOpen) s.setMidiEditorOpen(false)
  if (from === 'arranger') useStore.getState().setLessonArranger({ back: true })
  if (!useStore.getState().noteEditorActive) useStore.getState().setNoteEditorActive(true)
}

/** The tempo and key saved with the lesson: the song's now against the file's own */
export function lessonTempoKey(): { bpmRatio: number; transposeSemitones: number; finalKey?: { semitone: number; isMinor: boolean }; summary: string } | null {
  return computeTempoKeyPayload()
}

/** The tempo or the key moved since editing the lesson began */
export function lessonChanged(): boolean {
  const l = useLessonEdit.getState()
  if (!l.on) return false
  const s = useStore.getState()
  return s.bpm !== l.bpm || (s.detectedKey?.transpose ?? 0) !== l.transpose
}

function close(): void {
  const from = useLessonEdit.getState().from
  useLessonEdit.setState({ on: false })
  // from practice mode: back there, at the bar you left (it closes the Note Editor itself)
  if (from === 'practice' && awayFromPractice()) { void backToPractice(); return }
  NES.reset()
  useStore.getState().setNoteEditorActive(false)
}

/** Saved as one new version, still a lesson (the Note Editor's own save, in lesson mode) */
export async function saveLessonEdit(): Promise<boolean> {
  const ok = !!(await NES.onSaveRequest?.())
  if (ok) close()
  return ok
}

/** Nothing saved: the notes, the tempo and the key as they were when editing began */
export function cancelLessonEdit(): void {
  const { bpm, transpose } = useLessonEdit.getState()
  const s = useStore.getState()
  useStore.setState({ bpm, ...(s.detectedKey ? { detectedKey: { ...s.detectedKey, transpose } } : {}) })
  close()
}

// the Note Editor closed some other way (its own X, Discard): editing the lesson ends too
useStore.subscribe((s, prev) => {
  if (prev.noteEditorActive && !s.noteEditorActive && useLessonEdit.getState().on) useLessonEdit.setState({ on: false })
})
