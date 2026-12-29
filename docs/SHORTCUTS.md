# Orfeo — Keyboard & Mouse Shortcuts

*Every implemented shortcut and special mouse gesture, grouped by where it
applies.*

Plain single clicks on visible buttons and icons are **not** listed — only
combinations, modifiers, and gestures that are not obvious from the UI.

> [!NOTE]
> On macOS builds, use `Cmd` wherever `Ctrl` is shown. Shortcuts do not fire
> while a text field is focused — except app zoom (`Ctrl` `+` / `Ctrl` `-` /
> `Ctrl` `0`), which always works, the same as in a browser.

---

## Contents

- [Global / Transport](#global--transport)
- [Piano Roll — playback view](#piano-roll--playback-view)
- [Note Editor — edit mode](#note-editor--edit-mode)
- [Practice mode](#practice-mode)
- [Virtual Keyboard](#virtual-keyboard)
- [Mixer — Console Mixer and Track Panel](#mixer--console-mixer-and-track-panel)
- [Track Panel](#track-panel)
- [Library](#library)
- [Playback Editor / File Info modal](#playback-editor--file-info-modal)
- [Modals — everywhere](#modals--everywhere)

---

## Global / Transport

| Shortcut | Action |
|---|---|
| `Space` | Play / Pause (ignored while the Chord or Scale Explorer is open). During a count-in it stops the count-in. While tapping a tempo, or a place in Fix timing, it's a tap instead; once the result is showing it plays/pauses as usual so you can listen back |
| `Escape` | Stop playback. During a count-in it cancels the count-in; with Fix timing or Tap Tempo open it cancels that instead. If Presentation Mode, the Chord Explorer, the Scale Explorer, or the Locked-Chord modal is open, that closes first instead — without stopping playback |
| `→` / `←` | Step to the next / previous played moment: a single note or a whole chord sounds, lights up and the playhead moves there. Notes that start within 30 ms count as one step; tracks not shown on the piano roll (hidden, muted, or not the soloed one) and drums are skipped. Pressed while playing, it pauses on the next one; `Space` plays on from there. Ignored while a fader or knob has focus |
| `Shift+→` / `Shift+←` | Step to the first note of the next / previous bar |
| Click the amber ← / → in the keyboard bar | Same as `←` / `→` (Shift+click: a bar). Step Through can be switched off in Settings → Practice, which hides the arrows and frees the arrow keys |
| `F11` | Toggle Presentation Mode |
| `F12` / `Ctrl+Shift+I` | Open or close the developer tools — the console there is what bug reports ask for |
| `Ctrl+O` | Open a MIDI file |
| `Ctrl+Shift+M` | Toggle the Console Mixer |
| Long-press the BPM `▲` / `▼` | Repeatedly nudge tempo by ±1 while held |
| Double-click the BPM number | Type a tempo: `Enter` sets it, `Esc` cancels |
| Click **FIX** | Open Fix timing: the beats and bars Orfeo found, to hear, change and keep |
| Right-click **FIX** | What's kept for this song (click to adjust, ✕ to remove), tap the tempo from here, change the bars from here, or reset to the file's own tempo |
| Right-click the metronome | Metronome volume, and Count-in on/off with 1–4 bars |
| Click the pulsing amber light next to Key | Tempo warning details — open Fix timing, or dismiss for this song (Settings → Tempo warnings) |
| Any key on a MIDI keyboard | A tap, while tapping a tempo or a place in Fix timing |
| `Ctrl` `+` (also `Ctrl` `=` and numpad `+`) | Zoom the whole app in one step (80/90/100/110/125/150/175/200%) |
| `Ctrl` `-` (also numpad `-`) | Zoom the whole app out one step |
| `Ctrl` `0` (also numpad `0`) | Reset app zoom to 100% |
| `Ctrl` `,` | Open / close the Settings window |

---

## Piano Roll — playback view

| Gesture | Action |
|---|---|
| Mouse wheel | Scrub playback position, ±2 s per notch |
| `Shift` + wheel | Fine scrub, ±0.15 s per notch |
| `Alt` + drag (on the roll or the loop waterfall strip) | Precise-timing loop-region selection |
| Drag (loop strip) | Select a bar range for the loop region |
| Double-click (loop strip or roll) | Clear the loop region |

---

## Note Editor — edit mode

Available on the Piano Roll once Note Editor edit mode is active.

### Selection and editing

| Gesture | Action |
|---|---|
| Click a note | Select it |
| Drag a note, with any tool | Move the note |
| Drag a note's top or bottom edge, with any tool | Resize the note |
| Drag a selected note, with any tool | Move the whole selection |
| `Shift` + click a note | Add / remove that note from a multi-selection |
| Marquee tool — drag from empty space | Box-select notes |
| Marquee tool — `Shift` + drag | Add to the selection |
| Lasso tool — drag from empty space | Freehand-select notes |
| Lasso tool — `Shift` + drag | Add to the selection |
| Pen tool — `Alt` + click empty space | Add a note |
| Pen tool — click an existing note | Mark the note for deletion |
| Right-click → **Join notes** (2+ notes selected) | Make notes on the same key that follow straight on (no more than a 32nd note of silence between them) one long note |

### Velocity lane

| Gesture | Action |
|---|---|
| Drag up / down | Edit a note's velocity |
| Drag up / down on a multi-selected note | Shift every selected note's velocity together, preserving their relative shape |
| Right-click → **Flatten Velocity** (2+ notes selected) | Set every selected note to the same velocity — their current average |

### Keys and context menu

| Shortcut | Action |
|---|---|
| `Ctrl+Z` | Undo |
| `Ctrl+Y` or `Ctrl+Shift+Z` | Redo |
| `Delete` / `Backspace` | Delete selected note(s) |
| `1`–`5` | Set the finger number on the selected note(s): 1 is the thumb, 5 the little finger, in both hands. Note names (**ab**) turn off, since only one of the two shows at a time |
| `0` | Clear the finger number on the selected note(s) |
| `Escape` | Close the note-edit context menu |
| Right-click a note | Context menu: Assign to Left / Right Hand, Finger 1–5, Keep suggested fingering, Join Notes, Flatten Velocity, Deselect, Undo, Redo, Delete |

---

## Practice mode

The transport keys above (`Space`, `Escape`, `←` / `→`, `Alt` + `↓` / `↑`) work in practice mode too.

| Gesture | Action |
|---|---|
| `Shift` + click a bar on the score (Score and Split views) | Go to the start of that bar |

| Shortcut | Action |
|---|---|
| Double-click the tempo | Type a tempo |
| Right-click the tempo | Show it in BPM or as a percentage of the song |
| Right-click the chord in the bar above the keyboard | Show that chord on the keyboard |
| `Alt` + drag on the piano roll | Draw a loop |
| Right-click the metronome | Its volume and count-in |

### Session › Review

| Shortcut | Action |
|---|---|
| `←` / `→` | The previous / next passage |
| `Space` | Play the passage again, or stop it |
| `Escape` | Close the review |

---

## Virtual Keyboard

| Gesture | Action |
|---|---|
| `Shift` + click 3 or more keys | Build and lock a chord (Lock-a-Chord) |
| Click + drag across keys | Glissando |

---

## Mixer — Console Mixer and Track Panel

| Shortcut / gesture | Action |
|---|---|
| Arrow keys (on any fader or knob) | Adjust the value |
| `Shift` + Arrow | Coarse step (×5) |
| `Home` / `End` | Jump to minimum / maximum |
| Drag a channel strip | Reorder it |
| Mouse wheel over the strip row | Horizontally scroll the channel strips |
| `Escape` | Close the Mixer |

---

## Track Panel

| Gesture | Action |
|---|---|
| Drag | Reorder tracks and groups — the Piano track stays pinned and is never draggable |

---

## Library

| Shortcut / gesture | Action |
|---|---|
| `Ctrl` / `Cmd` + click | Toggle a row in a multi-selection |
| `Shift` + click | Select a range from the last-clicked row |
| Drag file(s) | Move them into a folder |
| Right-click | Context menu — rename, delete, move, show in folder, tags, add to queue, and more |
| Click a tag in the tags row | Show only songs with that tag; several tags show songs that have all of them |
| `Alt` + `↓` / `Alt` + `↑` (`Option` on a Mac) | Next / previous song in the practice queue (Settings → MIDI Files & Library → Practice queue). Ignored while a fader or knob has focus |
| Drag songs onto Practice queue in the top bar | Add them to the practice queue; drag inside its list to reorder |

---

## Playback Editor / File Info modal

| Shortcut / gesture | Action |
|---|---|
| Double-click a name field | Edit it inline |
| `Enter` | Commit the inline edit |
| `Escape` | Cancel the inline edit, or close the modal |

---

## Modals — everywhere

| Shortcut | Action |
|---|---|
| `Escape` | Close the Chord Explorer, Scale Explorer, Locked-Chord modal, or a confirm dialog |

---

### Related documents

- [ARCHITECTURE.md](ARCHITECTURE.md) — how the app is structured
- [CONTRIBUTING.md](CONTRIBUTING.md) — building from source
- [INSTALLATION.md](INSTALLATION.md) — downloads for each system, where data lives
