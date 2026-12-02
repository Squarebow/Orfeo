# Orfeo customization — 49-key keyboard default

This fork adds a small, deliberate default change to Orfeo plus the extras we
use when deploying it on a plain Ubuntu box. Everything here is optional; the
only source change is in `src/store/index.ts`.

## 1. Source change (the real fix)

Orfeo already supports 49-key keyboards — the 25/37/49 sizes are the
**"Portable keyboards"** group (`src/utils/keyLayout.ts`), selectable only while
the *Portable keyboards* switch is on. The default, however, is the standard
73-key view, so out of the box you never see a 49 option.

`src/store/index.ts` now starts with:

```ts
keyboardSize: 49,
portableKeyboards: true,
keyboardOctave: 0,
lastStandardSize: 73,           // toggling Portable keyboards off still returns to 73
keyView: viewOfRange(PIANO_RANGES[49].min, PIANO_RANGES[49].max),   // C2–C6
keyViewLo: PIANO_RANGES[49].min,
keyViewHi: PIANO_RANGES[49].max,
```

Effect: a fresh profile opens with the on-screen keyboard spanning **C2–C6 (49
keys)**, which is the range of the M-Audio Keystation 49 MK3 (and other 49-key
controllers). Existing profiles keep whatever they have saved.

Build normally (`npm ci && npm run build`) to produce a patched app.

## 2. Patching a *prebuilt* app (no rebuild)

If you only have the released Electron bundle (`app.asar`) and don't want to
build from source, `patch-prebuilt-asar.sh` flips the two compiled defaults in
place. The replacement is byte-length identical, so the asar offsets don't move
and Electron loads it unchanged on Linux:

```
'keyboardSize:73,portableKeyboards:!1'  ->  'keyboardSize:49,portableKeyboards:!0'
```

```bash
sudo bash custom/patch-prebuilt-asar.sh /opt/Orfeo/resources/app.asar
```

It writes a `app.asar.orig` backup next to the file. An app update overwrites
the patch — rerun the script after upgrading. (The compiled fit at startup runs
before preferences hydrate, which is why the switch alone doesn't default to 49;
this pins the startup state.)

## 3. Custom dock/launcher icon

`orfeo-piano.png` (and `make-icon.py`, which regenerates it) is a piano-keyboard
app icon we use instead of the stock Orfeo logo. Install it per-user with:

```bash
for s in 16 24 32 48 64 96 128 256 512 1024; do
  install -Dm644 custom/orfeo-piano.png \
    ~/.local/share/icons/hicolor/${s}x${s}/apps/orfeo-piano.png
done
# then point a user-level desktop entry at it
sed 's/^Icon=.*/Icon=orfeo-piano/' /usr/share/applications/orfeo.desktop \
  > ~/.local/share/applications/orfeo.desktop
```

`make-icon.py` needs Python + Pillow (`pip install pillow`) and writes
`orfeo-piano.png` at 1024×1024.

## Notes

- Upstream: <https://github.com/Squarebow/Orfeo> (branch `main`).
- This branch is `webfarmer/Orfeo:customize/49-key-default`.
