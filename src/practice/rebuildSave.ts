// ── Rebuild the open song's piano part and save it as a new lesson version ───
// The arranger (arrangeSong.ts) on the open song, saved the way Prepare saves
// (main.ts › noteEditor:save, a new _ORFEO_vN beside the song), then opened in
// its place, the band kept. It opens marked "not checked yet": the hands are checked and
// approved like any prepared song. A rebuild of a rebuild starts from the
// original, so "easier" and "with the tune" are always made from the song as
// written; the version keeps the original's name (arrangedMark.ts).
import { useStore } from '../store'
import { arrangeBytes, type ArrangeChoices } from './arrangeSong'
import type { Arrangement, ArrangeMode } from './arranger'
import { parseMidiBuffer } from '../utils/midiParser'
import { detectKeyFromTracks, parseKeySignature } from '../utils/keyDetection'

const toBase64 = (u8: Uint8Array) => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s) }
const fromBase64 = (b64: string) => { const b = atob(b64), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u }

/** `choices`: the Lesson arranger's step 1 (sounds fixed, tracks left out, sources chosen) */
export async function rebuildAndSave(mode: ArrangeMode, choices: ArrangeChoices = {}): Promise<{ ok: true; arrangement: Arrangement } | { ok: false; why: 'no-song' | 'no-notes' | 'save' }> {
  const s = useStore.getState()
  const open: any = s.midi
  const openPath: string | undefined = open?._filePath
  if (!open || !openPath) return { ok: false, why: 'no-song' }
  // from the song as written: a rebuilt version goes back to its original
  let source: Uint8Array | null = null
  let original = openPath
  const from = open._arranged ? await window.electronAPI.originalOf(openPath).catch(() => null) : null
  if (from) {
    const r = await window.electronAPI.loadMidiFromPath(from).catch(() => null)
    if (r?.base64) { source = fromBase64(r.base64); original = from }
  }
  if (!source) {
    const raw = (open._unmovedRaw ?? open._raw) as ArrayBuffer | undefined
    if (!raw) return { ok: false, why: 'no-song' }
    source = new Uint8Array(raw)
  }
  const { bytes, arrangement } = arrangeBytes(source, { mode, original, options: { rhMaxFingers: s.rhMaxFingers, lhMaxFingers: s.lhMaxFingers }, ...choices })
  if (!arrangement.notes.length) return { ok: false, why: 'no-notes' }
  const summary = mode === 'easier' ? 'Piano part rebuilt: easier to play' : 'Piano part rebuilt: with the tune on top'
  const result = await window.electronAPI.saveNoteEditor({ filePath: original, base64: toBase64(bytes), summary, newVersion: true })
  if (!result?.ok || !result.base64 || !result.filePath) return { ok: false, why: 'save' }
  s.notifyLibrarySaved(result.filePath)
  const u8 = fromBase64(result.base64)
  const parsed = parseMidiBuffer(u8.buffer as ArrayBuffer, result.fileName ?? "", result.filePath)
  useStore.getState().setMidi(parsed)
  const k = (parsed as any)._keySignature
  useStore.getState().setDetectedKey(k != null ? parseKeySignature(k.key, k.scale) : detectKeyFromTracks(parsed.tracks))
  return { ok: true, arrangement }
}
