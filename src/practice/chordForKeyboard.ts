import { useStore } from '../store'
import { buildCompactVoicing, detectChordWithInversion, inversionForKnownChord, localizeChord } from '../utils/chordDetection'
import { targetRange } from '../utils/keyView'
import { songChordEventAt, useToPlay } from './practiceLights'

// ── The footer's chord, as keys to show on the keyboard ──────────────────────
// Right-click › Show on keyboard in practice mode: the chord you see named,
// never another one, ready to go through its inversions.

export interface ShownChord { notes: number[]; name: string; inversion: number }

/** The voicing to show for a chord already named: your part's own notes when
 *  they are that chord over its bass (three different notes or more, all of them
 *  its own), else one clean position of it over the bass its name says */
export function voicingOf(tones: number[], bass: number, part: number[], compact: () => number[]): number[] {
  const pcs = new Set(part.map(m => m % 12))
  const own = pcs.size >= 3 && [...pcs].every(p => tones.includes(p)) && Math.min(...part) % 12 === bass
  return own ? [...part].sort((x, y) => x - y) : compact()
}

export function chordForKeyboard(which: 'toPlay' | 'youPlay'): ShownChord | null {
  const s = useStore.getState()
  const named = (notes: number[]): ShownChord | null => {
    const info = new Set(notes.map(m => m % 12)).size >= 2 ? detectChordWithInversion(new Set(notes)) : null
    if (!info) return null
    return { notes, name: localizeChord(info.name, s.noteNaming, s.accidentals, s.chordNamingStyle) ?? info.name, inversion: info.ordinal ? Number(info.ordinal) : 0 }
  }
  if (which === 'youPlay') return named([...s.midiHeldKeys])
  const part = useToPlay.getState().notes
  if (s.toPlayShows === 'notes') return named(part)
  const ev = songChordEventAt(s.currentTime), ch = ev?.structured
  if (!ev || !ch) return null
  const range = targetRange({ keyboardSize: s.keyboardSize, keyboardOctave: s.keyboardOctave })
  const bass = ev.realMidi.length ? Math.min(...ev.realMidi) % 12 : ch.rootPitchClass
  const clean = buildCompactVoicing(ch.rootPitchClass, ch.intervals, bass, range)
  const notes = voicingOf(clean.map(m => m % 12), bass, part, () => clean)
  if (!notes.length) return null
  const inv = inversionForKnownChord(ch.rootPitchClass, ch.intervals, Math.min(...notes) % 12)
  return { notes, name: localizeChord(ch.rawRootName, s.noteNaming, s.accidentals, s.chordNamingStyle) ?? ch.rawRootName, inversion: inv.ordinal ? Number(inv.ordinal) : 0 }
}
