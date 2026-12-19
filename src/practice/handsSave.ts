import type { Midi } from '@tonejs/midi'
import { useStore } from '../store'
import { editableCopyToBuffer, midiToEditableCopy, copyHandTagsOntoEditBuffer } from '../utils/noteEditorCommands'
import { restoreLeadForSave } from '../utils/smfLead'
import { buildHandExportHint, setHandsUnchecked, setHandsApproved } from '../utils/handMetadata'
import { fingerMeta, isFingerMeta } from '../utils/fingering'
import { parseMidiBuffer } from '../utils/midiParser'
import { songKey } from '../utils/songIdentity'
import { carryCorrection } from '../utils/tempoCorrection'
import { detectKeyFromTracks, parseKeySignature } from '../utils/keyDetection'
import { keepUnsavedAround } from '../utils/sessionSave'
import { NES } from '../utils/noteEditorState'
import { placesFor, setPlaces } from './handPlaces'
import { PRACTICE_PREP_VISIBLE } from '../utils/practiceReadiness'
import { pianoSet, guessAcrossPiano, guessHands, reshapePianoToHands } from './pianoSet'
import { isChopped, joinChopped } from '../utils/choppedNotes'

// ── Saving an edited copy of the song ────────────────────────────────────────
// The Note Editor's save, and Prepare for practice's split (which needs no
// Note Editor open): the piano reshaped into its two hand tracks, the hands
// and fingering kept in the file, the song saved and opened again.
//
// The hands' mark (utils/handMetadata.ts): a split Orfeo makes is marked
// "not checked yet"; Approve takes the mark out; any other save keeps it.

/** The piano tracks of the set `track` belongs to (practice/pianoSet.ts) */
export function pianoIndexes(track: number): number[] {
  const s = useStore.getState()
  return pianoSet(s.tracks, track).filter(i => s.tracks.find(t => t.index === i && t.group === 'piano'))
}

export interface CopySave {
  editMidi: Midi
  /** the piano tracks to save as a Left Hand and a Right Hand track (none: leave the tracks as they are) */
  piano: number[]
  /** the notes changed (a new version), apart from any split */
  changesMusic: boolean
  /** the hands are approved: the "not checked yet" mark comes out */
  approve?: boolean
  summary?: string
  /** save into the open file even when the piano is reshaped: the Lesson
   *  arranger's step 1 already made this run's new version (one per run) */
  keepVersion?: boolean
  /** Edit the lesson: the song's tempo and key saved in the same version (utils/tempoKeySave.ts) */
  tempoKey?: { bpmRatio: number; transposeSemitones: number; finalKey?: { semitone: number; isMinor: boolean } } | null
}

