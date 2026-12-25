// ── A key light's colour, decided the moment the key lights ──────────────────
// Every engine schedules its key lights ahead of time, but the hand colours can
// change while a song plays. Resolved at schedule time, the keyboard kept the
// colours from when Play was pressed until the next pause, while the piano roll
// (which asks on every frame) followed the toggle at once. So the engines call
// this from inside the light's own timer.
import { useStore } from '../store'
import { NES } from '../utils/noteEditorState'
import { resolveHandAwareColor, practicePartHand, nameCss, HAND_LH_CSS, HAND_RH_CSS } from '../utils/handColors'
import { handColouredTracks } from '../utils/handColouredTracks'
import { shownCss } from '../theme/noteShades'
import type { Hand } from '../types'

// `sounding`: the key it plays, when the note's own pitch already has the key change in it
export function liveHandColor(note: { hand?: Hand; trackIndex?: number; midi?: number }, defaultColor: string, homogeneousTrack: boolean, sounding?: number): string {
  const { midi, tracks, noteEditorActive, practiceActive, noteColourBy, detectedKey } = useStore.getState()
  // practice mode: your part is always in the hand colours, as the roll draws it
  // (20. 12.: a song with four pianos lit some keys in its tracks' own colours)
  const ts = practiceActive && note.trackIndex !== undefined ? tracks.find(t => t.index === note.trackIndex) : undefined
  const part = practicePartHand(ts?.practicePart ? ts.practiceHand : undefined, note, homogeneousTrack)
  if (part) return part === 'L' ? HAND_LH_CSS : HAND_RH_CSS
  const key = sounding ?? (note.midi === undefined ? undefined : note.midi + (detectedKey?.transpose ?? 0))
  if (noteColourBy === 'name' && !practiceActive && key !== undefined) return nameCss(key, note.hand)
  return resolveHandAwareColor(note, shownCss(defaultColor), {
    homogeneousTrack,
    // the piano you'd play shows its hands (handColouredTracks.ts); the Note
    // Editor's own Hand toggle adds the track being edited (the roll's same test)
    handColoring: (note.trackIndex !== undefined && handColouredTracks(midi, tracks).has(note.trackIndex))
      || (noteEditorActive && NES.reassignHandsMode),
  })
}
