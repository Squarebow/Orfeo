// ── The stores the tablet mirrors, and what stays on the computer ───────────
// Shared by both sides: the computer reads them to send, the tablet page
// (same modules, its own copies) writes what arrives into them, so the
// falling notes, keyboard and score draw exactly as on the computer.
import type { StoreApi } from 'zustand'
import { useStore } from '../store'
import { usePractice } from '../practice/practiceMode'
import { useReview } from '../practice/reviewState'
import { useKeyFingers } from '../practice/keyFingers'
import { useToPlay, useWaitPulse } from '../practice/practiceLights'
import { useWaiting, useListen } from '../practice/listen'
import { useFingerHints } from '../practice/fingerHints'
import { useSession } from '../practice/session'
import { useProgress } from '../components/Practice/PracticeProgress'
import type { StoreName } from './protocol'

export const MIRRORED: Record<StoreName, StoreApi<any>> = {
  main: useStore, practice: usePractice, review: useReview, keyFingers: useKeyFingers,
  toPlay: useToPlay, waitPulse: useWaitPulse, waiting: useWaiting, fingerHints: useFingerHints, listen: useListen,
  session: useSession, progress: useProgress,
}

/** Fields that belong to this computer alone or travel their own way. */
export const EXCLUDE: Record<StoreName, Set<string>> = {
  main: new Set([
    // their own way: the clock (remote/clock.ts) and the song
    'currentTime', 'midi',
    // this computer's layout and window
    'keyboardTopY', 'floatKeyboardH', 'settingsWindowFrame', 'libraryWidth', 'settingsGroupsCollapsed',
    // timed on this computer's own clock (performance.now())
    'countIn', 'tapSession',
    // the library and per-song records: big, and never drawn on the tablet
    'libraryFiles', 'libraryFavourites', 'hiddenLibraryFiles', 'showHiddenLibraryFiles', 'lastFolderOf', 'foldersWithUndo',
    'libraryFolder', 'libraryTrustIndex', 'libraryTags', 'songTags', 'pinnedTags', 'lyricsIndex', 'demoFiles',
    'handsHeard', 'tempoCorrections', 'tempoWarningDismissed', 'tempoTrustCache', 'queueViews', 'menuLanguages',
  ]),
  practice: new Set(), review: new Set(), keyFingers: new Set(), toPlay: new Set(),
  waitPulse: new Set(), waiting: new Set(), fingerHints: new Set(), listen: new Set(), session: new Set(), progress: new Set(),
}

/** Fields that light keys: sent at once, not with the next batch. */
export const LIVE_FIELDS = new Set(['activeKeys', 'midiHeldKeys', 'activeKeyColors'])

export const STORE_NAMES = Object.keys(MIRRORED) as StoreName[]
