import { useStore } from '../store'
import { openLessonEdit, cancelLessonEdit, useLessonEdit, lessonTempoKey } from './lessonEdit'

export function runLessonEditTest(): number {
  console.group('[lessonEdit] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const before = useStore.getState()
  const key = { semitone: 0, isMinor: false, transpose: 0 } as any
  useStore.setState({ midi: { tracks: [] } as any, bpm: 120, originalBpm: 120, detectedKey: key })

  openLessonEdit('library')
  check(useLessonEdit.getState().on, 'editing the lesson is on')
  check(useStore.getState().noteEditorActive, 'the Note Editor opens')
  useStore.setState({ bpm: 92, detectedKey: { ...key, transpose: 2 } })
  const tk = lessonTempoKey()
  check(!!tk && Math.abs(tk.bpmRatio - 92 / 120) < 1e-9 && tk.transposeSemitones === 2, `tempo and key go into the save ${JSON.stringify(tk)}`)
  cancelLessonEdit()
  check(useStore.getState().bpm === 120, `Cancel puts the tempo back ${useStore.getState().bpm}`)
  check(useStore.getState().detectedKey?.transpose === 0, 'Cancel puts the key back')
  check(!useLessonEdit.getState().on && !useStore.getState().noteEditorActive, 'Cancel closes the Note Editor')

  // opened at a tempo already changed for practice: Cancel goes back to that, not the file's
  useStore.setState({ bpm: 100 })
  openLessonEdit('library')
  useStore.setState({ bpm: 80 })
  cancelLessonEdit()
  check(useStore.getState().bpm === 100, 'Cancel goes back to the tempo it opened at')

  useStore.setState({ midi: before.midi, bpm: before.bpm, originalBpm: before.originalBpm, detectedKey: before.detectedKey, noteEditorActive: before.noteEditorActive })
  console.log(`  lessonEdit: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
