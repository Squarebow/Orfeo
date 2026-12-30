// ── Starting over (6. 12. 2026, the user) ───────────────────────────────────
// Reset settings (Settings › Reset, for everyone): every option back to how a
// new install starts, the first-start tours shown again. What you made with
// your songs stays: the Library folder, tags, favourites, hidden songs, tapped
// tempos, the playlist (and practice history, kept in its own folder). The
// keyboards Orfeo has measured stay unless you tick them too.
//
// Reset Library (Dev Tools only): forgets the Library and what's tied to it,
// part by part, so a test can start from picking a folder and the first read.
// Neither ever touches a song file on disk.
//
// Every key Orfeo saves is a setting unless it's listed here: a new key that
// holds your own work must be added to SONG_KEYS, or Reset settings wipes it.

type Prefs = Record<string, unknown>

/** What Reset Library can forget, part by part (Dev Tools) */
export type LibraryPart = 'folder' | 'marks' | 'playlist' | 'tempos' | 'practice'
export const LIBRARY_PARTS: LibraryPart[] = ['folder', 'marks', 'playlist', 'tempos', 'practice']

/** The saved keys of each part (practice history is a folder, not keys) */
export const PART_KEYS: Record<LibraryPart, string[]> = {
  folder: ['libraryFolder', 'hiddenLibraryFiles', 'libraryTrustIndex', 'lyricsIndex', 'importsKept'],
  marks: ['libraryTags', 'songTags', 'pinnedTags', 'libraryFavourites'],
  playlist: ['queuePaths', 'queueIndex'],
  tempos: ['tempoCorrections', 'tempoTrustCache', 'tempoWarningDismissed'],
  practice: ['handsHeard', 'lessonNoticeSeen'],
}

/** The files beside the settings each part forgets (userData-relative) */
export const PART_FILES: Record<LibraryPart, string[]> = {
  folder: ['hand-reads.json', 'library-keys.json'],
  marks: ['orfeo-file-log.json'],
  playlist: [],
  tempos: [],
  practice: ['practice'],
}

/** Everything Reset settings keeps: your work with the songs */
export const SONG_KEYS: string[] = LIBRARY_PARTS.flatMap(p => PART_KEYS[p])

/** The keyboards Orfeo has met and measured, inside midiSettings (store/midiSettings.ts resetPrefs keeps the same) */
export const KEYBOARD_FIELDS = ['seenDevices', 'lastDevice', 'keyRanges', 'rangeAsked', 'keyLights']

/** A new install's tours: all still to show (utils/tours.ts) */
export const FRESH_TOURS = { firstLaunch: false, firstSong: false, practice: false }

/** The settings file after Reset settings */
export function resetSettings(prefs: Prefs, opts: { keyboards: boolean }): Prefs {
  const out: Prefs = {}
  for (const k of SONG_KEYS) if (k in prefs) out[k] = prefs[k]
  // keep the what's-new mark so Reset settings never brings the card back
  if ('whatsNewSeen' in prefs) out.whatsNewSeen = prefs.whatsNewSeen
  const midi = prefs.midiSettings
  if (!opts.keyboards && midi && typeof midi === 'object' && !Array.isArray(midi)) {
    const kept: Prefs = {}
    for (const f of KEYBOARD_FIELDS) if (f in (midi as Prefs)) kept[f] = (midi as Prefs)[f]
    if (Object.keys(kept).length) out.midiSettings = kept
  }
  out.tours = { ...FRESH_TOURS }
  return out
}

/** The settings file after Reset Library, for the parts chosen */
export function resetLibrary(prefs: Prefs, parts: LibraryPart[]): Prefs {
  const drop = new Set(parts.flatMap(p => PART_KEYS[p] ?? []))
  const out: Prefs = {}
  for (const [k, v] of Object.entries(prefs)) if (!drop.has(k)) out[k] = v
  return out
}

/** The parts asked for, checked */
export function libraryParts(asked: unknown): LibraryPart[] {
  return Array.isArray(asked) ? LIBRARY_PARTS.filter(p => asked.includes(p)) : []
}
