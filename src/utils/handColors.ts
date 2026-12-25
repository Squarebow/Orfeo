// ── Fixed LH/RH colors — always blue for left hand, pink for right hand,
// independent of any per-track palette color. ONE rule, the piano roll's:
// a track that's a genuine split output (every note the same hand) always
// renders in these colors; a mixed-hand track does while hand colours are on
// (Settings, or the Note Editor's hand reassigning) — otherwise it keeps its
// track color. The keys light exactly as the roll draws (the user's rule:
// keyboard colours always follow the piano roll, every instrument). PianoRoll
// draws with the same test (numeric colours); everything else calls this. ──
import type { Hand } from '../types'
import { PITCH_CLASS_COLORS } from './colors'
import { shownCss } from '../theme/noteShades'

export const HAND_LH_CSS = 'var(--hand-lh)'
export const HAND_RH_CSS = 'var(--hand-rh)'

// ── Notes coloured by their name (Settings › Appearance › Theme): the Starmap's
// colour per note. The hand travels along in the colour's name (never defined,
// so its fallback shows): the keyboard still finds the L / R for its letters. ──
export const nameHex = (sounding: number) => PITCH_CLASS_COLORS[((sounding % 12) + 12) % 12]
export const nameCss = (sounding: number, hand?: Hand) => `var(--by-name-${hand ?? 'none'}, ${shownCss(nameHex(sounding))})`
/** The hand a key's colour stands for, if it shows one */
export function handOfColour(css: string | null): Hand | null {
  if (!css) return null
  if (css === HAND_LH_CSS || css.startsWith('var(--by-name-L')) return 'L'
  return css === HAND_RH_CSS || css.startsWith('var(--by-name-R') ? 'R' : null
}

export function isHomogeneousHandTrack(notes: { hand?: Hand }[]): boolean {
  if (notes.length === 0) return false
  let seen: Hand | null = null
  for (const n of notes) {
    if (!n.hand) return false
    if (seen === null) seen = n.hand
    else if (seen !== n.hand) return false
  }
  return true
}

/** The colour that stands for a whole track (Tracks panel, Mixer): the one its
 *  notes have on the roll. A left- or right-hand track shows its hand's colour,
 *  any other its own */
export function trackColorAsDrawn(color: string, notes: { hand?: Hand }[] | undefined, hands = { lh: HAND_LH_CSS, rh: HAND_RH_CSS }): string {
  if (!notes?.length || !isHomogeneousHandTrack(notes)) return shownCss(color)
  return notes[0].hand === 'L' ? hands.lh : hands.rh
}

export function resolveHandAwareColor(
  note: { hand?: Hand },
  defaultColor: string,
  opts: { homogeneousTrack: boolean; handColoring: boolean },
): string {
  if (!note.hand) return defaultColor
  if (opts.homogeneousTrack || opts.handColoring) {
    return note.hand === 'L' ? HAND_LH_CSS : HAND_RH_CSS
  }
  return defaultColor
}

// Practice mode: your part shows the hand it asks you to play (25. 11.). A
// part that holds both hands (a one-track piano tried as it is) shows each
// note's own hand, as the keys light it: the roll and the keyboard never
// disagree (3. 12., the user saw all blue falling notes over pink and blue keys).
export function practicePartHand(partHand: Hand | undefined, note: { hand?: Hand }, oneHandTrack: boolean): Hand | undefined {
  if (!partHand) return undefined
  return oneHandTrack || !note.hand ? partHand : note.hand
}
