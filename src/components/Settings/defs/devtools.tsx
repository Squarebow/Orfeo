import { Palette, Hand, Combine, KeyboardMusic, Music2, TriangleAlert, ListOrdered, MicVocal, MousePointerClick, Heart, Ruler, Lightbulb, Languages, Keyboard, UserRound, Ear, History, Music, FolderSync, Scissors, Share2, TabletSmartphone, Scaling, Timer, Megaphone } from 'lucide-react'
import { PracticeKeysPanel, PianistPanel, ListenTestPanel, PracticeHistoryPanel, ScoreTestPanel, HandReadingPanel, ArrangerPanel, LessonArrangerPanel, TabletTestPanel } from './practice'
import type { SettingDef } from '../types'
import { SimulatorPanel, KeyRangeTestPanel, KeyLightsTestPanel } from './midi'
import { ExplorersHearPreview, UnsavedWarningPreview, FixTimingTestPanel } from './playback'
import { QueueTestPanel, LyricsTestPanel, OpenWithTestPanel, MovedSongsTestPanel } from './library'
import { TranslationsTestPanel } from './language'
import { SupportNotePreview, WhatsNewTestPanel, ThemePreviewPanel, WindowFitPanel } from './appearance'
import { ResetLibraryPanel, FreshWindowPanel, RESET_DEV_ICONS } from './reset'
import { ChoppedNotesPanel } from './pianoRoll'
import { ShareHandsPanel } from './community'

// ── Dev Tools — every "test builds only" tool in one group, shown only in dev
// mode (simAvailable: npm run dev, test builds, Ctrl+Alt+Shift+D). Each tool is
// still its own panel from the group it tests; to be sorted into tabs later. ──
export const DEVTOOLS_DEFS: SettingDef[] = [
  { id: 'devKeyboard', icon: KeyboardMusic, kind: 'choice', Control: SimulatorPanel },
  { id: 'devKeyRange', icon: Ruler, kind: 'choice', Control: KeyRangeTestPanel },
  { id: 'devKeyLights', icon: Lightbulb, kind: 'choice', Control: KeyLightsTestPanel },
  { id: 'devPracticeKeys', icon: Keyboard, kind: 'choice', Control: PracticeKeysPanel },
  { id: 'devPianist', icon: UserRound, kind: 'choice', Control: PianistPanel },
  { id: 'devListen', icon: Ear, kind: 'choice', Control: ListenTestPanel },
  { id: 'devPracticeHistory', icon: History, kind: 'choice', Control: PracticeHistoryPanel },
  { id: 'devScore', icon: Music, kind: 'choice', Control: ScoreTestPanel },
  { id: 'devHands', icon: Hand, kind: 'choice', Control: HandReadingPanel },
  { id: 'devShareHands', icon: Share2, kind: 'choice', Control: ShareHandsPanel },
  { id: 'devArranger', icon: Combine, kind: 'choice', Control: ArrangerPanel },
  { id: 'devTablet', icon: TabletSmartphone, kind: 'choice', Control: TabletTestPanel },
  { id: 'devLessonArranger', icon: Combine, kind: 'choice', Control: LessonArrangerPanel },
  { id: 'devFixTiming', icon: Timer, kind: 'choice', Control: FixTimingTestPanel },
  { id: 'devExplorers', icon: Music2, kind: 'choice', Control: ExplorersHearPreview },
  { id: 'devClosingWarning', icon: TriangleAlert, kind: 'choice', Control: UnsavedWarningPreview },
  { id: 'devQueue', icon: ListOrdered, kind: 'choice', Control: QueueTestPanel },
  { id: 'devLyrics', icon: MicVocal, kind: 'choice', Control: LyricsTestPanel },
  { id: 'devMovedSongs', icon: FolderSync, kind: 'choice', Control: MovedSongsTestPanel },
  { id: 'devChoppedNotes', icon: Scissors, kind: 'choice', Control: ChoppedNotesPanel },
  { id: 'devOpenWith', icon: MousePointerClick, kind: 'choice', Control: OpenWithTestPanel },
  { id: 'devTranslations', icon: Languages, kind: 'choice', Control: TranslationsTestPanel },
  { id: 'devSupportNote', icon: Heart, kind: 'choice', Control: SupportNotePreview },
  { id: 'devWhatsNew', icon: Megaphone, kind: 'choice', Control: WhatsNewTestPanel },
  { id: 'devTheme', icon: Palette, kind: 'choice', Control: ThemePreviewPanel },
  { id: 'devWindowFit', icon: Scaling, kind: 'choice', Control: WindowFitPanel },
  { id: 'devFreshWindow', icon: RESET_DEV_ICONS.fresh, kind: 'choice', Control: FreshWindowPanel },
  { id: 'devReset', icon: RESET_DEV_ICONS.library, kind: 'choice', Control: ResetLibraryPanel },
]
