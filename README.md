# Orfeo

**From MIDI to mastery.** Turn any MIDI file into an interactive piano-learning
experience.

[![Version](https://img.shields.io/github/v/release/Squarebow/Orfeo?label=Version&color=blue)](https://github.com/Squarebow/Orfeo/releases/latest) [![License](https://img.shields.io/badge/License-GPLv3-blue)](LICENSE.md) [![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)](https://github.com/Squarebow/Orfeo/releases) [![Discord](https://img.shields.io/badge/Discord-Orfeo-5865F2?logo=discord&logoColor=white)](https://discord.gg/EhtMQRgYKh)

📖 **User manual: [orfeo.cc/docs](https://orfeo.cc/docs)**

💬 **Community: [Discord](https://discord.gg/EhtMQRgYKh) · [Reddit](https://www.reddit.com/r/Orfeo_Piano/)**

Orfeo is free. If it helps your playing, you can support it on [Ko-fi](https://ko-fi.com/squarebow) or [GitHub Sponsors](https://github.com/sponsors/Squarebow).

**Help sign Orfeo for Mac.** The Mac version isn't signed by Apple yet, so macOS asks you to allow it by hand after every update, and it can't update itself. Signing needs an Apple developer account, about $99 a year. If you'd like Orfeo to open on a Mac like any other app, you can help cover it through [GitHub Sponsors](https://github.com/sponsors/Squarebow) or [Ko-fi](https://ko-fi.com/squarebow). Thank you!

![Orfeo mid-playback: falling notes on the keyboard, keys lit in track colours, the live chord name above](.github/images/orfeo-hero.webp)

---

Orfeo is a free, open-source, cross-platform desktop app that turns MIDI files into an
interactive piano lesson: notes fall onto a virtual keyboard in real time, keys
light up as they play, and you can slow down, loop, transpose, and explore any
passage at your own pace. In practice mode you play the piano part on your own USB
keyboard while Orfeo plays the band, waits for you if you like, and shows you
afterwards how it went. Real-time chord detection, hand-coloured keys,
interactive chord and scale explorers, a full mixer, and per-note editing — with
a piano roll that looks like it was built this decade.

It's not a game — no scoring, no streaks, no subscription. No account, no
telemetry; MIDI files are processed entirely on your device.

## Contents

- [Features](#features)
- [Download](#download)
- [Documentation](#documentation)
- [Building from source](#building-from-source)
- [Translations](#translations)
- [FAQ](#faq)
- [Why Orfeo](#why-orfeo)
- [License](#license)

---

## Features

### Piano Roll & Playback

- **Import** `.mid` / `.midi`, plus MusicXML, Guitar Pro, Capella, and karaoke
  `.kar` (converted automatically)
- **Falling-note piano roll** onto a 61 / 73 / 88-key keyboard, colour-coded per
  track, pixel-aligned to each key. Small studio keyboards get their own 25 / 37 /
  49-key sizes with octave buttons (*Portable keyboards*), and every size change
  glides smoothly
- **Tempo control** — slow down or speed up without changing pitch; long-press
  the BPM arrows to glide to a target, or double-click the BPM to type one
- **Change key** — transpose the whole piece by semitones
- **Loop region** — draw a loop directly on the waterfall and drill any section
- **Metronome** — follows the file's embedded tempo map through mid-song changes;
  right-click for volume and count-in
- **Count-in** — 1–4 bars of clicks before the music starts, at the song's real
  tempo, leading straight into the first note
- **Skip empty bars** — songs open where the music starts, with silent lead-in
  bars left out (a drum count-in can stay); the file itself is never changed
- **Fix timing** — for songs whose bar lines and metronome don't match the music:
  Orfeo finds the beats and bars from the notes, you listen, move the bar lines
  or try another count, and tap only the parts it isn't sure of. It's remembered
  for that song, and the file is never touched
- **Tap Tempo and Copy bars** — tap a tempo yourself on Space or a MIDI key, from
  any point in a song, or copy the bars and tempo from a better version of the
  song in your Library
- **Bars of any length** — type the beats in a bar or a repeating pattern like
  *3 3 3 4*, change the bars from any point in a song, and get a hint when the
  music repeats over a length your bars can't fit
- **Tempo warnings** — optional marks in the Library and the top bar for songs
  whose bar lines and metronome don't match the music's beat
- **Tracks panel & Console Mixer** — mute, solo, recolour, show/hide tracks
  (hide a part to hear it as accompaniment without seeing it on the roll or keys);
  per-channel volume, pan, chorus, reverb with live VU meters; master Tone and
  Compressor
- **Edits badge** — counts your unsaved changes next to the song length; hover
  for the list, click to save them all at once. Tracks panel changes (mute, show
  and hide, keyboard lights) are for the session, or saved with the song when you
  turn on *Save track changes*
- **Focus Mode** — one click to hear keys, bass and drums but see only the keys;
  click again and every track comes back as it was
- **Export to audio** — save any song as MP3 (320 kbps) or WAV (CD quality):
  as written, keys + bass + drums only, or exactly as you hear it (tempo, key,
  muted parts, Mixer, loop), with the Studio or Native sound
- **Presentation Mode** (`F11`) — distraction-free view of just the roll and
  keyboard

### Interactive Keyboard

- **Click or drag** to play; drag across keys for glissando
- **Docked or floating** — a draggable, resizable panel for multi-window setups
- **Key highlighting** in track colour, with the chord name shown live above
- **Hands in colour**: the piano you'd play shows its left and right hands in two colours, on the roll and the keys, with optional colour-blind-friendly L/R badges and **hand colours** of your choice. A piano on two staves takes its hands from the staves; otherwise Orfeo's trained hand reader works them out.
- **Hardware MIDI input** — play along on a real keyboard with true sustain and
  multi-device support. A dedicated *MIDI Keyboard* page in Settings lists every
  keyboard by name and sets touch response, pedals and controls, and a double-note
  filter, with a **Delay check** that shows where every millisecond between key and
  speaker goes. Orfeo learns each keyboard's number of keys once (press the lowest
  and highest key), and a keyboard with lighted keys can show the song's notes
- **Step Through** — walk through a song one note or chord at a time with `→` and
  `←`, at your own pace

### Practice Mode & Lesson Arranger

- **Practice mode**: practise a song's piano part with your USB keyboard. Orfeo plays the band and lights the keys you play next, on screen and on a lighted keyboard. It listens to what you play and tells you afterwards how it went.
- **Play along**: one hand or both (Orfeo plays the other), at any tempo. **Wait** makes the song wait for your notes, and **Speed up** raises the tempo each time you play the loop cleanly.
- **Spotlight**: play it through as on stage, at three levels (*Apprentice*, *Maestro*, *Virtuoso*), from any tempo with a metronome to the song's own tempo with nothing to help.
- **Session**: a few encouraging words and the bars worth another go after each run, a note-by-note **Review** on the piano roll, and **Progress** over days and weeks. Your numbers can be saved as a table (CSV).
- **Second screen**: on your home network (the computer can be on a cable), scan a code and a tablet shows practice mode on your keyboard's music rest, or a phone becomes a remote with big buttons. Nothing to install.
- **Score and Split views** with chord names, pedal marks and finger numbers; your own fingering, set in the Note Editor, or **suggested fingering** from the rules piano teachers use.
- **Lesson arranger**: turns any song into a lesson. It splits a piano into two hands and asks only about the places it isn't sure of. When there's no piano, it writes a part from the band: a **Simple piano arrangement** or one with the **melody on top**.
- **A trained hand reader** learned from about 14,000 piano scores which hand plays each note: about 97 % right, with a third of the mistakes Orfeo made before. It runs on your own computer. The scores come from the public-domain [PDMX](https://github.com/pnlong/PDMX) collection (Phillip Long, Zachary Novack, Taylor Berg-Kirkpatrick, Julian McAuley).

### Chord & Scale Explorers

- **Chord Explorer** — browse and audition any chord in any key; filter by hand
  span or note count; cycle inversions; play progressions in nine chord
  styles
- **Scale Explorer** — interactive Circle of Fifths; ten scale types, each with
  its diatonic chords and Roman numerals
- **Real-time chord detection** with three tracking modes (Auto, Harmony,
  Follow Instrument)
- **Chord Prompter** — a lead-sheet-style past / current / next readout synced
  to playback
- **Chord Transcription** *(beta)* — generate a printable chord chart PDF for
  any file
- **Lock-a-Chord** — `Shift`+click any 3+ keys to build and lock a chord, then
  cycle inversions

### MIDI Editing

- **MIDI Playback Editor** — exclude, rename, recolour, reassign instrument,
  merge, and split-hands tracks; saves an `_ORFEO_vN.mid` copy without touching
  the original (a new version when the music changes, the same copy otherwise)
- **Note Editor** — move, resize, add, delete, and re-velocity individual notes
  on the roll, with marquee / lasso / pen tools and full undo/redo
- **MIDI library** — browse a folder, star favourites, fuzzy-search, auto-refresh,
  and show *Artist - Song* files song first with one click. Tag songs your way, see
  which have lyrics, plan a session with the **practice queue**, and widen the
  Library by dragging its edge
- **Open with Orfeo** — double-click a `.mid`, `.midi` or `.kar` file to open it
- **Edit history embedded in the file** — travels with the `.mid` anywhere,
  survives reinstalls

### Visual Flourishes

- **Hit effects** — seven optional particle animations where notes strike the
  keyboard (glow bloom, ripple ring, particle burst, smoke plume, colour aura,
  starburst nova, comet trail), with custom colour and a real bloom filter

### Audio

- **Master volume** — a physical-feeling toolbar knob, persists across sessions
- **Three sound engines** — **GM** (General MIDI: instant, no download),
  **Studio** (SpessaSynth + downloadable SF2/SF3 soundfonts, GeneralUser GS by
  default) for far richer sound, and **Native** *(beta on Windows and Linux,
  experimental on macOS)*,
  which plays the same
  soundfonts straight to your sound card so a MIDI keyboard is heard in under
  10 ms. Native mixes songs like Studio. On Windows it has two modes: **Shared** (other apps
  keep playing) and **Exclusive** (the shortest latency from keyboard to speaker,
  3-10 ms in average, depending on your sound card); on macOS and Linux a **Low
  latency mode**, and on Linux a choice of the system output or **JACK**. A connected keyboard switches
  it to its lowest latency by itself
- **Your own mix, played as written** — both engines follow a song's own volume
  swells and fades, tracks sharing a MIDI channel share its mix, and parts that
  change instrument mid-song switch at the right moment

### Settings

- **Setup** — the everyday switches (sound engine, Focus mode, Fix timing, note
  names, key range, zoom…) in the left panel, each with a one-line explanation
- **Settings window** (`Ctrl` `,`) — every setting in eleven groups with full
  descriptions, a search box, and a link to the matching page of the online
  manual. Hints can be switched off with the *Tooltips* switch under Appearance
- **Note names your way** — English, German, Solfège or **Sargam** (in Latin
  letters or Devanagari), with chord names kept Western
- **Your language** — a language switcher with the community translations
  (see [Translations](#translations))
- **Two short tours** on a first start show where everything is

Full walkthrough of every feature: **[orfeo.cc/docs](https://orfeo.cc/docs)**.

---

## Download

Grab the latest build from the [Releases](https://github.com/Squarebow/Orfeo/releases)
page:

<table width="100%">
<colgroup><col width="14%"><col width="40%"><col width="46%"></colgroup>
<thead><tr><th>System</th><th>File</th><th>Use</th></tr></thead>
<tbody>
<tr><td>Windows</td><td><code>Orfeo-Setup-&lt;version&gt;.exe</code></td><td>Installer — Start Menu shortcut, automatic updates</td></tr>
<tr><td>Windows</td><td><code>Orfeo-&lt;version&gt;-portable.exe</code></td><td>Portable — no installation, runs from anywhere, manual updates</td></tr>
<tr><td>macOS</td><td><code>Orfeo-&lt;version&gt;-mac-arm64.dmg</code></td><td>Apple Silicon (M1 and newer)</td></tr>
<tr><td>macOS</td><td><code>Orfeo-&lt;version&gt;-mac-x64.dmg</code></td><td>Intel Macs</td></tr>
<tr><td>Linux</td><td><code>Orfeo-&lt;version&gt;-linux-amd64.deb</code></td><td>Ubuntu, Debian, Mint, Pop!_OS…</td></tr>
<tr><td>Linux</td><td><code>Orfeo-&lt;version&gt;-linux-x86_64.rpm</code></td><td>Fedora, openSUSE…</td></tr>
<tr><td>Linux</td><td><code>Orfeo-&lt;version&gt;-linux-x86_64.AppImage</code></td><td>Any other distribution, no installation</td></tr>
</tbody>
</table>

On Windows, Orfeo is also in the
[Microsoft Store](https://apps.microsoft.com/detail/9NJ9Q01P8JQD), which keeps it
up to date for you.
Or install it from Windows' own package manager:
`winget install SquareBow.Orfeo` ([more](docs/INSTALLATION.md#install-with-winget)).

Not sure which, or want to know how they differ (auto-updates, where settings
live)? See **[docs/INSTALLATION.md](docs/INSTALLATION.md)**.

---

## Documentation

<table width="100%">
<colgroup><col width="20%"><col width="80%"></colgroup>
<thead><tr><th>Document</th><th>What's in it</th></tr></thead>
<tbody>
<tr><td><a href="https://orfeo.cc/docs">User manual</a></td><td>The complete guide — Play, Edit, Practice, Manage files, Extras (online at orfeo.cc)</td></tr>
<tr><td><a href="https://orfeo.cc/docs/support/roadmap">Roadmap</a></td><td>What is being built next</td></tr>
<tr><td><a href="docs/SHORTCUTS.md">Shortcuts</a></td><td>Every keyboard and mouse gesture</td></tr>
<tr><td><a href="docs/INSTALLATION.md">Installation</a></td><td>Downloads for each system, updates, where data lives</td></tr>
<tr><td><a href="docs/ARCHITECTURE.md">Architecture</a></td><td>How Orfeo is built and why</td></tr>
<tr><td><a href="docs/CHANGELOG.md">Changelog</a></td><td>Technical release history</td></tr>
<tr><td><a href="docs/CONTRIBUTING.md">Contributing</a></td><td>Build from source, cut a release</td></tr>
</tbody>
</table>

---

## Building from source

```bash
git clone https://github.com/Squarebow/Orfeo.git
cd Orfeo
npm install
npm run dev
```

Requires [Node.js](https://nodejs.org) 20 LTS or newer. Full build and release
instructions, including macOS/Linux, are in
[docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

---

## Translations

Orfeo's community translations are hosted on
[Weblate](https://hosted.weblate.org/engage/orfeo/). Turn on *Show language
switcher* in Settings › Language; a language can be chosen there once 80% of it
is translated.

| Deutsch | Français | Español | Português | Polski | Русский | Slovenščina | 简体中文 |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| [![Translation status](https://hosted.weblate.org/widget/orfeo/-/de/svg-badge.svg)](https://hosted.weblate.org/engage/orfeo/de/) | [![Translation status](https://hosted.weblate.org/widget/orfeo/-/fr/svg-badge.svg)](https://hosted.weblate.org/engage/orfeo/fr/) | [![Translation status](https://hosted.weblate.org/widget/orfeo/-/es/svg-badge.svg)](https://hosted.weblate.org/engage/orfeo/es/) | [![Translation status](https://hosted.weblate.org/widget/orfeo/-/pt/svg-badge.svg)](https://hosted.weblate.org/engage/orfeo/pt/) | [![Translation status](https://hosted.weblate.org/widget/orfeo/-/pl/svg-badge.svg)](https://hosted.weblate.org/engage/orfeo/pl/) | [![Translation status](https://hosted.weblate.org/widget/orfeo/-/ru/svg-badge.svg)](https://hosted.weblate.org/engage/orfeo/ru/) | [![Translation status](https://hosted.weblate.org/widget/orfeo/-/sl/svg-badge.svg)](https://hosted.weblate.org/engage/orfeo/sl/) | [![Translation status](https://hosted.weblate.org/widget/orfeo/-/zh_Hans/svg-badge.svg)](https://hosted.weblate.org/engage/orfeo/zh_Hans/) |

---

## FAQ

<details>
<summary><b>Is Orfeo free?</b></summary>

Yes — completely free and open source. No subscription, no paywalled features,
no account.

</details>

<details>
<summary><b>Does it need an account or an internet connection?</b></summary>

No account, no login, no telemetry — and no internet connection is needed to
play, practise or edit. MIDI files are processed entirely on your device, and
every sound engine works offline: the default sound set (GeneralUser GS)
ships inside the installer.

Orfeo only goes online when you ask it to, or to check for updates:

- **Extra sound sets** (FluidR3 GM ~142 MB, MuseScore General ~38 MB) are not
  in the installer; each is downloaded once, only when you press its download
  button in Settings → Audio, and kept in `%APPDATA%\Orfeo\soundfonts\`
  (your own imported `.sf2` / `.sf3` files go there too).
- **Updates:** the Windows installer, portable, Mac and Linux versions check
  GitHub for a new release when they start. The installer and Linux versions then
  update themselves; the portable and Mac versions show a dot on the update
  button that opens the download page. *Check for updates* in the Microsoft Store version opens Orfeo's Store
  page. Offline, this simply doesn't happen.
- **Links** (user manual, GitHub) open in your web browser.

</details>

<details>
<summary><b>What platforms does Orfeo run on?</b></summary>

Windows 10/11, with an installer and a portable build; macOS on Apple
Silicon and Intel Macs ([INSTALLATION.md → macOS](docs/INSTALLATION.md#macos));
and Linux on x64 as AppImage, `.deb` and `.rpm`
([INSTALLATION.md → Linux](docs/INSTALLATION.md#linux)).

</details>

<details>
<summary><b>Does Orfeo support Finale, Sibelius, or MuseScore files?</b></summary>

Not their native formats directly — but all three export MusicXML, which Orfeo
imports and converts to MIDI automatically. Guitar Pro, Capella, and karaoke
`.kar` files are supported natively too.

</details>

<details>
<summary><b>What MIDI files work best?</b></summary>

Real, human-performed files with natural rubato and mid-song tempo changes —
Orfeo tracks the tempo map properly instead of assuming a flat click. Cleanly
quantized files work great too. Messy downloads can be cleaned up with the
Playback and Note editors without touching the original.

</details>

---

## Why Orfeo

Before Synthesia there was [Rondo](https://macsim.app/rondo/) — a lovely,
Mac-only MIDI learning app with a scrolling piano roll, tempo slowdown, and
track filtering. Development stopped and it no longer runs on modern macOS. The
alternative that filled the gap became expensive and gamified, and hasn't
meaningfully modernized in years.

Orfeo picks up Rondo's idea, rebuilt from scratch as an actively maintained,
cross-platform app with one goal: **make the music itself — not the app
around it — the focus.** Free forever, no gamification, real rubato support,
open source, and a modern interface.

*Inspired by [Rondo](https://macsim.app/rondo/) (RIP).*

---

## License

GPL-3.0-or-later © [SquareBow](https://github.com/Squarebow) — see
[LICENSE.md](LICENSE.md). Bundles GSAP under a separate additional-permission
grant; see the top of [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
