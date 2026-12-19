import { RotateCcw, Wrench, Volume2, Files, Music, BookOpen, Music2, Columns3, Palette, KeyboardMusic, PenLine, Languages, MidiPort, UsersRoundCollaboration, type LucideIcon } from 'lucide-react'
import type { SettingsGroupId } from '../../types'

// Same icons the drawer's group headings have always used
export const GROUP_ICONS: Record<SettingsGroupId, LucideIcon> = {
  'audio': Volume2, 'midi-files-library': Files, 'playback-editing': Music, 'practice': BookOpen, 'editing': PenLine,
  'notation': Music2, 'keyboard': KeyboardMusic, 'piano-roll': Columns3, 'appearance': Palette, 'midi': MidiPort, 'language': Languages, 'community': UsersRoundCollaboration, 'reset': RotateCcw, 'devtools': Wrench,
}
