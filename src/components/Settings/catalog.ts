import { t } from '../../utils/i18n'
import type { SettingsGroupId } from '../../types'

// ── Every setting's words, once. The Settings window shows `description`;
// Setup (the drawer) shows `summary` under each name; search reads name + description +
// keywords. Controls live in defs/*.tsx, keyed by the same ids. A summary or
// description may mark **bold** words (SettingCard.tsx richText). ─────────

// `tabs`: a big group can split its cards into tabs in the Settings window
// (two cards across instead of three, so each has room). Search ignores tabs.
export interface GroupTab {
  name: string
  ids: SettingId[]
  key?: string              // to open the window on this tab (openSettingsWindow(group, key))
  devOnly?: boolean         // shown in dev mode and test builds only (practice mode until 2.0)
  columns?: 2 | 3           // cards across (default 2); 3 = one row of equal-height cards
  wide?: SettingId[]        // full-width cards under the others
  stack?: SettingId[][]     // explicit columns, top to bottom; every column ends at the same line
  aside?: string            // id of a small live readout at the right of the tab row (defs/midi.tsx TAB_ASIDES)
}
// `stack`: explicit columns for an untabbed group (top to bottom); every column ends at the same line
// `looseFirst`: with `stack`, the first column grows on its own when its card opens up
// `wide`: full-width cards under the others (as on a tab)
export interface GroupInfo { id: SettingsGroupId; name: string; intro: string; manualUrl: string; tabs?: GroupTab[]; stack?: SettingId[][]; looseFirst?: boolean; wide?: SettingId[] }

export type SettingId =
  | 'soundEngine' | 'soundFonts' | 'autoLevel' | 'exportAudio'
  | 'showDemo' | 'chordTranscription' | 'openWith' | 'showLyrics' | 'tags' | 'practiceQueue'
  | 'noteEditor' | 'unsavedWarning' | 'saveTrackChanges' | 'tapTempo' | 'tempoWarnings' | 'countIn' | 'skipEmptyBars' | 'maxFingers' | 'loopRegion' | 'focusMode'
  | 'scoreWriting' | 'scoreChords' | 'scoreTriplets' | 'scoreSwing' | 'scoreVoices' | 'scorePedal'
  | 'practiceMode' | 'practiceSummary' | 'shareHands' | 'practicePlaybar' | 'practiceFingering' | 'scoreFingering' | 'fingerHints' | 'handsApart' | 'octaveIn' | 'handSize' | 'toPlayShows' | 'stepThrough' | 'chordPrompter' | 'closePanels' | 'handTags' | 'trackVu'
  | 'displaySystem' | 'accidentals' | 'chordTracking' | 'chordReading' | 'chordNaming'
  | 'keyRange' | 'portableKeyboards' | 'showOctaves' | 'showNoteNames' | 'reflectPianoRoll' | 'preciseScrubTime' | 'explorerPause' | 'mutedOnRoll' | 'tempoDisplay'
  | 'rollZoom' | 'barNumbers' | 'playbar' | 'visualEffects'
  | 'theme' | 'handColors' | 'appZoom' | 'fitToWindow' | 'tooltips' | 'tours' | 'supportNote' | 'starmap'
  | 'showLanguageSwitcher' | 'followSystemLanguage' | 'menuLanguages' | 'translations' | 'translationUpdates'
  | 'helpTranslate' | 'joinCommunity'
  | 'midiKeyboards' | 'midiReconnect' | 'liveResponse' | 'latencyOffset' | 'gmOutput' | 'touchResponse' | 'duplicateFilter'
  | 'pedalsControls' | 'delayCheck' | 'midiTools'
  | 'resetSettings' | 'devReset' | 'devFreshWindow'
  | 'keyLights' | 'devKeyboard' | 'devKeyRange' | 'devKeyLights' | 'devExplorers' | 'devClosingWarning' | 'devQueue' | 'devLyrics' | 'devOpenWith' | 'devSupportNote' | 'devTranslations' | 'devPracticeKeys' | 'devPianist' | 'devListen' | 'devPracticeHistory' | 'devScore' | 'devHands' | 'devArranger' | 'devLessonArranger' | 'devMovedSongs' | 'devChoppedNotes'

export interface SettingInfo {
  id: SettingId
  group: SettingsGroupId
  name: string
  summary: string        // one-line description shown under the name in Setup (the drawer)
  description: string    // Settings window card text (plain; a def may render a richer version)
  keywords?: string      // extra search words
}