/** Saves the copy and opens the saved song. False when it didn't save. */
export async function saveEditedCopy({ editMidi, piano, changesMusic, approve = false, summary, keepVersion = false, tempoKey = null }: CopySave): Promise<boolean> {
  const sourcePath = (useStore.getState().midi as any)?._filePath as string | undefined
  if (!sourcePath) return false

  // The piano saved as two tracks, Left Hand and Right Hand, every note on
  // its hand's track. The first time this splits a track or turns two parts
  // into the hands, it's a new version, and Orfeo's hands wait for approval.
  const reshaped = piano.length > 0 && PRACTICE_PREP_VISIBLE ? reshapePianoToHands(editMidi, piano) : false
  let meta: any[] = ((editMidi.header as any).meta ?? []).filter(
    (m: any) => !(typeof m.text === 'string' && m.text.startsWith('ORFEO_HAND_MAP:')) && !isFingerMeta(m.text)
  )
  // a new split is Orfeo's guess again; Approve is what makes it a lesson
  if (reshaped) { meta = setHandsUnchecked(meta, true); meta = setHandsApproved(meta, false) }
  if (approve) { meta = setHandsUnchecked(meta, false); meta = setHandsApproved(meta, true) }
  ;(editMidi.header as any).meta = meta
  // the hands, kept in the file: a name for a one-hand track, a map for a
  // mixed one. (track as any).index is the compacted (non-empty tracks only)
  // index midiToEditableCopy() stamps, which is what the reload matches on.
  editMidi.tracks.forEach(track => {
    if (!track.notes.some((n: any) => n.hand !== undefined)) return
    const hint = buildHandExportHint((track as any).index, track.name, track.notes as any)
    track.name = hint.name
    if (hint.meta) (editMidi.header as any).meta.push(hint.meta)
  })
  // the fingering, kept in the file the same way (utils/fingering.ts)
  editMidi.tracks.forEach(track => {
    const fm = fingerMeta((track as any).index, track.notes as any)
    if (fm) (editMidi.header as any).meta.push(fm)
  })

  // A song opened with its empty bars skipped is saved with them put back:
  // the switch never changes a song on disk (utils/prepareSong.ts)
  const open = useStore.getState().midi
  const lead = open?._leadTick ?? 0
  const buf = editableCopyToBuffer(lead > 0 && open?._origRaw ? restoreLeadForSave(editMidi, open._origRaw, lead) : editMidi)
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])

  // only hands assigned or confirmed: saved into the same edit file (orfeoVersioning.ts)
  const newVersion = !keepVersion && (reshaped || changesMusic || !!tempoKey)
  const result = await window.electronAPI.saveNoteEditor({
    filePath: sourcePath, base64: btoa(binary), summary, newVersion,
    bpmRatio: tempoKey?.bpmRatio, transposeSemitones: tempoKey?.transposeSemitones, finalKey: tempoKey?.finalKey,
  })
  if (!result.ok) return false
  if (result.filePath) useStore.getState().notifyLibrarySaved(result.filePath)
  // a new version takes the song's place in the playlist (6. 12., the user: one
  // playlist; a song you prepare moves from To prepare to Lessons, no duplicate)
  if (result.filePath) useStore.getState().queueReplace(sourcePath, result.filePath)

  if (result.base64 && result.fileName && result.filePath) {
    const b = atob(result.base64)
    const arr = new Uint8Array(b.length)
    for (let i = 0; i < b.length; i++) arr[i] = b.charCodeAt(i)
    const parsed = parseMidiBuffer(arr.buffer, result.fileName, result.filePath)
    // keep the song's tap-tempo correction on the saved version (timing unchanged)
    const moved = carryCorrection(useStore.getState().tempoCorrections, useStore.getState().songKey, songKey(arr.buffer), 1 / (tempoKey?.bpmRatio ?? 1))
    if (moved) useStore.setState({ tempoCorrections: moved })
    // the places checked in the Lesson arranger go along too, as long as it's
    // the same two hands at the same speed (practice/handPlaces.ts)
    if (!reshaped && !tempoKey) carryPlaces(useStore.getState().songKey, songKey(arr.buffer))
    useStore.getState().setMidi(parsed)
    if (reshaped) freshEditCopy()
    const raw = parsed as any
    if (raw._keySignature != null) useStore.getState().setDetectedKey(parseKeySignature(raw._keySignature.key, raw._keySignature.scale))
    else useStore.getState().setDetectedKey(detectKeyFromTracks(parsed.tracks))
  }
  return true
}

/** The places checked so far, and those still to check, follow the song to the version just saved */
function carryPlaces(from: string | null, to: string): void {
  if (!from || from === to) return
  const list = placesFor(from)
  if (list) setPlaces(to, list)
  const s = useStore.getState()
  if (s.handsHeard[from]?.length) s.setHandsHeard(to, s.handsHeard[from])
}

/** The Note Editor stays open on a song whose piano was just split: its copy is
 *  read again from the saved song, with the two new hand tracks as they are
 *  there. Undo starts over, as after Reset. */
function freshEditCopy(): void {
  const s = useStore.getState()
  const raw = ((s.midi as any)?._unmovedRaw ?? (s.midi as any)?._raw) as ArrayBuffer | undefined
  if (!s.noteEditorActive || !NES.editMidi || !raw) return
  NES.editMidi = midiToEditableCopy(raw)
  copyHandTagsOntoEditBuffer(s.midi, NES.editMidi)
  NES.history.clear()
  NES.newNotes.clear()
  NES.editedNotes.clear()
  NES.needsFlatRebuild = true
}

