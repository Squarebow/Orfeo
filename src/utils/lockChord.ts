import { useStore } from '../store'
import { foldIntoRange } from './keyLayout'
import { targetRange, foldRange } from './keyView'

/** Show a chord on the keyboard and open its window (LockedChordModal opens by
 *  itself as soon as keys are locked). `notes`: the voicing; outside keys are
 *  left out, or moved in by octaves on a portable keyboard. Amber: a chord
 *  being studied is a tool, never in the song's own colours */
export function lockChord(notes: number[], name: string, inversion: number): void {
  const s = useStore.getState()
  const range = { keyboardSize: s.keyboardSize, keyboardOctave: s.keyboardOctave }
  const { min, max } = targetRange(range)
  const keys = foldRange(range)
    ? [...new Set(notes.map(m => foldIntoRange(m, min, max)))]
    : notes.filter(m => m >= min && m <= max)
  if (!keys.length) return
  s.setLockedKeys(new Set(keys), new Map(keys.map(m => [m, 'var(--lock-chord-color)'])))
  s.setOriginalLockedChordName(name)
  s.setLockedInversionCount(inversion)
  s.setLockedChordNoteCount(new Set(keys.map(m => m % 12)).size)
}
