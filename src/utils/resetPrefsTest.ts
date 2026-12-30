import { resetSettings, resetLibrary, libraryParts, SONG_KEYS, FRESH_TOURS } from './resetPrefs'

export function runResetPrefsTest(): number {
  console.group('[resetPrefs] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

  const prefs = {
    libraryFolder: 'D:/Songs', libraryTags: [{ id: 1 }], songTags: { a: [1] }, pinnedTags: [1], libraryFavourites: ['a'],
    hiddenLibraryFiles: ['b'], libraryTrustIndex: {}, lyricsIndex: {}, tempoCorrections: { k: 1 }, tempoTrustCache: {}, tempoWarningDismissed: ['k'],
    queuePaths: ['a'], queueIndex: 0, queueViews: { playback: 'lessons', practice: 'prepare' },
    appZoom: 120, language: 'sl', practiceChoices: { way: 'practise' }, audioEngine: 'native', tours: { firstLaunch: true, firstSong: true, practice: true },
    whatsNewSeen: '2.0',
    midiSettings: { latencyOffset: 12, keyRanges: { kb: { lo: 21, hi: 108 } }, seenDevices: ['kb'], lastDevice: 'kb', rangeAsked: ['kb'], keyLights: {} },
  }

  // Reset settings: your work stays, every option goes, tours show again
  const s = resetSettings(prefs, { keyboards: false })
  check(SONG_KEYS.every(k => eq((s as any)[k], (prefs as any)[k])), 'library, tags, favourites, hidden songs, tempos and playlist stay')
  check(!('appZoom' in s) && !('language' in s) && !('practiceChoices' in s) && !('audioEngine' in s) && !('queueViews' in s), 'options go back to how they start')
  check(eq(s.tours, FRESH_TOURS), 'the first-start tours show again')
  check(!SONG_KEYS.includes('whatsNewSeen') && s.whatsNewSeen === '2.0', "the what's-new mark stays: Reset settings never brings the card back")
  check(eq(s.midiSettings, { seenDevices: ['kb'], lastDevice: 'kb', keyRanges: { kb: { lo: 21, hi: 108 } }, rangeAsked: ['kb'], keyLights: {} }),
    'measured keyboards stay, the keyboard options go')
  const k = resetSettings(prefs, { keyboards: true })
  check(!('midiSettings' in k) && k.whatsNewSeen === '2.0', "with keyboards ticked: Orfeo meets every keyboard anew, the what's-new mark still stays")
  check(eq(resetSettings({}, { keyboards: false }), { tours: FRESH_TOURS }), 'nothing saved: a new install')

  // Reset Library: only the parts chosen
  const f = resetLibrary(prefs, ['folder'])
  check(!('libraryFolder' in f) && !('hiddenLibraryFiles' in f) && !('lyricsIndex' in f), 'folder: forgets the Library')
  check(eq(f.libraryTags, prefs.libraryTags) && eq(f.queuePaths, prefs.queuePaths) && f.appZoom === 120, 'folder: tags, playlist and settings stay')
  const all = resetLibrary(prefs, libraryParts(['folder', 'marks', 'playlist', 'tempos', 'practice']))
  check(SONG_KEYS.every(k => !(k in all)), 'everything: every song key gone')
  check(all.appZoom === 120 && eq(all.midiSettings, prefs.midiSettings) && eq(all.tours, prefs.tours), 'everything: settings stay')
  check(eq(libraryParts(['playlist', 'nonsense', 'folder']), ['folder', 'playlist']) && eq(libraryParts('x'), []), 'parts checked')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
