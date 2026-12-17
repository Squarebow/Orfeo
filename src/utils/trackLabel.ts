import { t, tName } from './i18n'
import { nameHandFromSuffix } from './handMetadata'

// A track's name for showing: the instrument's name translates, a name from the
// file or typed by the user stays as written
export function trackLabel(track: { trackName?: string; gmName?: string } | undefined): string | undefined {
  if (!track) return undefined
  const name = track.trackName ?? track.gmName
  return name !== undefined && name === track.gmName ? tName(name) : name
}

/** The hand a piano track is for, in words ("Left hand"), when the label doesn't
 *  already say it: practice mode's hand, else the file's own track name
 *  ("Piano Left Hand", "Piano LH"). Two "Acoustic Grand Piano" rows then say
 *  which is which (5. 12. review: the hands weren't named anywhere). */
export function trackHandWords(track: { name?: string; trackName?: string; gmName?: string; practiceHand?: 'L' | 'R'; group?: string } | undefined): string | undefined {
  if (!track) return undefined
  // only a piano has hands: a marimba the file calls "Right Hand" stays a marimba (17. 12.)
  if (track.group !== undefined && track.group !== 'piano') return undefined
  const label = trackLabel(track) ?? ''
  if (nameHandFromSuffix(label)) return undefined
  const hand = track.practiceHand ?? (track.name ? nameHandFromSuffix(track.name) : null)
  return hand === 'L' ? t`Left hand` : hand === 'R' ? t`Right hand` : undefined
}
