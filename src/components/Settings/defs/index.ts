import type { SettingId } from '../catalog'
import type { SettingDef } from '../types'
import { AUDIO_DEFS } from './audio'
import { LIBRARY_DEFS } from './library'
import { PLAYBACK_DEFS } from './playback'
import { PRACTICE_DEFS } from './practice'
import { NOTATION_DEFS } from './notation'
import { KEYBOARD_DEFS } from './keyboard'
import { PIANO_ROLL_DEFS } from './pianoRoll'
import { APPEARANCE_DEFS } from './appearance'
import { MIDI_DEFS } from './midi'
import { LANGUAGE_DEFS } from './language'
import { COMMUNITY_DEFS } from './community'
import { DEVTOOLS_DEFS } from './devtools'
import { RESET_DEFS } from './reset'
import { SCORE_DEFS } from './score'

export const DEFS = Object.fromEntries(
  [...AUDIO_DEFS, ...LIBRARY_DEFS, ...PLAYBACK_DEFS, ...PRACTICE_DEFS, ...NOTATION_DEFS, ...KEYBOARD_DEFS, ...PIANO_ROLL_DEFS, ...APPEARANCE_DEFS, ...MIDI_DEFS, ...LANGUAGE_DEFS, ...COMMUNITY_DEFS, ...RESET_DEFS, ...DEVTOOLS_DEFS, ...SCORE_DEFS]
    .map(d => [d.id, d]),
) as Record<SettingId, SettingDef>