export const GROUPS: GroupInfo[] = [
  { id: 'audio', name: t`Audio`, intro: t`Set your audio preferences`, manualUrl: 'https://orfeo.cc/docs/playing-midi-files' },
  { id: 'midi', name: t`MIDI Keyboard`, intro: t`Manage your keyboards`, manualUrl: 'https://orfeo.cc/docs/settings/midi-keyboard-settings',
    tabs: [
      { name: t`Keyboards`, ids: ['midiKeyboards', 'midiTools', 'midiReconnect'], columns: 3, aside: 'noKeyboards' },
      { name: t`Sound & Latency`, ids: ['delayCheck', 'liveResponse', 'latencyOffset', 'gmOutput'], stack: [['delayCheck'], ['liveResponse'], ['latencyOffset', 'gmOutput']], aside: 'keyToSpeaker' },
      { name: t`Touch & pedals`, ids: ['touchResponse', 'pedalsControls', 'duplicateFilter'] },
      { name: t`Key lights`, ids: ['keyLights'] },
    ] },
  { id: 'midi-files-library', name: t`MIDI Files & Library`, intro: t`Organise your library`, manualUrl: 'https://orfeo.cc/docs/managing-midi-files',
    stack: [['tags', 'practiceQueue', 'openWith', 'showDemo', 'chordTranscription', 'showLyrics']] },
  { id: 'playback-editing', name: t`Playback`, intro: t`Shape playback`, manualUrl: 'https://orfeo.cc/docs/playing-midi-files',
    stack: [['countIn', 'skipEmptyBars', 'tempoDisplay', 'focusMode', 'mutedOnRoll', 'loopRegion', 'tapTempo', 'preciseScrubTime', 'explorerPause', 'tempoWarnings']] },
  { id: 'practice', name: t`Practice`, intro: t`Tools for practising`, manualUrl: 'https://orfeo.cc/docs/practicing-with-midi-files',
    // practice mode and its score: dev mode and test builds until 2.0
    tabs: [
      { key: 'practice-mode', name: t`Practice mode`, ids: ['practiceMode', 'practiceSummary', 'practicePlaybar', 'toPlayShows', 'handsApart', 'octaveIn'], devOnly: true },
      { key: 'tools', name: t`Practice tools`, ids: ['stepThrough', 'chordPrompter', 'closePanels', 'handTags', 'maxFingers', 'reflectPianoRoll', 'starmap'] },
      { key: 'score', name: t`Score`, ids: ['scoreWriting', 'scoreChords', 'scoreTriplets', 'scoreSwing', 'scoreVoices', 'scorePedal'], devOnly: true },
      { key: 'fingering', name: t`Fingering`, ids: ['fingerHints', 'handSize', 'practiceFingering', 'scoreFingering'], devOnly: true },
    ] },
  { id: 'editing', name: t`Editing`, intro: t`Edit your songs`, manualUrl: 'https://orfeo.cc/docs/editing-midi-files',
    stack: [['saveTrackChanges'], ['noteEditor'], ['trackVu', 'unsavedWarning']], looseFirst: true },
  { id: 'notation', name: t`Chords & Notation`, intro: t`Read chords and notes`, manualUrl: 'https://orfeo.cc/docs/practicing-with-midi-files/how-orfeo-reads-chords' },
  { id: 'keyboard', name: t`Virtual Keyboard`, intro: t`Set up the keyboard`, manualUrl: 'https://orfeo.cc/docs/playing-midi-files/the-virtual-keyboard' },
  { id: 'piano-roll', name: t`Piano Roll`, intro: t`Tune the falling notes`, manualUrl: 'https://orfeo.cc/docs/playing-midi-files/the-piano-roll',
    stack: [['visualEffects'], ['rollZoom'], ['barNumbers', 'playbar']], looseFirst: true },
  { id: 'appearance', name: t`Appearance`, intro: t`Change the look`, manualUrl: 'https://orfeo.cc/docs/settings/appearance-settings',
    stack: [['handColors', 'tooltips', 'tours', 'appZoom', 'fitToWindow', 'theme']] },
  { id: 'language', name: t`Language`, intro: t`Choose your language`, manualUrl: 'https://orfeo.cc/docs/settings/language',
    stack: [['showLanguageSwitcher', 'followSystemLanguage', 'menuLanguages', 'translations', 'translationUpdates']] },
  { id: 'community', name: t`Community`, intro: t`Help, share and join in`, manualUrl: 'https://orfeo.cc/docs',
    stack: [['helpTranslate'], ['shareHands']], wide: ['joinCommunity'] },
  { id: 'reset', name: t`Reset`, intro: t`Start over`, manualUrl: 'https://orfeo.cc/docs' },
  // Dev mode only (simAvailable) — its words are plain strings, kept out of the translations
  { id: 'devtools', name: 'Dev Tools', intro: 'Test tools, dev mode only', manualUrl: 'https://orfeo.cc/docs',
    // dev mode only: grouped so a test tool is found by what it tests
    tabs: [
      { key: 'dev-keyboards', name: 'MIDI keyboards', ids: ['devKeyboard', 'devKeyRange', 'devKeyLights', 'devExplorers'] },
      { key: 'dev-practice', name: 'Practice mode', ids: ['devPracticeKeys', 'devPianist', 'devListen', 'devPracticeHistory', 'devScore', 'devHands', 'devArranger', 'devLessonArranger', 'devQueue'] },
      { key: 'dev-language', name: 'Language', ids: ['devTranslations'] },
      { key: 'dev-start', name: 'Starting over', ids: ['devFreshWindow', 'devReset'] },
      { key: 'dev-other', name: 'Other', ids: ['devClosingWarning', 'devLyrics', 'devMovedSongs', 'devOpenWith', 'devSupportNote', 'devChoppedNotes'] },
    ] },
]

