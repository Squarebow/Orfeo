// The three Spotlight levels in words. Functions, not constants, so the
// language can change while the app runs. Pure: no store.
import { t } from '../utils/i18n'

export const levelName = (n: number): string =>
  n === 2 ? t`Maestro` : n === 3 ? t`Virtuoso` : t`Apprentice`

export const levelMood = (n: number): string =>
  n === 2 ? t`Interpretation` : n === 3 ? t`Performance` : t`Rehearsal`

export const levelTip = (n: number): string =>
  n === 2 ? t`The music is yours now: no metronome, and at most 20 % slower than the song.`
    : n === 3 ? t`As on stage: the song's own tempo, and nothing to help you.`
      : t`Like a rehearsal: any tempo you like, with the metronome if you want it.`
