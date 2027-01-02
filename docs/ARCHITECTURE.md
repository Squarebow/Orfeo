# Orfeo — Architecture

*Why Orfeo is built the way it is — the decisions, trade-offs, and reasoning a
new contributor needs before changing anything structural.*

This document explains **how the pieces fit together and why**. For build and
release mechanics see [CONTRIBUTING.md](CONTRIBUTING.md); for the user-facing
feature list see the [README](../README.md).

---

## Contents

- [Stack at a glance](#stack-at-a-glance)
- [Process model](#process-model)
- [Directory layout](#directory-layout)
- [Rendering — PixiJS / WebGL](#rendering--pixijs--webgl)
- [State — Zustand](#state--zustand)
- [Audio — three engines](#audio--three-engines)
- [MIDI keyboard input](#midi-keyboard-input)
- [MIDI parsing and foreign formats](#midi-parsing-and-foreign-formats)
- [Music theory — tonal.js](#music-theory--tonaljs)
- [Chord and Scales Explorers — shared logic](#chord-and-scales-explorers--shared-logic)
- [Metadata embedded in the MIDI file](#metadata-embedded-in-the-midi-file)
- [Fix timing and Tap Tempo — beat-grid corrections](#fix-timing-and-tap-tempo--beat-grid-corrections)
- [Hand-assignment engine](#hand-assignment-engine)
- [Trained hand model](#trained-hand-model)
- [Hand colours, track colours and Focus](#hand-colours-track-colours-and-focus)
- [MIDI Note Editor — edit state](#midi-note-editor--edit-state)
- [Practice mode](#practice-mode)
- [Lesson arranger and lesson versions](#lesson-arranger-and-lesson-versions)
- [Score and fingering](#score-and-fingering)
- [Export to audio](#export-to-audio)
- [Piano-roll hit effects](#piano-roll-hit-effects)
- [Auto-update](#auto-update)
- [Note-naming systems](#note-naming-systems)
- [Translations](#translations)
- [Build and packaging](#build-and-packaging)

---

## Stack at a glance

| Layer | Choice | One-line reason |
|---|---|---|
| App framework | Electron + Vite + React 19 + TypeScript | One language end to end; the JS ecosystem has the richest MIDI / audio / music-theory libraries |
| Bundler | `electron-vite` | Clean main / preload / renderer split; 10–100× faster HMR than Webpack |
| Piano-roll rendering | PixiJS 8 (WebGL) + `pixi-filters` | Thousands of simultaneous notes at 60 fps |
| Animation | GSAP | Hit-effect particle systems (bundled under a GPLv3 §7 linking exception) |
| State | Zustand 5 | One global store, minimal boilerplate, first-class TypeScript |
| MIDI parsing | `@tonejs/midi` | Most mature parser in JS; handles format 0 / 1 / 2 |
| MIDI writing / meta events | `midi-file` | Low-level control for editor saves and custom meta events |
| Foreign-format import | `@coderline/alphatab` | MusicXML, Guitar Pro, Capella, and KAR → MIDI |
| GM Synth engine | `jzz` + `jzz-midi-smf` + `jzz-synth-tiny` | Instant playback, zero download; also drives hardware MIDI I/O |
| Samples engine | `spessasynth_lib` (SpessaSynth, AudioWorklet) | SF2 / SF3 soundfont playback for expressive sound |
| Music theory | `tonal` | Chord detection, scales, intervals, inversions |
| Chord-chart export | `pdfkit` | Client-side PDF generation, no native deps |
| Fuzzy search | `fuse.js` | Library search and Chord Explorer filtering |
| Auto-update | `electron-updater` | Windows installer and Linux; not macOS (see below) |
| Styling | Tailwind CSS + CSS custom properties | Utility classes for layout; tokens for theming |
| Icons | `lucide-react` | Consistent single-weight icon set |

> [!NOTE]
> `tone`, `soundfont-player`, and `webaudiofont` still appear in
> `package.json` but are no longer used by `src/` — leftovers from earlier
> audio experiments, slated for removal.

---

## Process model

Electron splits the app into three contexts. Orfeo keeps a strict boundary
between them:

```text
┌─────────────────────────────┐     ┌──────────────────────┐     ┌────────────────────────────┐
│  Renderer  (src/)           │     │  Preload             │     │  Main  (electron/)         │
│  React, all UI, PixiJS,     │ ◄──►│  preload.ts          │ ◄──►│  main.ts                   │
│  Web Audio, Web MIDI        │     │  contextBridge only  │     │  Node.js, fs, dialogs,     │
│                             │     │                      │     │  auto-update, prefs I/O    │
└─────────────────────────────┘     └──────────────────────┘     └────────────────────────────┘
```

| Rule | Why |
|---|---|
| Renderer has **no** direct Node.js access (`contextIsolation` on, `nodeIntegration` off) | Standard Electron security posture — a malicious MIDI file can never reach the filesystem through the UI |
| `preload.ts` exposes a **fixed, explicit** API surface via `contextBridge` | The renderer can only call what was deliberately handed to it |
| File dialogs, reading/writing `.mid`, preferences, soundfont downloads, and update checks all live in **main** | Keeps privileged operations in one auditable place |

<details>
<summary><b>Why Electron and not .NET / C++?</b></summary>

- Web MIDI and Web Audio are built into Chromium — no platform audio drivers to
  ship or maintain.
- WebGL (PixiJS) is available in the renderer with no extra tooling.
- The MIDI, soundfont, and music-theory libraries Orfeo depends on are all
  JavaScript, and the mature ones have no C++/.NET equivalent.
- One language (TypeScript) across the whole codebase lowers the barrier for
  contributors.

</details>

---

## Directory layout

```text
electron/          Main process only — Node.js APIs, filesystem, dialogs, auto-update
  main.ts          App lifecycle, IPC handlers, prefs, demo-folder seeding
  preload.ts       contextBridge surface
  practiceHistory.ts, movedSongs.ts, translations.ts, …   one job each, with a *Test.ts beside it

src/               Renderer process — everything the user sees
  components/       UI, organised by feature area (Keyboard/, PianoRoll/, Mixer/, MidiEditor/, …)
  hooks/            React hooks that own the runtime logic (useAudioEngine, useSamplesEngine, useChordSequence, …)
  store/            Zustand global store (index.ts) — one OrfeoStore interface
  utils/            Pure functions, no React (chordDetection, chordVocabulary, chordSequenceBuilder, trackChordRole, beatGrid, handAssignment, handModel, midiParser, …)
  practice/         Practice mode and the Lesson arranger: listening, waiting, sessions, history, versions, arranging (small zustand stores beside pure logic)
  notation/         MIDI → score (score.ts) and drawing it with VexFlow (draw.ts)
  i18n/             English source texts (locales/en.json) and translator hints
  types/            Shared TypeScript interfaces

public/            Bundled at build time — worklet, demo files, fonts, app icon
scripts/           Build helpers (license generation, hand-engine version check)
docs/              This documentation
build/             NSIS installer assets and script
```

| Folder | Contains React? | Contains Node? |
|---|:---:|:---:|
| `electron/` | No | Yes |
| `src/components/` | Yes | No |
| `src/hooks/` | Yes | No |
| `src/utils/` | No | No |
| `src/store/`, `src/types/` | No | No |

> [!TIP]
> The dependency direction is one-way: `components → hooks → store/utils → types`.
> Anything in `utils/` must stay a pure function so it can be unit-tested and
> reused from any layer.

---

## Rendering — PixiJS / WebGL

The falling-note piano roll is drawn on a single WebGL canvas managed by PixiJS,
not by React or the DOM.

<details>
<summary><b>Why not HTML Canvas 2D or SVG?</b></summary>

- Large scores (orchestral MIDI, 30+ tracks) put **thousands of note rectangles**
  on screen at once, all moving every frame.
- PixiJS batches these into a handful of WebGL draw calls — no frame drops even
  at that scale.
- SVG would create thousands of DOM nodes and repaint constantly; it collapses
  well before that note count.
- Canvas 2D is fine for small files but does not scale to full arrangements.

</details>

React still owns everything **around** the roll (toolbars, panels, modals);
PixiJS owns only the roll surface itself. The two communicate through the
Zustand store and a small set of refs, never by React re-rendering the canvas.

**Where a moment sits on the roll** is decided in one place,
`src/utils/rollGeometry.ts`, and everything on the roll uses it: the notes, the
bar lines, the loop region, hit effects and Note Editor clicks and drags. The
hit line is the playbar (80 % down) or, with the playbar hidden, the top edge
of the docked keyboard. The roll's top edge always shows the same moment ahead
(`VISIBLE_SECONDS` ÷ zoom) either way. So hiding the playbar stretches the
picture down to the keyboard and leaves the notes coming up where they are.
Notes are drawn from the roll's bottom edge to its top edge (`shownTimes`).
Never compute a time↔pixel mapping locally: before this rule the loop overlay
had its own copy, and with the playbar hidden it disagreed with the notes
(issue #61).

---

## State — Zustand

A single store (`src/store/index.ts`, one `OrfeoStore` interface) holds all
app state: loaded MIDI, playback position, per-track settings, keyboard config,
chord-tracking mode, every panel's open/closed flag, note-editor state, and so
on. Feature areas read and write it independently — they are otherwise
decoupled from each other.

<details>
<summary><b>Why not Redux?</b></summary>

- Near-zero boilerplate — a slice is just an object with functions.
- Built-in persistence middleware for user settings.
- Excellent TypeScript inference with no extra typing ceremony.
- Splitting into logical slices needs no reducers, actions, or middleware setup.

</details>

---

## Audio — three engines

Orfeo ships **three independent playback engines**. The user picks one in
**Settings → Audio**; the choice and master volume persist across sessions.
The rest of the app reaches the active one only through `src/audio/engine.ts`
(output delay, mixer, master section), so no code ever assumes "not Samples
means General MIDI".

| Engine | Implementation | Sound | Setup | Best for |
|---|---|---|---|---|
| **GM Synth** | `useAudioEngine.ts` — lazy-loads `jzz`, `jzz-midi-smf`, `jzz-synth-tiny` | General-MIDI wavetable | Instant, nothing to download | Quick playback, low resource use |
| **Samples** | `useSamplesEngine.ts` — `spessasynth_lib` `WorkletSynthesizer` running `spessasynth_processor.min.js` as an AudioWorklet | SF2 / SF3 soundfonts | One-time download (~31 MB for GeneralUser GS) | Musical, expressive listening |
| **Native (beta)**, Windows, Linux and macOS | `src/audio/useNativeEngine.ts` → `electron/audioHost.ts` (utility process) → `native/orfeo-audio` (Rust: FluidSynth + WASAPI on Windows, CPAL on Linux and macOS) | Same SF2 / SF3 sets | Built with the app (`npm run native:build`) | Playing a MIDI keyboard: ~10 ms key → speaker |

**GM Synth** plays through JZZ's built-in `Tiny` synth. It opens a hardware
MIDI-out port only when the user picks one in *Settings → MIDI Keyboard →
General MIDI sound* (`midiSettings.gmOutput`). It never picks the "first port
there is": Chromium hides Windows' GS Wavetable Synth, so with a USB keyboard
plugged in the first output is the keyboard's own port, and songs and live keys
would be sent back to a controller that has no speakers.

**Samples** downloads soundfonts on demand into the app-data folder and caches
them. The catalog (GeneralUser GS, FluidR3 GM, MuseScore General) is data-driven
— adding an entry to the list is enough.

Both engines apply the same per-channel mixer state (volume, pan, chorus,
reverb, mute/solo) and feed the same [hit-effect queue](#piano-roll-hit-effects).

<details>
<summary><b>Design note — why a dedicated preview channel</b></summary>

Chord/scale previews (Lock-a-Chord, the Explorers) play on a reserved MIDI
channel — 14 for GM, 15 for Samples. Its program change is re-asserted before
every preview note, because a real track in the loaded file can legitimately use
that channel during normal playback and would otherwise leave the preview
channel set to the wrong instrument for the rest of the session.

</details>

### Native engine

- **Where it runs:** a Rust engine (`native/orfeo-audio`) wrapped as a Node
  add-on (`native/orfeo-audio-node`, napi-rs), loaded only inside an Electron
  **utility process** (`electron/audioHost.ts`). A crash there restarts the
  sound (`nativeClient.ts` re-starts it and re-sends the song); Orfeo itself
  keeps running. A crash while starting, or a second one within a minute, gives
  up instead: Orfeo goes back to Studio and Settings › Audio says why
  (`onNativeGiveUp`, `fellBack`). On macOS the process starts from the *Plugin*
  helper (`allowLoadingUnsignedLibraries`), whose signature may load the ad-hoc
  signed add-on and FluidSynth. Main only introduces the renderer and the host through a
  `MessageChannelMain`; commands and ~30 Hz status flow over that port. One
  connection is live at a time (`electron/hostConnection.ts`): a reload or a new
  window posts a new `init`, and the *replacement* is what ends the old page's
  engine and its running offline renders — a port's `close` event may arrive
  after the newer port is wired, and cleaning up there would tear down the new
  connection instead. Every port message goes through `ConnectionHolder.post`.
- **Engine:** one audio thread owns WASAPI and FluidSynth (2.6.4 — earlier
  2.6 Windows builds crash with ≥ 8 audio groups). It plays the song from a
  flat time-sorted event list, splitting each period at event times, mixes the
  16 channels itself (song CC7 × fader ÷ the song's first CC7 — `src/audio/songVolume.ts`,
  shared with Samples, which plays the same CC7/CC11 moves; pan is CC10 to
  FluidSynth, which pans each voice — a stereo pair's sides separately — as
  spessasynth does; mute fades; meters). Reverb and chorus are not
  FluidSynth's (both off): each channel's send, level × (the preset's own send
  from the sound set + CC91/CC93) on the channel's L + R, corrected for mono vs
  stereo samples and pan (`sf2.rs` reads the presets' generators;
  REVERB_LEVEL / CHORUS_LEVEL measured against spessasynth), feeds
  `reverb.rs`: a sample-exact port of what Studio plays once a sound set is
  loaded (spessasynth's Dattorro on Hall 2, and its stereo chorus on Chorus 3;
  without a sound set spessasynth's effects are empty, so measure with one).
  Drums stay out of the chorus. FluidSynth's filter takes 3 dB off every
  sound's resonance where spessasynth takes 0.3 dB; a channel offset on the
  filter gives that back (`studio_filter` in `fluid.rs`, reapplied after
  CC121). Parity is measured,
  not assumed: render the same song through both synths and compare each
  part's level, reverb and chorus (local tool, docs/Tools/engine-parity).
  It runs auto-level → compressor → safety limiter (no look-ahead) → tone on the song bus only, then
  a look-ahead brickwall (`Brickwall`, -0.1 dBFS ceiling — where the Samples engine's safety limiter lets peaks reach — 2 ms, song + clicks only), adds live
  keys, metronome clicks (own bus, not on the master fader) and count-in clicks
  on its own clock, and soft-clips. Exclusive mode (~3–4 ms periods; *Low latency*, on only
  while a MIDI keyboard is connected, not saved) with automatic shared fallback. An exclusive stream skips Windows' software
  volume, so when the device has no hardware volume the engine applies the
  endpoint volume and mute itself (polled ~20×/s, before the soft clip); follows the default device, survives unplugs,
  steps its buffer up if the device signals late; MMCSS "Pro Audio" priority.
  Speed check: an exclusive stream counts the frames the device frees on
  on-time wake-ups over 2 s against the clock (`Stats.measured_rate`); more than
  3 % off the nominal rate (a pro interface clocked at another rate than
  Windows' format) and within 1 % of a standard rate, the device is reopened
  exclusive at that rate (`synced`, FluidSynth rebuilt) and checked again. A
  second miss, no standard rate, or still late at the largest buffer, and that
  device gets the shared stream for the rest of the session, with
  `fallback_reason` shown in Settings › Audio and in the MIDI keyboard log.
- **Renderer:** `useNativeEngine.ts` turns store changes into commands
  (song, transport, tempo, transpose, mute/solo, programs, mixer, metronome) and
  schedules only the visuals (key lights, hit effects) delayed by the engine's
  real output delay. Count-in arms the start on the engine clock
  (`armStart`), so the first note is exactly one beat after the last click.
- **Keyboard:** Windows MIDI ports are usually single-client, so the renderer
  keeps Web MIDI (all MIDI Keyboard settings apply) and forwards live keys.
- **JACK (Linux):** Settings › Audio › Output (`nativeOutput`) starts the engine
  with `jack`; `cpal_driver.rs` then plays into a running JACK server, or through
  the system output when none answers or the server stops (`Status.onJack` tells
  which). The server sets the block size, so there's no buffer step-up and
  Shared ↔ Exclusive changes nothing: the stream, and connections made by hand,
  stay. CPAL names the client `cpal_client_<pid>_out`. `ORFEO_AUDIO_HOST=jack` or
  `alsa` forces a host, for testing.
- **Switching away** awaits `stopNative()` — an exclusive stream must be
  released before a Web Audio engine can open the device.
- **Tests:** `native/orfeo-audio` has `orfeo-selftest` (21 numeric checks on
  the real device) and `orfeo-engine` (plays a file, prints the device every
  2 s — the unplug test).

---

## MIDI keyboard input

`src/hooks/useMidiInput.ts` owns the one Web MIDI connection
(`navigator.requestMIDIAccess`). Settings and live device state live in their
own small store, `src/store/midiSettings.ts`, persisted under the
`midiSettings` key of `orfeo-prefs.json`. It's a separate store so that
activity lights and pedal detection don't wake every main-store subscriber on
each key press.

- **Devices.** Windows lists one keyboard as several ports (`MIDIIN2 (…)`,
  `… MIDI`). `utils/midiDeviceNames.ts` cleans each port name to the model name,
  and all ports with the same model name count as one device. The top bar shows
  the device last played; Settings lists them all, with *listen to all / only
  ticked*. The first time a device is ever seen, the Settings window opens on
  *MIDI Keyboard* (once per device, `seenDevices`).
- **Keyboard range.** MIDI never reports how many keys a keyboard has, so any
  connected device with no known range is asked once
  (`components/KeyboardRangePrompt.tsx`): lowest key, then highest. The two
  presses are read in `handleMessage` before the listen filter, so a keyboard
  not listened to can still answer. Ranges are kept per device in
  `keyRanges` (skipped ones in `rangeAsked`); simulated keyboards only for the
  session. The prompt waits for a running tour, and the first-connection
  Settings window waits for the prompt. `utils/keyboardRange.ts`
  `fitKeyboardSize` picks the smallest on-screen size (61 / 73 / 88) holding
  the range, applied once per keyboard played so a size chosen by hand stays.
  Outside practice mode only; practice mode keeps 88 keys.
- **Key lights.** `hooks/keyLightsOutput.ts` lights the player's own keyboard
  with the song notes the on-screen keyboard shows (`activeKeys` /
  `activeKeyColors`, minus the player's own keys), sending only the changes,
  once per burst of note changes (a microtask, so it keeps going with the
  window in the background). Per device (`keyLights`, default from
  `utils/keyLights.ts` `defaultSetup`): *off*, *notes* (note on velocity 1 /
  note off on one channel) or *partykeys* (its open SysEx LED protocol, per-key
  RGB). It sends to the output with the input's model name (`outputFor`).
  Light notes a keyboard echoes back are dropped in `handleMessage`
  (`utils/keyLightEcho.ts`). MIDI access asks for SysEx, falling back
  without it.
- **Note path.** Sound first, display second: the handler calls the engine's
  `liveNoteOn` straight away, then updates `activeKeys` / `midiHeldKeys`. A
  store update runs every subscriber synchronously, and none of that should
  sit between the key and the synth. Touch response, the ignore-light-touches
  floor and the double-note filter run before the sound; a dropped note-on also
  swallows its matching note-off.
- **Pedals and controls.** CC 64/66/67/1/11/7, pitch bend and both aftertouch
  kinds are forwarded on the live channel (15) when enabled. Each one is marked
  *detected* the first time it arrives, because Web MIDI exposes no capability
  list. Unplugging a keyboard or hiding the window releases its keys and
  returns only the controls the keyboard actually moved to neutral, so a song
  track that also uses channel 15 isn't cut off.
- **Live path (Samples).** Every `DynamicsCompressorNode` delays its output by
  a fixed 6 ms look-ahead, measured even at a 1:1 ratio. The master chain has
  two (the user compressor and the safety limiter), so routing live notes
  through it costs 12 ms. The worklet has one output per channel (0 = effects,
  1–16 = channels 0–15). Output 16 (channel 15) goes to its own gain → tone →
  zero-delay soft-clip path, unless *Live playing response* is *Balanced* or
  the loaded song has a real track on channel 15 (`applyLiveRouting`). The
  AudioContext is created with `latencyHint: 'interactive'` explicitly;
  *Stable* uses `'playback'`, measured at +10 ms, from the next start.
- **What can't be lowered in the app.** Chromium on Windows uses shared-mode
  WASAPI with a 10 ms buffer. Asking for less (`latencyHint` numbers,
  `--audio-buffer-size`, low-latency feature flags) measured no change, and the
  rest of `outputLatency` is the Windows mixer and the driver. *Audio delay
  offset* adds to the measured output delay for alignment only (key lights,
  count-in, tap reading). It never claims to make sound earlier.
- **Diagnostics.** `utils/midiDiagnostics.ts` records, per note, the event's
  receive timestamp → handler start, and handler start → synth call. Settings
  combines these with the synth block (128 samples), the chain delay and the
  measured output into *Key → speaker*. *Save log…* downloads all of it as JSON
  for bug reports.

---

## MIDI parsing and foreign formats

| Task | Library | Notes |
|---|---|---|
| Read a `.mid` / `.midi` file into a note model | `@tonejs/midi` | Handles all format types; wrapped by `src/utils/midiParser.ts` |
| Write edited files, inject custom meta events | `midi-file` | Byte-level control the high-level parser does not give |
| Import MusicXML / Guitar Pro / Capella / KAR | `@coderline/alphatab` | `src/utils/foreignFormatImport.ts` converts to MIDI, cached next to the source as `<name>_ORFEO_IMPORTED.mid` |

`midiParser.ts` also reads Orfeo's own meta events (see next section) so a file
re-opened in Orfeo restores its key, track names, colours, and edit history.

alphaTab keeps a piano/organ's whole grand staff on one track and one shared
channel (`playbackInfo` lives once per `Track`, not per `Staff`), and never
writes a track-name meta event at all — unlike a notation program's own MIDI
export, which always splits a grand staff into two tracks. Before generation,
`foreignFormatImport.ts` splits any multi-staff piano/organ track into one
track per staff, each kept on the track's original channel, and sets the
output file to SMF Type 1 (`MidiFileFormat.MultiTrack`) — alphaTab defaults to
Type 0, which would otherwise multiplex same-channel tracks back into one
indistinguishable stream on write. This restores the shape
`findStavePairs()` (see "Hand-assignment engine" below) looks for, so an
imported file's hands come from its staves exactly as a native MIDI export's
would, instead of falling back to the generic per-track guess.

`src/utils/importPlayback.ts` corrects what alphaTab gets wrong for playback of a MusicXML file: cue-size
notes in a keyboard part are played, a bar longer than its time signature keeps its length, and loudness marks
and hairpins apply from where they are written, on every staff of the part. Raise `MUSIC_VERSION` with any
change here, so existing converted copies are offered an update.

`src/audio/songLevel.ts` levels a song that is far too loud or too weak. It is applied only where sound is made
(GM bytes, Studio, Native, exports), never to `_raw`, the notes or anything saved.

---

## Music theory — tonal.js

`tonal` powers chord detection, note spelling, scales, intervals, and
inversions. It is used live (the chord name above the keyboard) and throughout
the Chord and Scale Explorers.

**Chord detection** — the live chord name above the keyboard.
`src/hooks/useChordSequence.ts` picks which track(s) feed the detector per the
tracking mode; `src/utils/chordSequenceBuilder.ts` does the detection
(beat-synchronous pitch-class analysis matched against a curated common-chord
set, in `src/utils/chordVocabulary.ts`); `src/utils/trackChordRole.ts` scores
tracks to find the chord instrument for Auto mode.

| Mode | What it follows |
|---|---|
| **Auto** | Detects from all non-drum tracks except the bass and any monophonic melody line — the full harmonic bed, so it never goes blind when one instrument rests. Default. |
| **Harmony** | All non-drum tracks pooled |
| **Follow Instrument** | Scoped to one GM group (persisted) or one track in the current file (per-file); falls back to Harmony |

The mode only chooses the track scope. A single persisted **chord sensitivity**
value (`store.chordSensitivity`, 0–1, default 0.4) is passed straight to
`buildChordSequence` as `sensitivity` and controls how finely the beat is split
into separate chords — same knob for every mode.

Detection is restricted to a curated set of common chord types
(`chordVocabulary.ts`); tonal.js's full dictionary is only consulted, via
`chordDetection.ts`, for the paused right-click / Chord Explorer paths and only
surfaces an exotic name when nothing common fits.

---

## Chord and Scales Explorers — shared logic

The two Explorers (`ChordExplorer.tsx`, `ScaleExplorer.tsx`) are separate
windows, but everything they have in common runs through the same code, so a
change to one rule lands in both:

| File | What it owns |
|---|---|
| `src/utils/explorerShared.ts` | Progression list + rotations (`ALL_PROGRESSIONS`), `resolveProgressionStep` (a step's chord = key + semitone offset, quality from the numeral as written, optionally re-voiced by a Style), playback speeds, the 61-key range, the starting register (`explorerLowRoot`, roots in C3–B3 moved by the octave control), inversion stepping, `ringChord` (clicked chords, pedal-like ring), `strikeStep` (rolled sequence steps), `inversionOf`, `explorerKeyColors` (amber + chord root in pink), `captureStruckShape` / `restoreStruckShape` (the inversion ↺: back to the shape before the first arrow press, octave-shifted), the voicing-mode icons |
| `src/utils/voiceLeading.ts` | `nextVoicing` / `voiceProgression` — the three voicing modes: **Roots** (root position, rising, wraps back to the anchor octave), **Climbing** (inversions stepping upward, restarts low past a ceiling), **Smooth** (least movement, pulled to a home position) |
| `src/utils/starmap.ts`, `src/components/Starmap/`, `src/hooks/useStarmapMorph.ts` | Scales Explorer's Starmap view — made available by Settings › Appearance (`store.starmapEnabled`), shown by the explorer's own STARMAP switch (session state, Circle of Fifths default). Glide: `pairVertices` (shared notes stay, rest least-arc matched), OKLab `mixColour`, ≤400 ms and ≤60 % of a progression step, reduced-motion snap. Held MIDI chords (`store.midiHeldKeys`, written only by useMidiInput) of 3–6 notes take over the star while held (40 ms settle), drawing only. 12-note chromatic ring drawn in the Circle of Fifths' slot, chord star from the explorer's lit chord (`litChord`, set beside each struck chord), scale outline, blue note (`ScaleDef.blueNote`), note colours `PITCH_CLASS_COLORS` (utils/colors.ts). Keys picked through the same `pickKey` as the wedges |
| `src/utils/genreVoicing.ts` | Chord Explorer Styles (9) — numeral × quality → richer chord type, Classic chord where a Style has none; `isTritoneSub` (Ipanema: a V resolving down a fifth → ♭II7♯11). Style chords missing from the curated tile list resolve from the full chord dictionary |
| `src/components/ExplorerOctaveControl.tsx` | Octave ˄ ˅ ↺, writes the shared `store.explorerOctave` (session-only) and moves lit keys with it |
| `src/hooks/usePlayedNotes.ts` + `readPlayedNotes` / `keyWentDown` / `scalesThatFit` in `explorerShared.ts` | Listening to the keyboard: 3+ different held notes (`store.midiHeldKeys`) are read `PLAYED_SETTLE_MS` after the last key goes down; letting go keeps the reading. The Chord Explorer names and selects the chord in the voicing played, silently (`showVoiced`, shared with "Open in Chord Explorer"), switching tier and lifting a notes / hand filter or search that would hide its tile; notes that make no chord light up with their names instead. Both write it with `playedLabel` (slash chord + "1st inv" when inverted, held notes low to high); the Scales Explorer's info row names it and lists the scales it fits (major and natural minor keys first, then keys on the chord's root, then nearest on the circle of fifths), click one to choose it. Off while the Explorer plays a progression |

Shared store fields: `progressionVoicing` (persisted), `colorRootNoteEnabled`
(persisted, the "Accent root note" switch), `explorerOctave` (session-only).

Scales Explorer specifics: each tile's voicing comes from running the whole row
(plus the octave tile) through `voiceProgression` under the current mode, so
tiles, the "Chords in the Scale" run and the keyboard always agree. Blues
scales define their tiles explicitly (`ScaleDef.chords`) as chords played over
the scale rather than stacked from it. Progressions play as written, so a step
can fall outside the selected scale; a step matching a tile lights that tile.
Layout: explorer area (circle, tiles, info row) on the left, a settings
column on the right (`SettingRow`: control left, title + description right).
The window opens where it was last dragged (`explorerPositions` in the store,
saved with the prefs, kept inside the app window by `explorerPosInWindow`), the
first time centred with its bottom edge measured onto the keyboard's chord
header (`defaultPos` + a one-shot layout effect). Content changing size moves
only the bottom edge; `useKeepBottomOnScreen` nudges the panel up just enough if
that edge would leave the window. Both Explorers work the same way.

Every draggable floating window carries `app-no-drag` on its root: the top
bar is the window's drag region, and Electron gives that region the click
even when a modal is drawn on top of it.

Chord Explorer specifics: tiles are root position from the anchor octave,
except in Smooth, where a tile clicked while a chord is lit takes the nearest
voicing to it.

---

## Metadata embedded in the MIDI file

Orfeo writes its own state **into the `.mid` file** as MIDI text meta events,
rather than into a sidecar file in app-data.

| Meta event | Holds |
|---|---|
| `ORFEO_KEY:` | Detected / user-set key signature |
| `ORFEO_TRACK_NAME:N:` | Per-track rename from the Playback Editor |
| `ORFEO_TRACK_COLOR:N:#hex` | Per-track colour |
| `ORFEO_TRACK_MUTED:N:` / `ORFEO_TRACK_VISIBLE:N:` / `ORFEO_TRACK_KEYBOARD:N:` | Per-track mute, eye and key lights |
| `ORFEO_HAND_MAP:N:` | Which hand plays each note of a track (run-length encoded) |
| `ORFEO_HANDS_APPROVED` / `ORFEO_HANDS_UNCHECKED` | The hands were approved (the song is a lesson), or not checked yet |
| `ORFEO_FINGERS:N:` | The player's finger numbers on a track |
| `ORFEO_ARRANGED:` | A version Orfeo arranged: which kind, and the original's file name (never its folder) |
| `ORFEO_SOURCE:` | The file came from another format (e.g. Guitar Pro) |
| `ORFEO_HISTORY` | Full edit history — every editor / mixer / tempo-key save |

<details>
<summary><b>Why embed instead of a sidecar file</b></summary>

An app-data sidecar was silently orphaned whenever the user switched between the
installed and portable builds, or did a clean uninstall. Embedding the data as
meta events makes it **part of the file** — it travels with the file to any
machine and survives any install change. The technique round-trips cleanly
because unknown text meta events are preserved by every conformant MIDI parser.

</details>

Edited files are saved as **`<name>_ORFEO_v{N}.mid`** (first edit is `v1`) inside
the library folder's `Orfeo/` subfolder — the original is never modified. A
change to the music makes the next version: a track deleted, split or merged;
notes added, deleted, moved, repitched, resized or made louder or softer; tempo
or key saved into the song. Anything else (instruments, colours, names, shown /
lights / mute, the Mixer, which hand plays a note) saves into the same
`_ORFEO_vN` copy. One place decides: `saveOutputPath` in `electron/main.ts`,
with the rule in `src/utils/orfeoVersioning.ts`.

---

## Settings — Setup and the Settings window

Every setting is defined once and drawn in two places: **Setup** (the left
panel's second tab, the everyday shortlist) and the **Settings window** (a
portal modal with every setting). Both read and write the same store fields,
so nothing is duplicated.

```text
src/components/Settings/
  catalog.ts        Words only: the 9 groups (name, intro, manual URL, and
                    optional tabs: MIDI Keyboard splits its cards into three,
                    two columns across), every
                    setting's name, one-line summary (Setup) and description
                    (window), search keywords, and QUICK_LAYOUT — which
                    settings Setup shows, in what order
  defs/*.tsx        Controls only, one file per group: each setting's control
                    (switch / buttons), optional at-a-glance line (both places),
                    follow-up options (window only), rich description
  SettingCard.tsx   A window card       QuickRow.tsx       A Setup row
  SettingsWindow.tsx  The window        QuickSettings.tsx  The Setup tab body
  search.ts         searchSettings(), gridColumns() — pure, unit-tested
  controls.tsx      Shared pieces (Switch, OptionBtn, steppers, UpdateButton…)
```

- **Adding a setting:** a catalog entry (same `id`) + a def in its group file
  (+ an id in `QUICK_LAYOUT` if it belongs in Setup). `catalogTest.ts` checks
  every catalog entry has a def and vice versa.
- **Store:** `settingsWindowOpen` / `settingsWindowGroup` (session only),
  `openSettingsWindow(group?)` (`Ctrl` `,`, Setup's arrows, Open settings) and
  the saved `samplesIntroduced` flag (first Samples pick opens the window).
- **Size and scale:** the window is laid out at its designed 1000 × 640 and
  scaled as one piece with CSS `zoom` (`frameZoom` = the tighter of width and
  height against that size, 1–2×), so every card, text and control grows in
  proportion and the layout never changes. The frame (screen px) is moved by the
  header and resized by any edge (one side) or corner (keeps proportions);
  double-clicking an edge resets it. It opens at up to 85 % of the app window, is
  kept below the 44 px title strip, and is saved as `settingsWindowFrame`.
  Geometry is pure and tested in `utils/settingsFrame.ts`. Popups opened from
  it (tooltips, dialogs) are portals outside the zoom: right place, usual size.
- **Shared hooks** for state both places show: `useSoundfonts` (sound sets,
  Samples loading), `useUpdateCheck`, `useAppZoom`. The update-status and
  sound-set-progress IPC channels allow only one listener each, so their
  services (`useUpdateService`, `useSoundfontService`) are mounted once, in
  `App.tsx`.

---

## Skip empty bars at the start

Settings › Playback (`skipEmptyBars`, with `keepDrumCountIn`). Every song
handed to the store goes through `prepareSong` (`utils/prepareSong.ts`) in
`setMidi`, once (it's idempotent):

- `findLeadCut` (`utils/leadCut.ts`) finds the first bar to keep on the song's
  grid — the Tap Tempo grid when the song has a correction. The music starts
  in the first bar with notes that isn't a plain drum-click bar; with
  `keepDrumCountIn` the last one or two click bars before it stay. Whole bars
  only; nothing happens unless a whole bar would go.
- `trimSmfLead` (`utils/smfLead.ts`) cuts the song's bytes at that tick:
  notes before it go; programs, controllers, names and other set-up move to
  tick 0. Of tempo, metre and key only the one in force at the cut is kept
  (none if the music sets its own on the cut); text, lyrics, markers and cues
  in the skipped bars go (those at tick 0 stay). `prepareSong` moves the cut
  back to a note played up to 5 ms early for the first beat, and never lets a
  track (e.g. a separate click track) end up empty — the parser numbers only
  tracks with notes, and the main-process saves map those numbers onto the
  file read from disk. The song is parsed again from
  those bytes, so GM (which plays `_raw`), Studio, Native, the roll, the bar
  grid, Count-in, chords and exports all see one shortened song.
- The file's own bytes stay on the song as `_origRaw`, with `_leadTick` /
  `_leadSec`. `songKey` is always computed from `_origRaw`, so per-song data
  matches whether the switch is on or off. Tap Tempo corrections are stored
  in the file's own seconds: `setMidi`/`reapplyCorrection` convert them with
  `correctionToSong`, `setSongCorrection` converts the open song's back with
  `correctionToFile` (segments in the skipped bars survive), and readers use
  `currentCorrection(state)`.
- Saves keep the lead-in: the main-process saves re-read the file from disk;
  the Note Editor's save rebuilds the original around the edited notes
  (`restoreLeadForSave`). Changing either switch with a song open re-reads it
  from `_origRaw` (`utils/reloadOpenSong.ts`, after the usual unsaved-edits
  questions). Exports of songs that aren't open go through `prepareSong` too
  (`exportAudio.ts` `loadSong`). The chord transcript PDF and the chord-audit
  scripts read files as they are.
  The store keeps `skipEmptyBars` and `chordTranscriptionEnabled` from being
  on together (each setter switches the other off), so chart bar numbers
  never disagree with the roll.

---

## Fix timing and Tap Tempo — beat-grid corrections

Some files carry wrong tempo metadata while their notes are timed correctly.
Fix timing (found by Orfeo) and Tap Tempo (tapped by the player) replace only
the **beat layer** of the parsed file — `_beatTimes`,
`_barTimes`/`_barStarts`, `_tempoMap`, `_timeSigMap` — from a chosen point
onward. Every consumer (piano-roll bar lines, metronome, bar counter, BPM /
time-signature readout, chord detector) already reads those fields, so none of
them needed changes. Note times, audio, and `bpm`/`originalBpm` (the speed
control's ratio) are never touched.

| Piece | File | Role |
|---|---|---|
| Tap fit | `src/utils/tapTempoFit.ts` | Taps → one steady period + the time of beat 1; missed / doubled / stray taps rejected |
| Snap to notes | `src/utils/tapRefine.ts` | Searches ±2% tempo / ±80 ms phase around the fit for the grid that best matches weighted note onsets (kick, snare, bass heaviest); keeps the taps if the notes don't clearly line up. `matchFileBeat` detects taps sitting on the file's own beats at ×1 / ×2 / ×½ |
| Repeat hint | `src/utils/repeatHint.ts` | From the tapped beat, finds music that repeats over a length the bars on screen can't fit and suggests bar lengths in the Tap result |
| Copy bars | `src/utils/copyBars.ts` | Lines the notes of two versions up into a time map and carries the good file's beat layer across it (`TempoSegment.map`) |
| Grid rewrite | `src/utils/tempoCorrection.ts` | `TempoSegment`s (start, anchor, period, beats per bar) → rewritten beat layer; a segment with `snap` passes the file's own bars / time signatures through and only rescales the tempo number (double-time files) |
| Finder | `src/utils/fixTiming/finder.ts` (+ `beatSigns`, `speedSigns`, `weights`) | Beats, beats per bar and every 1 from the notes alone: onset curve → likely tempos → a tracker that follows each → bars. The weights were measured on songs with known beats; don't tune by ear |
| How sure | `src/utils/fixTiming/sure.ts` | Listens four more times, slightly differently; stretches where the readings agree are sure, the rest are places to check |
| Other choices | `src/utils/fixTiming/choices.ts` | *Count 1 of 4*: other beats, likeliest first, and the same beat in another metre last |
| Found bars | `src/utils/fixTiming/bars.ts` | Beats put on their notes, moving the 1, tapping one place, and the result as a `TempoSegment` (`map`, `found`, `check` = places still open) |
| Worker | `src/utils/fixTiming/finderClient.ts`, `fixTiming.worker.ts` | Off the main thread, in three steps (bars, places, choices); started early for a song with the amber dot |
| Fix timing session | `src/utils/fixTimingSession.ts` | The panel's actions, in the same `tapSession` as Tap Tempo; `tapping` only while one marked place is tapped |
| Session | `src/utils/tapTempoSession.ts`, `src/hooks/useTapTempo.ts` | Arm → tap (Space / MIDI note-on) → result → keep / adjust / cancel; taps stamped in *heard* time (output-latency compensated) |
| UI | `src/components/Transport/TapTempoPad.tsx`, `FixTimingPanel.tsx` | FIX button, Fix timing panel, Tap Tempo result, right-click list of what's kept |

Corrections are stored in the app prefs (`tempoCorrections`), keyed by a hash
of the file's bytes (`src/utils/songIdentity.ts`), so they follow a file
through renames and moves without modifying it; saving a new `_ORFEO_vN`
version carries the correction over (rescaled when a speed change is baked
in). `store.setMidi` applies a song's correction on load; `setBeatGrid` swaps
the grid live during a preview without restarting playback, and the
metronome re-maps its scheduling position by time when the beat array changes
(`src/utils/metronomeResume.ts`).

**Tempo warnings** (`src/utils/tempoTrust.ts`) reuse the same note-onset
weighting. Per 20 s window they compare the share of the file's beats that
land on a strong note against the best steady beat the notes suggest (inter-
onset histogram candidates, phase + ±2% tempo search). A song is flagged only
when the file's grid misses **and** a steady beat clearly fits through most of
the song. A song whose notes fall anywhere between the file's beats, window after
window, is flagged too (`playedFreely`, `free` in the result): it was recorded
without the file's bars, so they mean nothing, and Fix timing can find real ones. Library songs are checked in the
background (`src/utils/tempoTrustScan.ts`, `src/hooks/useTempoTrustScan.ts`)
from a lean parse (`src/utils/tempoTrustAnalyze.ts`) sharing the parser's grid
builder (`src/utils/beatGridBuild.ts`); results are cached by song key with a
path → size/mtime index so unchanged files are never re-read.

**Count-in** (`src/utils/countIn.ts`, `src/utils/countInRunner.ts`,
`src/hooks/useCountIn.ts`) plans N bars of clicks on the effective beat grid
extended backwards (empty lead-in skipped, pickups respected, mid-song starts
counted into the bar), schedules them on the metronome's shared AudioContext,
and has the sound engine prepare itself during the clicks (the GM engine
pre-builds its JZZ player via `__orfeoPrepareStart`). Playback is started
early by the engine's learned start-up time so the first note lands one beat
after the last click; the metronome is handed the same audio-clock anchor
(`setMetronomeAnchor`) so song clicks continue seamlessly. Only user-started
plays count in (`usePlayback.play`), never scrub blips or loop wraps.

---

## Hand-assignment engine

`src/utils/handAssignment.ts` decides which hand plays each note, one
keyboard instrument at a time (`assignHandsByTrack`, used by the parser and the
Playback Editor's save):

- **Staves first.** `findStavePairs` finds the two tracks a notation program
  writes for one two-staff instrument: named for the hands (RH / LH, treble /
  bass), or the only two keyboard tracks on one channel, or the only two with
  one name, and in both of the last two cases clearly apart in register and
  hardly ever striking the same key together. Upper staff = right hand, lower
  = left, confidence 1, never second-guessed.
- **Every other keyboard track is its own instrument** (an organ, a second
  piano, MuseScore's chord-symbol track) and gets its own hands from
  `assignHands`. Tracks are never pooled across instruments.
- **`assignHands(notes)`, one stream:** a stream that is visibly two tracks of
  one instrument is labelled by average pitch; a single melodic line (two notes
  sounding together less than 15 % of the time) goes to one hand by register;
  anything else gets a **moving dividing line**: at each moment the line is
  pulled toward the gap between the low and high group of the notes 1.5 s
  either side (or, for an oom-pah / stride left hand — bass, chord and melody
  as three groups, the bass and chord taking turns — above the chord),
  register decides when one hand plays alone, and a Viterbi pass
  balances that pull against how far the line moves, each hand's stretch and
  finger count, and how often two neighbouring chord notes at that interval
  belong to different hands. Confidence is the cost margin to the cheapest path
  that splits the moment's notes differently.

Accuracy is measured with the local hand audit (`scripts/hand-audit/`,
gitignored: two-staff scores whose staves are the answer). Change the engine
only against it, across all files, never for one song.

Since 2.0 a piano part shows its hands in two colours wherever it appears (the
old Practice / Performance presentation modes and the moving split line are
gone); the trained model below gives the final reading for one-stream parts.

> [!IMPORTANT]
> The engine has a version constant, `HAND_ENGINE_VERSION`.
> `scripts/check-hand-engine-version.mjs` runs on every `dev` / `build` and
> fails the build if the constant was not bumped after the algorithm changed —
> so files carrying stale hand tags can be detected and re-analysed. A stale
> saved hand map keeps the notes the user moved by hand (`handsToRestore`);
> only the computed ones are worked out again.

## Trained hand model

`src/utils/handModel.ts` is a small bidirectional recurrent network (GRU, 2
layers, 64 hidden, 22 inputs per note, about 120,000 weights) that reads a
one-stream piano part note by note, forwards and backwards, and gives each
note a hand and a confidence. It runs after `assignHands`'s dividing line
(`setSecondHandReader` in `handAssignment.ts`) and sees what the engine thinks
of every note (`handModelFeatures.ts`), so it corrects the rules rather than
replacing them. Staves from a notation export are never re-read.

- **Weights** ship in `src/utils/handModelWeights.ts` (half precision, base64,
  about 312 KB) and run in plain TypeScript: no download, no native module, the
  same result on every system. The model's name is part of every cache key, so
  a new model reads afresh.
- **Training** happens offline on the developer's machine (PyTorch scripts,
  not in the repo) on PDMX solo-piano scores marked public domain or CC0, two
  staves flattened into one track and made as messy as real MIDI files. See
  `THIRD_PARTY_LICENSES.md` → *Hand reader training data*. On music it never
  learned from (578,205 notes) it puts 96.7 % of notes in the right hand,
  against 90.5 % for the rules alone.
- **Speed:** a long song takes too long to read on every open, so every
  reading is cached (`handReadCache.ts`, saved with the settings) and the
  Library is read once in the background a few seconds after start
  (`practice/handPrescan.ts`, one song at a time in a worker, pausing while a
  song plays).
- **Where it's unsure** feeds the Lesson arranger: the least sure places
  (`handCheck.ts`) are the passages the player is asked to check.

---

## Hand colours, track colours and Focus

**Hand colours** (Settings › Appearance, `store.handColorLH` / `handColorRH`,
persisted). `src/utils/handPalette.ts` holds the defaults, the ready-made pairs
(`HAND_PRESETS`; all but Orfeo's own checked with a colour-blindness
simulation) and `applyHandColors`, which overrides `--hand-lh` / `--hand-rh` on
`:root` so everything drawn with `var()` follows at once. Canvas code reads
`handHex()` instead: the piano roll refreshes its cached numbers from the store,
and `hitEffectQueue.ts` drops its resolved-colour cache when
`handPaletteVersion()` changes. Amber (tools), the Explorers' root accent
(`--accent-root`) and the compressor knob have their own tokens and never
follow. A piano or organ track on a hand colour, or on Orfeo's default blue or
pink (which older saved versions store), switches with the pair: on load
(`setMidi`) and live (`setHandColors`), via `followedHandColor`.

**Starting track colours** (`src/utils/colors.ts`). The first two piano-family
tracks take the hand pair, a third amber. Every other track takes
`distinctTrackColor`: from `AUTO_TRACK_COLORS` (nine tones clear of the default
hands, amber and each other, minus any too close to the current pair), the one
farthest from the hands and from the colours already given out. Deterministic
per song. `TRACK_COLOR_PALETTE` remains the user's picker palette.

**Focus** (Tracks panel / Mixer, `store.setTrackMuteFilter`, `focusActive`).
`focusRole` (`src/utils/keyboardGroups.ts`) sorts tracks into keys (GM 0–7,
16–21, 23: pianos, organs, accordions — heard and shown), rhythm (bass and
drums — heard, hidden) and the rest (muted and hidden). Each track's mute and
visibility are saved on the way in and restored on the way out; loading a
song clears Focus.

**What shows: one rule** (`isShown`, `src/utils/trackShown.ts`): eye on, not
muted, and the soloed track when one is soloed. The piano roll alone asks
`isOnRoll`: the same rule, unless **Muted tracks stay on the roll** (Settings ›
Playback, `mutedOnRoll`, off by default) is on — then mute only silences a
track and its notes stay on the roll. `trackShown.ts` keeps its own copy of
that setting (`syncMutedOnRoll`, set by the store's setter) for the drawing
loop. Everywhere else — the keys lit
during playback in all three engines (plus `showOnKeyboard`), Reflect on
keyboard and Step Through (`src/utils/stepThrough.ts`) — uses `isShown`, so a
muted track never lights keys or lands a step. What sounds is mute and solo only — the eye never affects it, so
a hidden track plays along as accompaniment without showing anywhere. Mute and
solo never switch the eye itself (`setTrackMuted`, `muteGroup` only set
`muted`); Focus is the one feature that sets both on purpose, and its hidden
bass and drums never land a step.

---

## MIDI Note Editor — edit state

Edits run as commands on `NES.history` (`src/utils/noteEditorHistory.ts`).
A command lists the existing notes it changes in `touched`; the white
"edited" outline (`NES.editedNotes`) is rebuilt from the commands still
applied (`NES.syncEditedNotes`) after every push, undo and redo, so undoing an
edit also clears its mark. The velocity lane shows a note's value in a hover
label that follows a drag live, and paints the bars of notes selected on the
roll in amber.

The piano roll's canvas setup in `PianoRoll.tsx` is asynchronous (`app.init`).
A `disposed` flag set by the effect's cleanup stops a setup that finishes
after its cleanup — which React's development double-run produces — from
building a second, invisible roll; the cleanup also removes the window key
listener.

---

## Practice mode

`src/practice/practiceMode.ts` turns the open song into a practice screen and
back. Going in saves every track's mute / eye / lights, the keyboard size, the
panels, tempo and key; leaving restores them exactly. Nothing in practice mode
writes to the song: tempo, key, *Hands apart*, *Octave in* and the mix are
practice-only state.

The pieces, each in its own file with a small zustand store where the UI needs
one:

- **Listening** (`listen.ts`, `matcher.ts`): every key pressed is placed in the
  song at the moment the music had reached and paired with the nearest unpaired
  note of the same pitch close enough in time; otherwise it's extra, and an
  unpaired note the song has passed is missed. `matcher.ts` is pure — no store,
  no clock — and tested on its own.
- **Waiting** (`waiting.ts`, `StepWaiter` in `matcher.ts`): the song plays up to
  the next notes and holds there until all of them are down, in any order.
- **Takes, sessions and history** (`take.ts`, `session.ts`,
  `electron/practiceHistory.ts`): a take runs from Play (or a jump, or a loop
  round) to a stop. Its numbers — never the sound — are kept per song in
  `<userData>/practice/`, one small file per song plus an index keyed by the
  song's place in the Library, so renames and moves in Orfeo only rewrite the
  index. Songs moved outside Orfeo are found again by their notes
  (`electron/movedSongs.ts`, `utils/songIdentity.ts`).
- **The loop's lead-in bar** (`leadIn.ts`): with it on, a round plays from a bar
  before `loopStart`, which stays the first bar that counts. Anything that sends
  the song to the loop's start uses `loopPlayStart()`. Notes in the lead-in are
  still paired, but the matcher's numbers, the take and its waits leave them out.
- **Review and progress** (`review.ts`, `progress.ts`, `SessionPanel.tsx`): read
  only from what history already keeps. Progress compares like with like —
  the same way of playing, hand, level and waiting.
- **Lighted keyboards** (`practiceLights.ts`): in practice mode only the
  player's notes light, a moment early; outside it the keys show the song as it
  sounds (`hooks/keyLightsOutput.ts`).
- **Keyboards shorter than the song** (`keyboardReach.ts`): notes past the ends
  are counted and never waited for, or moved an octave in.

A song is a **lesson** when its piano is two tracks, one per hand, and the hands
carry the approved mark (`ORFEO_HANDS_APPROVED`, `utils/handMetadata.ts`). `currentSongPractice()` reads that state;
`scanReady.ts` and `sameSong.ts` fill the practice queue with one version of
each ready song.

---

## Lesson arranger and lesson versions

`src/components/LessonArranger/` is the UI; the decisions are pure functions in
`src/practice/lessonArranger.ts` (which step a song needs, and the song as it
would be after step 1's choices). The steps: the piano part (which tracks, a
sound fixed, tracks joined), the hands (`arrangerHands.ts`: the least sure
places, looped one by one on the main piano roll), listening through
(`listenThrough.ts`), and Ready.

- **Originals are never changed.** Everything saves through the same
  `_ORFEO_vN` path as the Note Editor.
- **Arranged versions** (`arranger.ts`, `arrangeSong.ts`, `rebuildSave.ts`):
  *Simple piano* and *Melody on top* are rebuilt from the band, always from the
  original, and saved as their own lesson files marked with `ORFEO_ARRANGED`.
  `songVersions.ts` switches between versions in practice mode, keeping the
  place by bar. A song whose playing tracks are all piano (`pianoAlone`) offers
  no arranged versions: they're arranged from other instruments.
- **Checks before a lesson** (`songCheck.ts`, `timingCheck.ts`): plain rules a
  musician would use (duplicate tracks, impossible re-strikes, chopped notes, a
  drifting tempo, a wrong metre). None blocks practising.
- **Edit the lesson** (`lessonEdit.ts`, `NoteEditor/LessonEditSection.tsx`):
  notes, hands, fingering, tempo and key in one place; Save makes one new
  version that is still a lesson, Cancel puts everything back.

---

## Score and fingering

- **MIDI to score** (`src/notation/score.ts`): note places are read in beats, so
  tempo changes don't matter; swing written straight, triplets, held notes as a
  second voice, and *As written* / *Simplified* quantising. Pure and tested.
  Every half beat gets the coarsest grid its notes sit on (sixteenths, sixteenth
  triplets, thirty-seconds, sixty-fourths), strictly, so grace notes and
  hand-played notes don't turn into fast ones. Rolled chords start together
  (`rollsTogether`), and a quick slide from the next key is a grace note. The
  rules were measured against printed piano sonatas and pop, rock, jazz and film
  scores.
- **Page layout** (`src/notation/draw.ts`): every bar has the same width and every
  line the same room for clef and key (`barWidth`, `lineHead`); one number of bars
  per line for the whole song, fewer when they're full (`barNeed`, `barsFit`).
  Staff and bar lines are drawn once, on whole screen pixels. The pedal line is
  Orfeo's own (`pedalSpans`): VexFlow's refuses a press and release between two notes.
- **Imported scores** (`src/notation/written.ts`): opening MusicXML, Guitar Pro
  or Capella keeps the file's own notation (names, values, voices, clefs, keys,
  grace notes, articulations, and slurs, dynamics and pedal for later)
  in the converted MIDI as `ORFEO_SCORE:i/n:json` text marks, so every saved
  version still has it. `matchWritten` compares it with the song's notes as they
  are now, bar by bar and hand by hand (tempo and key may have changed): bars that
  match are drawn as the file writes them, the rest by the rules above.
- **Drawing** (`src/notation/draw.ts`, VexFlow): one system per line, both
  hands braced. `fitPage` gives each line only the room its own notes need and
  scales the page to fit. A chord's finger numbers stand in one row above (right
  hand) or below (left hand) the notes.
- **Fingering** (`src/utils/fingering.ts`): the player's numbers are saved in
  the song as `ORFEO_FINGERS` without making a new version. An imported score's
  own numbers become the notes' numbers the same way (`writtenFingers`, keyboard
  parts, not Guitar Pro); a copy converted before that gets them beside the file
  when its original is opened (`attachFingers`), its bytes unchanged. **Suggested
  fingering** (`practice/suggestFingering.ts`, off by default) is a
  shortest-path search over every possible finger per note, weighted by the
  ergonomic rules of Parncutt et al. (1997); suggestions are never saved and
  always lose to the player's own numbers.

---

## Export to audio

Library right-click → `ExportAudioDialog` → `exportToAudio` (`src/audio/exportAudio.ts`),
behind the `exportAudioEnabled` setting.

- **What plays** — `buildExportSong` (`src/audio/exportSong.ts`) turns a parsed
  song + a version into an `ExportSong`: time-sorted events in seconds (notes,
  pedal, song CC7/CC11, program switches — the content `sendSong()` sends the
  live Native engine), each channel's mix and the master settings. *original*
  = the file as written; *focus* = `focusRole` keys/rhythm tracks; *heard* =
  mutes/solo, tempo ratio, transpose (drums excluded), panel instruments,
  Mixer, master volume/tone/compressor (`masterKnobs()` in `engine.ts`), the
  active loop region. `ExportChannel.volume` is the engines' channel
  multiplier (fader, or fader ÷ the first song CC7 — `volumeRatio`). A future
  keyboard recording only has to arrive as a parsed song.
  **Notes outside 0–127 differ per sound, and have always done so live**: the
  Studio synth drops them (spessasynth_core returns for `midiNote > 127 ||
  midiNote < 0`), the Native engine moves them to the nearest end
  (`transpose_note`, `native/orfeo-audio/src/engine.rs`). Export follows whichever
  sound it is about to play with (`OutOfRange`, chosen in `exportAudio.build`),
  because "as I hear it" promises that sound. One shared rule for both engines
  would change live playback, so it is a separate decision.
- **Studio** — `renderStudio` (`exportStudio.ts`): a fresh
  `SpessaSynthProcessor` (spessasynth_core, never the live synth;
  `exportStudioSynth.ts`) fed the events in 128-frame blocks (block size
  shapes the sound — keep it), mixed as `applyTrackMix` / `setChannelVolume`
  do, then the Samples master chain (gain × `SAMPLES_BOOST` → 3 kHz shelf →
  makeup → compressor preset → safety limiter) in an `OfflineAudioContext`;
  a 0 dB shelf and an off compressor are left out (both are pass-through).
  A song of 40 s or more is played in up to four sections side by side, one
  Web Worker each (`exportStudio.worker.ts`, inlined): `planSections` starts
  each section early enough that every note sounding at its join plays from
  its own note-on (sustain pedal followed) plus a 4 s lead-in for the
  reverb, sets the reverb's and chorus's modulation phase to where it would
  be at that sample, and `joinSections` blends the joins over 50 ms — joins
  match a one-go render to below −60 dB. A worker that fails (`onerror`; `onclose`
  is also wired, for runtimes that report a worker ending — Chromium's dedicated
  workers don't) ends the sections and the whole song goes through in one go on the page;
  `RenderNotes` carries that (`singlePass`, `sectionsFailedWith`) so the dialog
  can say *Exporting (single pass)* instead of a bar that slows down for no
  visible reason, and `renderOutcome` (`exportAudio.ts`) keeps three answers
  apart: cancelled, audio, failed-with-a-reason. The worker constructor sits in
  `exportStudioWorkerCtor.ts`, the only place Vite's `?worker&inline` syntax
  appears, so the renderer itself is loadable by `npm test`. Imported on demand to keep spessasynth out of the
  startup bundle.
- **Native** — `render_offline` (`native/orfeo-audio/src/offline.rs`): a fresh
  FluidSynth through the same parts as the live audio thread (CC7 × strip,
  per-preset reverb/chorus sends, plate reverb, chorus, master gain ×
  `NATIVE_BOOST` → compressor → safety → tone; no auto-level, clicks or live
  bus). The add-on's `OfflineRender` runs it on its own thread; the audio host
  polls `progress()`/`take()` and posts the result (copied — a main-process
  MessagePort only transfers ports). Keep `offline.rs` in step with the
  audio thread's mix.
- **Finishing** — `exportEncode.ts`: from the first sound to 2 s after the
  last note-off, peak-normalised to −1 dBFS but **raised by at most +20 dB**
  (`MAX_BOOST_DB`), and a whole file peaking below −54 dBFS (`MIN_USABLE_PEAK`)
  is refused as `ExportError('quiet')` — levelling that up would only raise the
  noise floor, and the two answers need different sentences in the dialog. WAV 44.1 kHz/16-bit/stereo PCM;
  MP3 320 kbps CBR 44.1 kHz stereo (LAME compiled to WebAssembly, `wasm-media-encoders`),
  encoded a second of audio at a time so the page keeps breathing.
- **Saving** — IPC `export:save` writes `<library>/Orfeo/Exports/<name>`
  (`exportsDir`; no library → the Music folder, `Orfeo/Exports`) with `wx`, the next
  free `… (2)` name on a clash (`nextFreeName`). The name is always one plain file
  name inside that folder: `safeExportName`/`safeExportPath` (`electron/exportName.ts`)
  cut either separator away, drop characters Windows refuses, prefix reserved
  device names (`CON`, `NUL`, `COM1`…), and then check the result is still under
  `Exports` — that check is not redundant with the cutting, it is what turns any
  later change there into a loud error. The same file-name habit is missing from
  the other `fs:` handlers; making it a rule across them is tracked as its own
  task, not folded into this one.

---

## Piano-roll hit effects

`src/components/PianoRoll/HitEffects.ts` — a `HitEffectsRenderer` class that
spawns PixiJS particle systems (glow bloom, ripple ring, particle burst, smoke
plume, colour aura, starburst nova, comet trail) where a note strikes the
keyboard, animated with GSAP. Both audio engines push strike events into a
shared queue (`src/utils/hitEffectQueue.ts`) that the renderer drains each
frame. Scope (which tracks spawn effects) and colour are user settings.

---

## Auto-update

`electron-updater`, wired in `electron/main.ts`. `updateMode` is decided once:
`'auto'` for the installed Windows build and the Linux AppImage, `.deb` and
`.rpm`, `'store'` for the Microsoft Store version, and `'manual'` for portable,
macOS and dev.

In `'manual'` mode nothing is downloaded in-process: one look at GitHub at launch
(`update:new-version`, `src/utils/newRelease.ts`) lights a dot on the update
button, which opens the download page.

<details>
<summary><b>Why not macOS</b></summary>

On macOS, `electron-updater` can only replace an app signed with an Apple
Developer ID, which the ad-hoc signed Mac builds aren't. Linux (AppImage, `.deb`,
`.rpm`) reads `latest-linux.yml`. Full detail in
[CONTRIBUTING.md → Releases and auto-update](CONTRIBUTING.md#releases-and-auto-update).

</details>

---

## Note-naming systems

A single global setting (`NoteNaming` in `src/types/index.ts`) applies
everywhere note names appear — keyboard labels, live chord display, both
Explorers:

| Setting | System | Example |
|---|---|---|
| `english` | Standard UK / US | C D E F G A **B** |
| `central-european` | Central European (Slovenia, Germany, Croatia, Czechia, …) | C D E F G A **H** — and **B** means B♭ |
| `solfege` | Latin syllables | Do Re Mi Fa Sol La Si |
| `hidden` | No labels | Keys shown without names |

The accidentals toggle (♭ / ♯) is a separate setting, also remembered between
sessions. All name formatting goes through `src/utils/noteNames.ts` — no
component hardcodes English names.

---

## Translations

A language can be chosen once enough of it is translated on Weblate. The rules,
the downloading and the screens are separate pieces:

```text
src/i18n/readiness.ts      The rules: READY_SHARE (80 %), COUNT_MACHINE_DRAFTS,
                           percentOf / isReadyNow / isReady / isCheckedReady,
                           the status of each language and which to download.
src/i18n/updates.ts        checkTranslations: at start-up and whenever Settings ›
                           Language opens, at most one read an hour; Download
                           now / Wait.
src/i18n/validateCatalog.ts  Checks a downloaded catalog before it is used.
src/i18n/languageNames.ts  Each language's name; menuItems.ts builds the menu list.
src/i18n/translations.json Bundled snapshot of the record (see below).
src/utils/i18n.ts          t(); the language is chosen once at start-up from the
                           saved choice, downloaded words first. "Follow system"
                           is the saved choice SYSTEM.
electron/translations.ts   Main process: Weblate API, the record on the stats
                           branch, downloads into <userData>/translations, and
                           the start-up snapshot handed to the renderer over
                           synchronous IPC (so the first paint is already in
                           the right language).
src/components/Settings/defs/language.tsx   Settings › Language.
src/components/Transport/LanguageSwitcher.tsx  The menu under the logo.
tools/stats/translations.py  Daily record on the stats branch (a step of the
                           Stats workflow, run once, on main).
scripts/i18n-ready.mjs     `npm run i18n:ready`, at release: writes the
                           shipped words (src/i18n/shipped/, checked texts
                           only, read by src/i18n/catalogs.ts) from Weblate
                           (src/i18n/locales/ is Weblate's own copy with the
                           machine drafts, never read by the app or written
                           here) and the bundled
                           snapshot in the same run (rules in
                           src/i18n/releaseWords.ts), so the snapshot's age of
                           each language's words is the age of the words that
                           ship.
```

Two rules matter:

- **Once ready, always ready.** A language that has reached the share keeps its
  `readySince` in the record (or its code in the local seen-ready list), so a
  later dip in the percentage, or being offline, never takes it away. That
  lasting record counts **checked texts only** (`isCheckedReady`).
- **Machine drafts don't count.** `COUNT_MACHINE_DRAFTS = false`: drafts
  ("needs editing" on Weblate) are suggestions for translators only and never
  make a language ready. Effect names (Chorus, Reverb, Compressor, Limiter) and Master are
  plain strings, not `t`, so they stay in English in every language.

---

## Build and packaging

| Stage | Tool | Output |
|---|---|---|
| Compile main + preload + renderer | `electron-vite` (esbuild + Rollup) | `out/` |
| Package into an installer / portable exe | `electron-builder` (+ NSIS on Windows) | `release/` |

The renderer build is explicitly minified (`esbuild`), with
`legalComments: 'inline'` so every bundled dependency's license banner survives
into the output. Full command reference and the release procedure are in
[CONTRIBUTING.md](CONTRIBUTING.md).

---

### Related documents

- [CONTRIBUTING.md](CONTRIBUTING.md) — setup, build commands, release process
- [INSTALLATION.md](INSTALLATION.md) — downloads for each system, where data lives
- [SHORTCUTS.md](SHORTCUTS.md) — every keyboard and mouse gesture
- [CHANGELOG.md](CHANGELOG.md) — technical release history