export const SETTINGS: SettingInfo[] = [
  // ── Audio
  { id: 'soundEngine', group: 'audio', name: t`Sound engine`, summary: t`GM is light and built in; Studio and Native sound like real instruments.`,
    description: t`GM uses the simple built-in synth. Studio plays real recorded instruments from a sound set. Native plays the same sound sets straight to your sound card, for the shortest delay when you play.`,
    keywords: 'gm general midi studio samples native synth latency output delay exclusive shared low latency mode engine sound card' },
  { id: 'soundFonts', group: 'audio', name: t`Sound Fonts`, summary: t`Extra sound sets for the Studio and Native engines.`,
    description: t`Extra sound sets for the Studio and Native engines. GeneralUser GS comes with Orfeo; others download on demand, or import your own .sf2/.sf3.`,
    keywords: 'soundfont sf2 sf3 download import fluid musescore generaluser' },
  { id: 'autoLevel', group: 'audio', name: t`Auto-Level on Load`, summary: t`Balances loud and quiet passages automatically.`,
    description: t`Automatically balances loud and quiet passages in a MIDI file using the Compressor's makeup gain.`,
    keywords: 'compressor volume loudness level' },
  { id: 'exportAudio', group: 'audio', name: t`Export to audio`, summary: t`Save any song as an MP3 or WAV from the Library.`,
    description: t`Adds Export to audio… to a song's right-click menu in the Library. Choose the version (the song as written, Focus, or as you hear it now), the sound and the format. Files go to the Exports folder inside your Library's Orfeo folder.`,
    keywords: 'export audio mp3 wav save render bounce file listen' },
  // ── MIDI Files & Library
  { id: 'openWith', group: 'midi-files-library', name: t`Open with Orfeo`, summary: t`Double-click a MIDI file anywhere to open it in Orfeo.`,
    description: t`To make Orfeo your default MIDI player, right-click a file, choose Open with › Choose another app, pick Orfeo and click Always. Switch on to copy the song into your Library, same as when you drop a file onto Orfeo.`,
    keywords: 'double click default app open with file association explorer finder mid midi kar add copy library' },
  { id: 'tags', group: 'midi-files-library', name: t`Tags`, summary: t`Your own labels for songs, to filter the Library by.`,
    description: t`Label songs your way (style, difficulty, hands separate) and filter the Library by them. Tag songs by right-clicking them › Tags….\nChoose which tags sit in the row under All with ▾, then click one to show only the songs that have it. Tags are Orfeo's own notes: your files are never renamed or changed.`,
    keywords: 'tags labels style difficulty filter categories genre beginner advanced' },
  { id: 'showLyrics', group: 'midi-files-library', name: t`Show files with lyrics`, summary: t`Marks songs that carry lyrics with a small microphone.`,
    description: t`Songs with lyrics inside get a small amber microphone beside their name in the Library, whatever the file is called. Orfeo checks your Library in the background while this is on, and never while a song plays.`,
    keywords: 'lyrics karaoke kar words sing microphone mic vocal text' },
  { id: 'showDemo', group: 'midi-files-library', name: t`Show demo content`, summary: t`Show the demo songs that come with Orfeo in your Library.`,
    description: t`The demo songs that come with Orfeo appear in your Library. Turn off to hide them — nothing is deleted.`,
    keywords: 'demo songs library hide' },
  { id: 'chordTranscription', group: 'midi-files-library', name: t`Chord Transcription`, summary: t`Make a chord chart PDF from any file in your Library.`,
    description: t`When this is on, clicking a song's file icon in the Library makes a chord chart PDF of it in the ORFEO folder. Charts number the bars as the file has them, so switching this on switches off Skip empty bars at the start.`,
    keywords: 'pdf chart transcript export' },
  { id: 'practiceQueue', group: 'midi-files-library', name: t`Practice queue`, summary: t`Plan a session: queue songs and go through them in order.`,
    description: t`Adds a Practice queue button to the top bar, after the key. Click it to see and edit the queue. Add songs by right-clicking them in the Library › Add to practice queue (which also turns this on), or drag them onto the button; drag to reorder. Alt + ↓ and Alt + ↑ (Option on a Mac) open the next and previous song. The queue is kept when you close Orfeo.`,
    keywords: 'queue playlist session plan next previous order practice setlist karaoke' },
  // ── Playback & Editing
  { id: 'tapTempo', group: 'playback-editing', name: t`Tap Tempo`, summary: t`A TAP pad for fixing songs whose bar lines don't match the music.`,
    description: t`Adds a red TAP pad next to the tempo, for fixing songs whose bar lines and metronome don't match the music. To start a whole song over, right-click it in the Library, open File Info and choose Rebuild tempo or Copy bars. For bars that change length, type a pattern like 3 3 3 4 in the result, or right-click TAP and choose Change bars from here.`,
    keywords: 'tap tempo bpm metronome beat' },
  { id: 'tempoWarnings', group: 'playback-editing', name: t`Tempo warnings`, summary: t`Mark songs whose bar lines miss the music's beat.`,
    description: t`Marks songs whose bar lines and metronome don't match the music's steady beat — the ones Tap Tempo can fix. Shown next to Key in the top bar and in the Library.`,
    keywords: 'tempo warning dot bpm' },
  { id: 'countIn', group: 'playback-editing', name: t`Count-in`, summary: t`Clicks 1–4 bars before the music starts.`,
    description: t`Clicks 1–4 bars at the song's tempo before Play, skipping empty bars at the start, so you come in on time.\nAlso in the metronome's right-click menu.`,
    keywords: 'count in metronome click bars' },
  { id: 'skipEmptyBars', group: 'playback-editing', name: t`Skip empty bars at the start`, summary: t`Start every song where the music starts.`,
    description: t`Songs that begin with silent bars open with the music on bar 1: the piano roll, bar numbers, playback, loops and step-through all start there. Your files are never changed — switch it off to see a song exactly as written. Keep drum count-ins keeps one or two bars of plain drum clicks before the music. Switching this on switches off Chord Transcription, whose charts number the bars as the file has them.`,
    keywords: 'empty bars silence lead-in intro start trim count-in skip' },
  { id: 'unsavedWarning', group: 'editing', name: t`Warn about unsaved changes`, summary: t`Asks before changes to a song are lost.`,
    description: t`Asks before you close Orfeo or the Playback Editor, or open another song, with changes that aren't saved, such as tracks shown or hidden, keyboard lights, mute or the Mixer.\n\nSolo isn't included: it only lasts for the session.`,
    keywords: 'save close quit lose lost changes popup reminder' },
  { id: 'saveTrackChanges', group: 'editing', name: t`Save track changes`, summary: t`Saves your Tracks panel changes with the song.`,
    description: t`The changes you make in the Tracks panel (showing or hiding tracks, keyboard lights, mute) are saved with the song: they're counted in the Edits badge and saved with your other edits.\n\nTurn it off to keep them for this session only: they aren't saved with the song, and it opens as before next time. The Playback Editor always saves what you set there.`,
    keywords: 'save track mute eye show hide lights keyboard session remember' },
  { id: 'noteEditor', group: 'editing', name: t`MIDI Note Editor`, summary: t`Edit notes directly on the piano roll.`,
    description: t`Shows the note-editing icon in the Tracks panel, to edit notes directly on the piano roll.`,
    keywords: 'edit notes editor' },
  { id: 'loopRegion', group: 'playback-editing', name: t`Loop region`, summary: t`A strip for picking a section to loop.`,
    description: t`Shows a strip to select and loop a section. Alt+click and drag to select, then click the loop icon.`,
    keywords: 'loop repeat section' },
  { id: 'focusMode', group: 'playback-editing', name: t`Focus mode`, summary: t`Hear Keys, Bass & Drums and see only the Keys, with one click.`,
    description: t`Adds a Focus on/off switch to the Tracks panel and the Mixer Console.\n**Focus on:** you hear the keys (pianos, organs, accordions), bass and drums, and only the keys stay on the piano roll and keyboard.\n**Focus off:** every track comes back exactly as it was.`,
    keywords: 'focus mute tracks keys bass drums' },
  // ── Practice
  { id: 'practiceMode', group: 'practice', name: t`Practice mode`, summary: t`Practise a song's piano part with your USB keyboard.`,
    description: t`Turn on to practise the piano part of a song with your USB keyboard, on a screen with nothing else in the way. Open it from the practice icon in the Tracks panel.
Speed up, in practice mode under Mode, makes the song faster each time you play it cleanly: nothing missed, at most one stray key, and the song kept waiting no more than a moment. Switched off, you're back at the speed you had.`,
    keywords: 'practice practise lesson learn keyboard piano wait play along performance spotlight speed up' },
  { id: 'practiceSummary', group: 'practice', name: t`Session overview`, summary: t`A few words on how it went, after playing in practice mode.`,
    description: t`Turn on to see how it went, and what to do next, each time you stop in practice mode. Your numbers are kept either way, for Review and Progress.`,
    keywords: 'practice summary how it went report feedback progress numbers csv' },
  // ── Practice mode's score
  { id: 'scoreWriting', group: 'practice', name: t`How it's written`, summary: t`Every note as written, or rounded to read easily.`,
    description: t`As written puts every note where it falls, to the sixteenth, with triplets where the music moves in three. Simplified rounds the timing to eighths, easier to read for a song played in by hand. Orfeo chooses picks one for each song.`,
    keywords: 'score notation written simplified rounded timing quantize sixteenth eighth' },
  { id: 'scoreChords', group: 'practice', name: t`Chord names`, summary: t`The chords above the treble staff.`,
    description: t`Shows the chord names on one line above the treble staff. Main chords leaves out the passing ones; when names would crowd, the shorter ones off the beat always give way to the main harmony.`,
    keywords: 'score chords chord names symbols harmony lead sheet' },
  { id: 'scoreTriplets', group: 'practice', name: t`Triplets`, summary: t`Notes falling in three written as triplets.`,
    description: t`Turn on to write a beat whose notes fall in three as a triplet. Off, they're rounded to the nearest sixteenth or eighth.`,
    keywords: 'score triplets three tuplet' },
  { id: 'scoreSwing', group: 'practice', name: t`Swing written straight`, summary: t`Swung eighths written as plain eighths.`,
    description: t`Turn on to write a swung song in plain eighths, the way it's usually printed, with a note above the music. Off, the long-short eighths are written as they're played.`,
    keywords: 'score swing jazz straight eighths shuffle' },
  { id: 'scoreVoices', group: 'practice', name: t`Held notes as a second voice`, summary: t`A note held under moving ones gets its own stems.`,
    description: t`Turn on to write a note held under moving notes above it as a second voice, stems down. Off, every hand is one line of chords.`,
    keywords: 'score voices voice held notes stems polyphony' },
  { id: 'scorePedal', group: 'practice', name: t`Pedal marks`, summary: t`The sustain pedal under the bass staff.`,
    description: t`Turn on to show the sustain pedal from the song under the bass staff: Ped. where it starts, a notch at each change.`,
    keywords: 'score pedal sustain ped damper' },
  { id: 'practicePlaybar', group: 'practice', name: t`Playbar in practice mode`, summary: t`The line where notes meet the keys, in the piano roll view.`,
    description: t`Turn on to show the playbar in practice mode's piano roll view. Off, the notes fall straight onto the keyboard and the piano roll gets more room. Split never shows it.`,
    keywords: 'practice playbar hit line falling notes keyboard' },
  { id: 'toPlayShows', group: 'practice', name: t`To play`, summary: t`The chord to play next: the song's chords, or every note.`,
    description: t`What TO PLAY shows in practice mode. Chords: the song's chord where your next notes are, as the chord display reads it, steady even in fast passages. Every note: the exact notes of your part, a chord's name or a single note's, changing with every note. Right-click the chord in practice mode to see the chord you play instead, or to show its inversions on the keyboard.`,
    keywords: 'practice to play chord next notes footer' },
  { id: 'handsApart', group: 'practice', name: t`Hands apart`, summary: t`In a rebuilt version, the hands never bump into each other.`,
    description: t`Turn on to keep your hands out of each other's way in a version Orfeo rebuilt (Make it easier). Where they would meet on the same keys, one of them plays an octave away.
Only while you practise: the song itself, its other versions and anything you save stay as they are. The same switch is in practice mode, under Hands.`,
    keywords: 'practice hands apart meet same key octave overlap collide easier rebuilt' },
  { id: 'octaveIn', group: 'practice', name: t`Notes beyond your keyboard`, summary: t`Play them an octave in, where your keys reach.`,
    description: t`Turn on to play the notes your keyboard doesn't have an octave higher or lower, where your keys reach.
The falling notes, the sound and the lit keys move with them, and the waiting waits for them there; only while you practise, the song itself never changes. Off: Orfeo doesn't wait for notes beyond your keyboard. Practice mode says how many there are, under Hands, with the same switch.`,
    keywords: 'practice keyboard short range keys octave beyond reach low high 61 49 37 25' },
  { id: 'fingerHints', group: 'practice', name: t`Suggested fingering`, summary: t`Finger numbers worked out by Orfeo where you haven't set your own.`,
    description: t`Turn on to have Orfeo suggest a finger for every note you haven't fingered yourself, from the rules piano teachers use (stay in position, the thumb under in scales, the usual chord shapes, the thumb off black keys). 1 is the thumb and 5 the little finger, in both hands.
It's only a suggestion: it can't know your hand or how the music is phrased, and it may not be the best technique for every passage. A teacher's fingering is better; your own numbers always win. Suggestions show hollow on the keyboard and grey on the score, and aren't saved with the song.`,
    keywords: 'practice fingering suggested suggest automatic fingers numbers thumb help' },
  { id: 'maxFingers', group: 'practice', name: t`Max fingers`, summary: t`How many notes of a wide chord each hand takes.`,
    description: t`How many notes of a wide chord each hand takes when Orfeo works out the hands, before the rest goes to the other hand. The left hand counts from the bottom of the chord, the right from the top.`,
    keywords: 'left right hand fingers split chord max hand assignment colours' },
  { id: 'handSize', group: 'practice', name: t`Hand size`, summary: t`How far your hand reaches, for suggested fingering.`,
    description: t`How far your hand stretches from thumb to little finger. Small: up to a 7th comfortably, an octave at most. Medium: an octave, a 9th at most. Large: a 9th, a 10th at most. Chords wider than your hand get no suggestion.`,
    keywords: 'hand size span stretch small medium large fingering' },
  { id: 'practiceFingering', group: 'practice', name: t`Finger numbers on the keyboard`, summary: t`Your finger number on each key as you play it.`,
    description: t`Turn on to show your fingering on the keyboard in practice mode: a number in a circle at the top of each key the part plays, 1 the thumb (while the song waits, on the keys it waits for). You set it in the Note Editor: select notes and press 1 to 5 (0 clears), or right-click. With Suggested fingering on, Orfeo's suggestions show hollow where you haven't set your own. The same switch is in practice mode, under View: Show on keyboard.`,
    keywords: 'practice fingering fingers numbers thumb keyboard keys' },
  { id: 'scoreFingering', group: 'practice', name: t`Finger numbers on the score`, summary: t`Your finger numbers above and below the notes.`,
    description: t`Turn on to show your fingering on the score: above the right hand's notes, below the left's. You set it in the Note Editor: select notes and press 1 to 5 (0 clears), or right-click. The same switch is in practice mode, under View: Show on notation.`,
    keywords: 'score fingering fingers numbers' },
  { id: 'stepThrough', group: 'practice', name: t`Step Through`, summary: t`Step through a song note by note with\n==←== and ==→==.`,
    description: t`Each press of ← or → (or the arrows in the keyboard bar) steps back or forward to the next note or chord, plays it, lights it and moves the playhead there. Shift jumps a whole bar.`,
    keywords: 'step through arrows next previous note chord solo transcribe learn slow' },
  { id: 'chordPrompter', group: 'practice', name: t`Chord Prompter`, summary: t`Past, current and upcoming chords during playback.`,
    description: t`Shows past, current and upcoming chords during playback. Click the prompter icon above the keyboard to show it.`,
    keywords: 'chords prompter upcoming' },
  { id: 'closePanels', group: 'practice', name: t`Close panels on playback`, summary: t`Hide side panels while playing.`,
    description: t`Automatically hides the side panels during playback to give the piano roll more room. For a full-screen view, use presentation mode.`,
    keywords: 'drawer collapse panels presentation fullscreen' },
  { id: 'handTags', group: 'practice', name: t`Hand tags`, summary: t`Small L/R letters on hand-coloured keys.`,
    description: t`Prints a small L/R badge on hand-coloured keys, for colourblind players who can't rely on blue vs. pink alone.`,
    keywords: 'left right colorblind colourblind letters' },
  { id: 'trackVu', group: 'editing', name: t`Track color VU meters`, summary: t`Track colour lines pulse with each track's level.`,
    description: t`Each track's colour line in the Tracks panel pulses with its playback level, without opening the Mixer Console.`,
    keywords: 'vu meter level mixer' },
  // ── Notation & Chords
  { id: 'chordTracking', group: 'notation', name: t`Chord tracking`, summary: t`Which instruments the chord display listens to.`,
    description: t`What the live chord display and the Lock-A-Chord window follow during playback: Auto (the chord instruments), Harmony (everything but drums) or Follow (one instrument or group you choose).`,
    keywords: 'auto harmony follow chord detection' },
  { id: 'chordReading', group: 'notation', name: t`Chord reading`, summary: t`How much detail to show from a brief chord.`,
    description: t`How much detail the chord display is willing to show from a brief chord.`,
    keywords: 'safe progressive chord detail' },
  { id: 'chordNaming', group: 'notation', name: t`Chord naming`, summary: t`Chord names as abbreviations or symbols.`,
    description: t`How chord qualities are written, everywhere a chord name appears: abbreviations (Cm7, Gaug) or symbols (G+, F°7).`,
    keywords: 'symbols abbreviations chord names' },
  { id: 'displaySystem', group: 'notation', name: t`Display system`, summary: t`How note names are written everywhere in Orfeo.`,
    description: t`Your preferred note-naming system for notation and labels: UK/US (C D E F G A B), EU (C D E F G A H), Solfège (Do Re Mi…),\nSargam (Sa Re Ga…, on the keyboard and piano roll, with chord names kept Western), or hide note names.`,
    keywords: 'note names english german solfege do re mi sargam sa re ga hindustani indian devanagari' },
  { id: 'accidentals', group: 'notation', name: t`Accidentals`, summary: t`Spell the black keys as sharps or flats.`,
    description: t`Your preferred spelling for the black keys: sharps (A# D# G#…) or flats (Bb Eb Ab…).`,
    keywords: 'sharps flats enharmonic black keys' },
  // ── Keyboard
  { id: 'keyRange', group: 'keyboard', name: t`Key range`, summary: t`Number of keys on the on-screen keyboard.`,
    description: t`Number of keys on the on-screen keyboard: 61, 73 or 88. When you play a USB keyboard whose keys Orfeo knows,\nit switches to the smallest size that holds them; you can still choose another.`,
    keywords: 'keys 61 73 88 size' },
  { id: 'portableKeyboards', group: 'keyboard', name: t`Portable keyboards`, summary: t`Add the 25, 37 and 49-key sizes.`,
    description: t`Turn on to add the sizes of small studio keyboards, 25, 37 and 49 keys, next to 61, 73 and 88 in the keyboard bar,
with octave buttons to move them. Notes beyond their edges show fainter on the key with the same name inside.`,
    keywords: 'portable studio controller small 25 37 49 keys octave mini' },
  { id: 'showOctaves', group: 'keyboard', name: t`Show octaves`, summary: t`Octave numbers (C3, C4…) on the keyboard.`,
    description: t`Display octave numbers (e.g. C3, C4, C5) on the on-screen keyboard.`,
    keywords: 'octave numbers labels' },
  { id: 'showNoteNames', group: 'keyboard', name: t`Show note names`, summary: t`Note names on the keyboard keys.`,
    description: t`Display note names on the on-screen keyboard for easier identification.`,
    keywords: 'note names labels keys' },
  { id: 'reflectPianoRoll', group: 'practice', name: t`Reflect on keyboard`, summary: t`Light the sounding notes while paused or scrubbing.`,
    description: t`While paused or scrubbing, the keyboard keeps lighting whatever notes are sounding at the playhead.`,
    keywords: 'scrub paused light keys' },
  { id: 'preciseScrubTime', group: 'playback-editing', name: t`Show precise scrub time`, summary: t`Show the position to the millisecond.`,
    description: t`Shows the position readout down to the millisecond, at all times — useful for matching an exact spot in the song.`,
    keywords: 'time position milliseconds scrub' },
  { id: 'explorerPause', group: 'playback-editing', name: t`Explorers pause playback`, summary: t`Opening the Chords or Scales Explorer pauses the song.`,
    description: t`Opening the Chords Explorer or the Scales Explorer pauses the song, so it doesn't play over the chords you try.\nTurn it off to keep the song playing while you explore.`,
    keywords: 'pause playback explorer chords scales stop song' },
  { id: 'mutedOnRoll', group: 'playback-editing', name: t`Muted tracks stay on the roll`, summary: t`Mute silences a track but keeps its notes on the piano roll.`,
    description: t`Turn on to keep a muted track's notes on the piano roll.\nOnly the roll changes: the keyboard, step-through and the Mixer still leave muted tracks out.`,
    keywords: 'mute muted hide eye track piano roll visible silence notes keep stay' },
  { id: 'tempoDisplay', group: 'playback-editing', name: t`Tempo display`, summary: t`Show the tempo in BPM or as a speed in percent.`,
    description: t`The tempo at the top shows beats per minute, or the speed against the song's own tempo: 100 % plays it as written, 50 % at half speed.\nThe arrows and typing a value work the same way in both. Right-clicking the tempo switches it too.`,
    keywords: 'tempo bpm speed percent percentage slow down faster display readout' },
  // ── Piano Roll
  { id: 'rollZoom', group: 'piano-roll', name: t`Zoom`, summary: t`How much of the song the piano roll shows at once.`,
    description: t`How many seconds of music the piano roll shows at once — higher zoom makes the notes bigger.`,
    keywords: 'piano roll zoom seconds' },
  { id: 'barNumbers', group: 'piano-roll', name: t`Bar numbers & grid lines`, summary: t`Bar numbers and lines in the piano roll.`,
    description: t`Shows bar numbers and horizontal bar lines in the piano roll.`,
    keywords: 'bars grid lines measure numbers' },
  { id: 'playbar', group: 'piano-roll', name: t`Show Playbar`, summary: t`The line where notes meet the keyboard.`,
    description: t`When off, notes fall toward the keyboard's actual on-screen position instead of a fixed line. Small keyboards (25, 37 and 49 keys) float, so they always show it.`,
    keywords: 'playbar hit line' },
  { id: 'visualEffects', group: 'piano-roll', name: t`Visual Effects`, summary: t`Animated flourish when notes hit the playbar.`,
    description: t`An animated flourish when notes hit the playbar during playback. Choose which tracks, the colour, the pattern and the glow.`,
    keywords: 'effects bloom glow particles hit' },
  // ── Appearance
  { id: 'theme', group: 'appearance', name: t`Theme`, summary: t`Dark today; a warm light theme is coming.`,
    description: t`Dark today; a warm light theme is in progress.`,
    keywords: 'dark light colours colors' },
  { id: 'handColors', group: 'appearance', name: t`Hand colours`, summary: t`Pick the colours for your left and right hand.`,
    description: t`The colours that show which hand plays each note, on the piano roll, the keyboard and the split preview.\nPick a ready-made pair or your own. Bright, Sky and Mint stay easy to tell apart with colour blindness.`,
    keywords: 'hand colours colors left right palette colour blind colorblind color blindness custom pink blue split' },
  { id: 'appZoom', group: 'appearance', name: t`App Zoom`, summary: t`Make everything in Orfeo bigger or smaller.`,
    description: t`Makes everything in Orfeo bigger or smaller. Ctrl + / Ctrl − / Ctrl 0 work exactly as in a web browser. Click reset to go back to 100%.`,
    keywords: 'zoom scale size bigger smaller ctrl' },
  { id: 'fitToWindow', group: 'appearance', name: t`Fit to small windows`, summary: t`Everything shrinks to fit a small window.`,
    description: t`Turn on to shrink everything in Orfeo just enough to fit a small window.\nOff, a small window shows everything at full size and cuts off what doesn't fit.`,
    keywords: 'fit window small screen laptop shrink scale size zoom resize' },
  { id: 'tooltips', group: 'appearance', name: t`Tooltips`, summary: t`Hints that pop up when you point at a control.`,
    description: t`The hints that pop up when you point at a button, knob or icon. Turn them off once you know your way around.\nA knob still shows its value while you turn it.`,
    keywords: 'tooltips hints help hover popup tips' },
  { id: 'tours', group: 'appearance', name: t`Onboarding tours`, summary: t`Short tours of Orfeo and of practice mode, to show again any time.`,
    description: t`Short tours point out where things are. First launch: your songs, opening a song, the right-click menu, the sound and your keyboard.\nFirst song: the tracks, tempo and metronome, looping, chords, the Explorers and Orfeo's tools. Each shows once on a new install.\nPractice mode: its screen, stop by stop, the first time you open it. Show any of them again here.`,
    keywords: 'tour tours walkthrough onboarding guide introduction help first start getting started tips' },
  { id: 'supportNote', group: 'appearance', name: t`Enjoying Orfeo?`, summary: t`A small note now and then with ways to support Orfeo.`,
    description: t`Every fifth time you open Orfeo, a small note in the corner offers ways to help it grow, such as a review. Turn it off and it never appears.`,
    keywords: 'support review rate rating reddit community sponsor ko-fi donate note reminder enjoying' },
  { id: 'starmap', group: 'practice', name: t`Starmap`, summary: t`Adds the Starmap view to the Scales Explorer.`,
    description: t`Makes the Starmap available in the Scales Explorer: switch it on in the explorer's Starmap row to swap the Circle of Fifths\nfor a constellation of the 12 notes.`,
    keywords: 'starmap star shape circle scales explorer chord geometry' },
  // ── MIDI Keyboard
  { id: 'midiKeyboards', group: 'midi', name: t`Keyboards`, summary: t`Which connected keyboards Orfeo listens to.`,
    description: t`Every MIDI keyboard connected by USB, with a light that flashes as you play it. Listen to all of them, or only the ones you tick. The top bar shows the one you're playing. The first time you plug one in, Orfeo asks for its lowest and highest key, so the on-screen keyboard can match it.`,
    keywords: 'midi keyboard usb device controller connect input port range keys lowest highest 61 73 88 measure' },
  { id: 'midiReconnect', group: 'midi', name: t`Reconnect automatically`, summary: t`Pick a keyboard up again when it's plugged back in.`,
    description: t`A keyboard you unplug and plug back in is picked up again straight away. When off, it waits until you press Rescan.`,
    keywords: 'reconnect rescan unplug plug usb' },
  { id: 'liveResponse', group: 'midi', name: t`Playing live`, summary: t`How quickly a key you play is heard.`,
    description: t`How quickly the keys you play are heard depends on the sound engine and the sound card.`,
    keywords: 'latency delay lag responsiveness buffer low latency balanced stable crackle exclusive auto usb' },
  { id: 'latencyOffset', group: 'midi', name: t`Audio delay offset`, summary: t`Line the screen up with what you hear.`,
    description: t`Orfeo measures how late your sound output plays and lights keys, counts in and reads taps to match. If it still feels off — Bluetooth headphones, or General MIDI played through an external instrument — shift it here. This moves the picture, not the sound: no setting can make a note arrive sooner.`,
    keywords: 'latency delay offset compensation sync bluetooth calibrate' },
  { id: 'gmOutput', group: 'midi', name: t`General MIDI sound`, summary: t`Play General MIDI through Orfeo or an external instrument.`,
    description: t`General MIDI plays through Orfeo's own synth. Choose a connected instrument here to hear it through a digital piano's or sound module's own sounds instead.`,
    keywords: 'gm general midi output port device sound module digital piano external' },
  { id: 'touchResponse', group: 'midi', name: t`Touch response`, summary: t`How your playing strength turns into loudness.`,
    description: t`Soft makes gentle playing louder, Hard needs a firmer touch for the same loudness, Fixed plays every note at one level.\nYou can also ignore very light touches and cap the loudest.`,
    keywords: 'velocity curve sensitivity touch soft hard fixed minimum maximum dynamics' },
  { id: 'duplicateFilter', group: 'midi', name: t`Double-note filter`, summary: t`Ignore a key that accidentally sounds twice.`,
    description: t`Some keyboards now and then send one key press twice in a row — a worn key contact, for example.\nRepeats of the same key closer together than this are ignored.`,
    keywords: 'duplicate double trigger repeat filter glitch' },
  { id: 'pedalsControls', group: 'midi', name: t`Pedals & controls`, summary: t`Sustain pedal, wheels and key pressure from your keyboard.`,
    description: t`A keyboard can't tell Orfeo which pedals and controls it has, so each one shows as detected the first time you use it.\nSwitch any of them off to have Orfeo ignore it.`,
    keywords: 'sustain pedal sostenuto soft pitch bend modulation wheel aftertouch pressure expression volume' },
  { id: 'delayCheck', group: 'midi', name: t`Delay check`, summary: t`How long the trip from your key to the speaker takes.`,
    description: t`Play a few notes: Orfeo shows how long each part of the trip from your key to the speaker takes on this computer.\nSave a log to send along with a bug report.`,
    keywords: 'latency delay diagnostic measure test log export performance report' },
  { id: 'midiTools', group: 'midi', name: t`Reset & repair`, summary: t`Fix hanging notes or a confused keyboard.`,
    description: t`Clear stuck notes lets go of every key and pedal. Reset MIDI input also reconnects every keyboard. Reset settings puts everything on this page back to how it started.`,
    keywords: 'stuck hanging notes reset panic all notes off reconnect defaults' },
  { id: 'keyLights', group: 'midi', name: t`Key lights`, summary: t`Light the song's notes on a keyboard with lighted keys.`,
    description: t`Some keyboards, like many Yamaha, Casio and Akai models, PartyKeys and The ONE Smart Piano, have keys that light up. If you have one, turn this on to light the song's notes on it while a song plays, as the on-screen keyboard does: shown tracks only, never the keys you press yourself. In practice mode it lights only the notes you play, a moment before each one, and while the song waits for you, the keys it waits for until you play them.`,
    keywords: 'key lights led lighted keys light guide yamaha ez casio partykeys ipiano one smart piano led plus vangoa led strip akai channel roli lumi illuminated' },

  // ── Language
  { id: 'showLanguageSwitcher', group: 'language', name: t`Show language switcher`, summary: t`Show the language menu under the Orfeo logo.`,
    description: t`Turn on to show the language menu under the Orfeo logo.`,
    keywords: 'language languages translate translation translations weblate menu logo switcher' },
  { id: 'followSystemLanguage', group: 'language', name: t`Follow system language`, summary: t`Use your computer's language.`,
    description: t`Turn on to use your computer's language. If there's no translation, Orfeo is in English.`,
    keywords: 'language languages translate translation translations weblate system computer locale automatic' },
  { id: 'menuLanguages', group: 'language', name: t`Languages in the menu`, summary: t`Choose which languages the menu lists.`,
    description: t`Tick the languages you want in the menu. Greyed-out languages aren't ready yet.`,
    keywords: 'language languages translate translation translations weblate menu tick ready' },
  { id: 'translations', group: 'language', name: t`Translations`, summary: t`How much of each language is translated.`,
    description: t`Orfeo is translated by its users on Weblate. A language is ready when 80 % of it is translated (the line on each bar).\nClick a language to help translate it.`,
    keywords: 'language languages translate translation translations weblate percent progress help volunteer' },
  { id: 'translationUpdates', group: 'language', name: t`Translation updates`, summary: t`When new translations reach you.`,
    description: t`Choose when new translations reach you: as soon as they are made, or with the next version of Orfeo.`,
    keywords: 'language languages translate translation translations weblate update download wait new version' },

  // ── Community
  { id: 'helpTranslate', group: 'community', name: t`Help translate`, summary: t`Put Orfeo in your language, or improve it.`,
    description: t`Orfeo is translated by the people who use it, on Weblate, a free website: pick your language, read a text in English and type it in yours. No installing, no programming. What you translate reaches everyone who uses Orfeo in that language.`,
    keywords: 'weblate translation language volunteer' },
  { id: 'shareHands', group: 'community', name: t`Share my hands for improving Orfeo`, summary: t`Help Orfeo read the hands better with the songs you already have.`,
    description: t`Orfeo works out by itself which hand plays each note of a piano part, and it still gets some wrong. Songs whose hands are already known teach it to do better.
This finds them in your Library (two staves, a track for each hand, or a song you prepared in Orfeo) and saves one file: the piano notes of each song, the hand of each note, and the song's file name. No folders, words or other instruments. With the notes and the name, others can see and play back the piano parts. Nothing is sent by itself: you decide whether to share the file.`,
    keywords: 'share hands research data improve hand reading model left right export' },
  { id: 'joinCommunity', group: 'community', name: t`Join the community`, summary: t`Talk to other players, follow the work, read the manual.`,
    description: t`Ask, show what you play, report what doesn't work, or just look around.`,
    keywords: 'reddit github forum help manual docs community' },

  // ── Dev Tools (dev mode only): plain strings, kept out of the translations
  { id: 'devKeyboard', group: 'devtools', name: 'Simulated keyboards', summary: 'Plug in a pretend keyboard and play it.',
    description: 'Plug a simulated USB keyboard in and out, and play chords, runs, pedals, wheels and the awkward cases (a double key, unplugging mid-note) through the same path as a real one.',
    keywords: 'dev test simulator midi keyboard plug' },
  { id: 'devKeyLights', group: 'devtools', name: 'Key lights', summary: 'Light the keys of a simulated keyboard.',
    description: 'Plug in a simulated keyboard, PartyKeys included, choose how its lights are driven, light a chord or the Try it scale, and see the last messages Orfeo sent it. Session only, nothing saved.',
    keywords: 'dev test key lights led partykeys sysex lighted keyboard' },
  { id: 'devPracticeKeys', group: 'devtools', name: 'Play without a keyboard', summary: 'Clicks and computer keys play in practice mode.',
    description: 'In practice mode, clicking the on-screen keys or the computer keyboard plays the simulated keyboard, so Orfeo hears it as your playing. Session only, nothing saved.',
    keywords: 'dev test practice play computer keys click qwerty' },
  { id: 'devPianist', group: 'devtools', name: 'Virtual pianist', summary: 'Plays your part in practice mode, well or badly.',
    description: 'Plays your part on the simulated keyboard while practice mode plays: spot on, early, late, wrong or missed notes, hesitating, rolled chords or the right hand only. Session only, nothing saved.',
    keywords: 'dev test practice pianist virtual play part' },
  { id: 'devLessonArranger', group: 'devtools', name: 'Lesson arranger cases', summary: 'Open the Lesson arranger, with a pretend fault.',
    description: 'Opens the Lesson arranger on the open song. A pretend fault (doubled notes, hands no one can play, a Guitar Pro file) shows what the arranger says and offers for it. Also: pretend step 3 was heard to the end, start it over, show the first-lesson notice again. Session only, nothing saved.',
    keywords: 'dev test lesson arranger prepare hands piano part' },
  { id: 'devListen', group: 'devtools', name: 'Orfeo listens', summary: 'Show what Orfeo heard in practice mode.',
    description: 'A panel in practice mode lists right, missed and extra notes live, per hand, and how early or late, to check what Orfeo heard against what was played. Session only, nothing saved.',
    keywords: 'dev test practice listen match right missed extra' },
  { id: 'devPracticeHistory', group: 'devtools', name: 'Session panel', summary: 'The words after playing, and the practice numbers kept per song.',
    description: 'Shows the words for made-up takes without playing, the numbers kept for the open song, and forgets them. Saves nothing new.',
    keywords: 'dev test practice summary history words csv forget' },
  { id: 'devScore', group: 'devtools', name: 'The score', summary: 'How the practice score reads the song.',
    description: 'Shows how the score in practice mode was written from the song (grid, key, simplified or not) and switches between score and piano roll and the ways of writing it. Saves nothing.',
    keywords: 'dev test practice score notation staff sheet music vexflow' },
  { id: 'devHands', group: 'devtools', name: 'Hand reading', summary: 'The trained hand model, always on; compared with the old engine on the open song.',
    description: "Switch which reads the hands of a piano part Orfeo has to guess: the trained hand model (on by default in test builds) or today's engine, and compare the two on the open song: notes moved to the other hand, notes each is sure of, time taken. Session only, nothing saved.",
    keywords: 'dev test hands hand model neural network engine left right split confidence sure' },
  { id: 'devArranger', group: 'devtools', name: 'The arranger', summary: "Rebuild the open song's piano part, easier to play or with the tune on top.",
    description: "Rebuilds the open song's piano part, easier to play (no doubled notes, no stretch past an octave, three keys at once per hand at most) or with the song's tune on top of the right hand. A song with no piano is built from the band. Opens the result in place of the song, not saved. Back reopens the file.",
    keywords: 'dev test arranger arrange rebuild easier simplify merge band tracks two hands melody tune vocal bass chords strum lesson' },
  { id: 'devTranslations', group: 'devtools', name: 'Translations', summary: 'Fake Weblate numbers, offline and new words.',
    description: 'Pretend a language is at any percentage, that Weblate cannot be reached, or that it has newer words, then check again to see Settings > Language and the menu react. While any are on, downloads go to a temporary folder. Session only, nothing saved.',
    keywords: 'dev test translations language weblate percent offline download pseudo' },
  { id: 'devKeyRange', group: 'devtools', name: 'Keyboard range', summary: 'The lowest-and-highest-key pop-up.',
    description: 'Shows the pop-up that asks a new keyboard for its lowest and highest key, for a pretend keyboard: any key counts, from a real or simulated keyboard or the buttons. Nothing is saved; only the on-screen keyboard size changes, as it would for real.',
    keywords: 'dev test keyboard range keys lowest highest measure size' },
  { id: 'devExplorers', group: 'devtools', name: 'Explorers hear your keyboard', summary: 'Hold chords into an open Explorer.',
    description: 'Opens the Chords or Scales Explorer and holds five chords one after another, as if played on a keyboard: root position, an inversion, an Extended-only chord and notes that make no chord.',
    keywords: 'dev test explorer chord scale listen' },
  { id: 'devClosingWarning', group: 'devtools', name: 'Closing warning', summary: 'Show the unsaved-changes warning.',
    description: 'Shows the warning Orfeo gives when it closes with unsaved changes to a song, without changing a song or closing anything.',
    keywords: 'dev test unsaved changes warning close' },
  { id: 'devQueue', group: 'devtools', name: 'Practice queue', summary: 'Make the open song end now.',
    description: 'Acts as if the open song just ended, to see what the queue does next. Works when the open song is the queue\'s current one.',
    keywords: 'dev test queue song end next' },
  { id: 'devLyrics', group: 'devtools', name: 'Lyrics marks', summary: 'Check the Library for lyrics again.',
    description: 'Forgets which songs carry lyrics and checks the whole Library again from scratch, with a count of what was found.',
    keywords: 'dev test lyrics karaoke check library' },
  { id: 'devMovedSongs', group: 'devtools', name: 'Moved songs', summary: 'Find songs moved outside Orfeo, without changing anything.',
    description: 'Lists the songs with tags, a queue place, a star or the hidden mark that are gone from their place, and where in the Library each one went. Changes nothing: Orfeo moves the marks by itself a few seconds after the Library loads.',
    keywords: 'dev test moved renamed explorer tags queue follow relink' },
  { id: 'devOpenWith', group: 'devtools', name: 'Double click', summary: 'Open a song as the system would.',
    description: 'Opens a song exactly as a double click on a MIDI file in the system would, through the same path.',
    keywords: 'dev test open with double click file association' },
  { id: 'devSupportNote', group: 'devtools', name: 'Support note', summary: 'Show the note and the new-version dot.',
    description: 'Shows the small note that offers ways to support Orfeo, in its usual and Microsoft Store forms, and the dot on the update button.',
    keywords: 'dev test support note store update dot' },
  { id: 'devChoppedNotes', group: 'devtools', name: 'Chopped notes', summary: 'Chop long notes into short ones, to try joining them.',
    description: 'In the open Note Editor, chops every long note into sixteenths (to try Join notes) or into very short ones (to try the Lesson arranger), as a damaged file would arrive. One undo step; nothing is saved unless you press Save.',
    keywords: 'dev test chop join merge split notes editor' },
  { id: 'devFreshWindow', group: 'devtools', name: 'Start fresh', summary: 'Orfeo starts again like a new install.',
    description: 'Closes this window and starts Orfeo with its own empty memory, made new each time: pick a Library, the first read, the first-start tours. Your everyday memory is never touched.',
    keywords: 'dev test fresh install new install first start onboarding clean profile window' },
  { id: 'devReset', group: 'devtools', name: 'Reset Library', summary: 'Forget the Library and what is tied to it, part by part.',
    description: 'Only in a fresh Orfeo (Start fresh). Forgets the Library folder and its readings, tags and favourites, the playlist, tapped tempos and practice history, the parts you tick, after asking. Song files are never touched; a copy goes to Reset backups first.',
    keywords: 'dev test reset library forget tags favourites playlist tempos practice history wipe clear' },
  // ── Reset
  { id: 'resetSettings', group: 'reset', name: t`Reset settings`, summary: t`Every option back to how Orfeo starts.`,
    description: t`Puts every option back to how Orfeo starts, and the first-start tours show again.
Your Library, tags, favourites, tapped tempos, playlist and practice history stay. Turn on Forget my keyboards too to have Orfeo meet your keyboards anew.`,
    keywords: 'reset restore defaults default factory settings start over clear preferences options' },
]

export const SETTING_BY_ID = Object.fromEntries(SETTINGS.map(s => [s.id, s])) as Record<SettingId, SettingInfo>

// ── Quick Settings: the drawing's shortlist, in its order. A { heading }
// entry is a small sub-heading row (the Keyboard group's "Labels"). ─────
export type QuickItem = SettingId | { heading: string }
export const QUICK_LAYOUT: Record<SettingsGroupId, QuickItem[]> = {
  'audio': ['soundEngine'],
  'midi-files-library': ['showDemo'],
  'playback-editing': ['focusMode', 'tapTempo', 'skipEmptyBars'],
  'practice': ['practiceMode', 'stepThrough', 'chordPrompter'],
  'editing': [],
  'notation': ['displaySystem', 'accidentals'],
  'keyboard': ['keyRange', 'showOctaves', 'showNoteNames'],
  'piano-roll': ['rollZoom', 'barNumbers', 'playbar'],
  'appearance': ['appZoom', 'tooltips'],
  'language': [],
  'community': [],
  'reset': [],
  // Settings window only for now
  'midi': [],
  'devtools': [],
}