/** Prepare for practice, step one: the piano (one track with both hands, or
 *  two parts that aren't the hands) becomes a Left Hand and a Right Hand
 *  track at once, Orfeo's guess, saved as a new version marked "not checked
 *  yet". Checking and approving come next (3. 12., the user: split first,
 *  then check, never a lesson before you approve). */
export async function splitPianoNow(track: number, o: { keepVersion?: boolean; asWritten?: boolean } = {}): Promise<boolean> {
  const s = useStore.getState()
  const raw = ((s.midi as any)?._unmovedRaw ?? (s.midi as any)?._raw) as ArrayBuffer | undefined   // as written, never the practice-only moved notes
  const piano = pianoIndexes(track)
  if (!raw || piano.length === 0) return false
  // two parts, or one track whose notes are all one hand (named for a hand by
  // the file): Orfeo's guess at the hands across the whole piano comes first
  // (guessHandsAcross leaves a track that already has both hands as it is)
  // The tracks keep their places (the right hand is added at the end), so
  // your unsaved Mixer and track changes are put back on the saved song.
  guessAcrossPiano(piano)
  return keepUnsavedAround(async () => {
    const now = useStore.getState().midi
    const edit = midiToEditableCopy(raw)
    copyHandTagsOntoEditBuffer(now, edit)
    // long notes chopped into short ones become held notes first, part by part,
    // and the hands are worked out again from the notes as they'll be played
    const parts = edit.tracks.filter(x => piano.includes((x as any).index))
    const chopped = o.asWritten ? [] : parts.filter(x => isChopped(x.notes))
    if (chopped.length) {
      for (const x of chopped) joinChopped(x.notes)
      const st = useStore.getState()
      guessHands(parts.flatMap(x => x.notes) as any[], { rhMaxFingers: st.rhMaxFingers, lhMaxFingers: st.lhMaxFingers })
    }
    return saveEditedCopy({ editMidi: edit, piano, changesMusic: true, keepVersion: o.keepVersion, summary: 'Split the piano into a left-hand and a right-hand track' })
  }, new Set(['notes']))
}

// Approve: the next save takes the "not checked yet" mark out. Set by the
// Note Editor's Approve button just before it saves.
let approving = false
export function approveOnNextSave(): void { approving = true }
export function takeApproval(): boolean { const a = approving; approving = false; return a }

/** After a save that split the piano in the Note Editor: go straight on to
 *  checking the two new hand tracks (no trip back to the Playback Editor) */
export function continueToCheck(): void {
  setTimeout(async () => {
    const [{ currentSongPractice }, { startPracticePrep, passagesOf, goToPassage }, { rescorePiano }] =
      await Promise.all([import('./practiceMode'), import('../utils/handCheck'), import('./pianoSet')])
    const st = currentSongPractice()
    if (st?.state !== 'check' || !useStore.getState().noteEditorActive) return
    rescorePiano([st.left, st.right])
    startPracticePrep(st.left)
    if (passagesOf(st.left).length === 0) useStore.setState({ handCheckDone: true })
    else goToPassage(st.left, 0)
  }, 50)
}

/** The Lesson arranger's Approve: the two hand tracks as they are now (with
 *  every place you said is right), saved into the same version with the
 *  "not checked yet" mark taken out. The Note Editor's Approve, without it. */
export async function approveHands(left: number, right: number): Promise<boolean> {
  const s = useStore.getState()
  const raw = ((s.midi as any)?._unmovedRaw ?? (s.midi as any)?._raw) as ArrayBuffer | undefined
  if (!raw) return false
  return keepUnsavedAround(async () => {
    const edit = midiToEditableCopy(raw)
    copyHandTagsOntoEditBuffer(useStore.getState().midi, edit)
    return saveEditedCopy({ editMidi: edit, piano: [left, right], changesMusic: false, approve: true, summary: 'Approved the hands' })
  }, new Set(['notes']))
}
