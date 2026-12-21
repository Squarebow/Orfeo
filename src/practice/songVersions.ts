// ── Practice mode's Version switch: As written · Easier · With the tune ──────
// Each rebuild is its own lesson version, a file beside the song in its Orfeo
// folder (rebuildSave.ts, marked by arrangedMark.ts). While practising, the
// switch opens the song's other version in place (the user, 5. 12.: separate
// versions, practice mode switches between them). Your place and loop come
// along by bar, so the passage you were on is the passage you land on.
// Shown only when the song has a rebuilt version; the open file is always the
// one marked, and of the others the newest whose hands are approved.
import { create } from 'zustand'
import { useStore } from '../store'
import { parseMidiBuffer } from '../utils/midiParser'
import { songPracticeState } from '../utils/practiceReadiness'
import { openSongByPath } from '../utils/queueControl'
import { usePractice, expectVersionSwitch } from './practiceMode'
import type { ArrangeMode } from './arranger'

export type VersionKind = 'written' | ArrangeMode
export const VERSION_KINDS: VersionKind[] = ['written', 'easier', 'tune']
export interface VersionFile { path: string; kind: VersionKind; n: number; ready: boolean; /** the file has no piano part (the arranger names it so) */ noPiano?: boolean }
export type VersionPick = Partial<Record<VersionKind, VersionFile>>

/** A song that is piano alone (drums aside): every track that plays is a piano.
 *  Its lesson is its own piano part; the arranged versions (Simple piano, Melody
 *  on top) are made from other instruments, so the arranger greys them
 *  (21. 12., the user). A piano left out of the lesson is still a piano. */
export function pianoAlone(tracks: { index: number; program: number; isDrum: boolean }[], notesOf: (index: number) => number): boolean {
  const playing = tracks.filter(t => !t.isDrum && notesOf(t.index) > 0)
  return playing.length > 0 && playing.every(t => t.program >= 0 && t.program <= 7)
}

const norm = (p: string | undefined | null) => (p ?? '').replace(/\\/g, '/').toLowerCase()

/** One file per kind: the open one for its own kind; otherwise a version
 *  ready to practise before one that isn't, then the newest (the original is 0) */
export function pickVersions(files: VersionFile[], openPath?: string): VersionPick {
  const out: VersionPick = {}
  for (const f of files) {
    const b = out[f.kind]
    if (!b || (f.ready && !b.ready) || (f.ready === b.ready && f.n > b.n)) out[f.kind] = f
  }
  const open = files.find(f => norm(f.path) === norm(openPath))
  if (open) out[open.kind] = open
  return out
}

/** The song's versions other than the open file, one per kind: a finished
 *  lesson before one still to finish, then the newest. What the Lesson arranger
 *  offers on a song that already has a lesson, instead of making it again
 *  (17. 12.: the open original hid the finished lesson made from it) */
export function otherVersions(files: VersionFile[], openPath?: string): VersionPick {
  return pickVersions(files.filter(f => norm(f.path) !== norm(openPath)))
}

/** Where `t` falls in the bars: bar index + how far into it (0..1). No bars: the time itself. */
export function barPlace(t: number, bars: number[]): number {
  if (bars.length < 2) return t
  let i = 0
  while (i + 1 < bars.length && bars[i + 1] <= t) i++
  const len = (bars[i + 1] ?? bars[i] + (bars[i] - bars[i - 1])) - bars[i]
  return i + (len > 0 ? Math.max(0, (t - bars[i]) / len) : 0)
}
/** The time at a bar place (barPlace's opposite, in another version's bars) */
export function timeAtBar(p: number, bars: number[]): number {
  if (bars.length < 2) return p
  const i = Math.min(Math.floor(p), bars.length - 1)
  const len = (bars[i + 1] ?? bars[i] + (bars[i] - bars[i - 1])) - bars[i]
  return bars[i] + (p - i) * len
}

// ── What the open song has ──────────────────────────────────────────────────
interface VersionsState {
  of: string | null              // the open song these are for
  kinds: VersionPick
  current: VersionKind | null
  switching: VersionKind | null
}
export const useSongVersions = create<VersionsState>(() => ({ of: null, kinds: {}, current: null, switching: null }))

/** Has the open song a rebuilt version to switch to (or is it one)? */
export const hasVersionSwitch = (s: VersionsState) => !!(s.kinds.easier || s.kinds.tune) && Object.keys(s.kinds).length > 1

const fromBase64 = (b64: string) => { const b = atob(b64), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u }

function describe(m: any, path: string, n: number): VersionFile {
  const s = useStore.getState()
  const st = songPracticeState(m.tracks, { stavePairs: m._stavePairs ?? [], options: { rhMaxFingers: s.rhMaxFingers, lhMaxFingers: s.lhMaxFingers }, unchecked: !!m._handsUnchecked, approved: !!m._handsApproved })
  return { path, n, kind: (m._arranged?.mode as ArrangeMode | undefined) ?? 'written', ready: st.state === 'ready' || st.state === 'one-hand', noPiano: st.state === 'cant' && st.reason === 'no-piano' }
}

let asked = 0
export async function refreshSongVersions(): Promise<void> {
  const req = ++asked
  const midi: any = useStore.getState().midi
  const openPath: string | undefined = midi?._filePath
  if (!openPath || !usePractice.getState().active || !window.electronAPI?.versionsOf) {
    useSongVersions.setState({ of: null, kinds: {}, current: null })
    return
  }
  const current: VersionKind = midi._arranged?.mode ?? 'written'
  // the open song's own answer at once, the others as they're read
  if (norm(useSongVersions.getState().of) !== norm(openPath)) useSongVersions.setState({ of: openPath, kinds: {}, current })
  const kinds = await readVersions(() => req !== asked)
  if (!kinds || req !== asked) return
  useSongVersions.setState({ of: openPath, kinds, current })
}

/** The open song's versions, one per kind (the Lesson arranger's Ready asks
 *  too, outside practice mode). null: no song, or `stale()` said stop. */
export async function readVersions(stale: () => boolean = () => false): Promise<VersionPick | null> {
  const r = await readVersionFiles(stale)
  return r && pickVersions(r.files, r.openPath)
}

/** The open song's versions, one per kind (as readVersions), and its other
 *  versions apart from the open file (otherVersions) */
export async function readAllVersions(stale: () => boolean = () => false): Promise<{ kinds: VersionPick; others: VersionPick } | null> {
  const r = await readVersionFiles(stale)
  return r && { kinds: pickVersions(r.files, r.openPath), others: otherVersions(r.files, r.openPath) }
}

async function readVersionFiles(stale: () => boolean): Promise<{ files: VersionFile[]; openPath: string } | null> {
  const midi: any = useStore.getState().midi
  const openPath: string | undefined = midi?._filePath
  if (!openPath || !window.electronAPI?.versionsOf) return null
  let list: { original: string | null; versions: { path: string; n: number }[] }
  try { list = await window.electronAPI.versionsOf(openPath) } catch { return null }
  if (stale()) return null
  const all = [...(list.original ? [{ path: list.original, n: 0 }] : []), ...list.versions]
  const files: VersionFile[] = []
  for (const f of all) {
    if (norm(f.path) === norm(openPath)) {
      // what's open, as it is now (its hands may have been approved since it was saved)
      const s = useStore.getState()
      const tracks = midi.tracks.map((t: any) => { const ts = s.tracks.find(x => x.index === t.index); return { ...t, group: ts?.group ?? t.group, isDrum: ts?.isDrum ?? t.isDrum, trackName: ts?.trackName } })
      files.push(describe({ ...midi, tracks }, openPath, f.n))
      continue
    }
    try {
      const r = await window.electronAPI.loadMidiFromPath(f.path)
      if (stale()) return null
      if (!r?.base64) continue
      const u8 = fromBase64(r.base64)
      files.push(describe(parseMidiBuffer(u8.buffer as ArrayBuffer, r.fileName ?? '', f.path), f.path, f.n))
    } catch { /* not readable: left out */ }
  }
  return stale() ? null : { files, openPath }
}

/** Open the song's other version, keeping your place and loop by bar */
export async function switchVersion(kind: VersionKind): Promise<void> {
  const v = useSongVersions.getState()
  const f = v.kinds[kind]
  if (!f || kind === v.current || v.switching) return
  const s = useStore.getState()
  const oldPath: string | undefined = (s.midi as any)?._filePath
  const bars = s.barStarts.slice()
  const place = barPlace(s.currentTime, bars)
  const loop = s.loopStart != null && s.loopEnd != null
    ? { a: barPlace(s.loopStart, bars), b: barPlace(s.loopEnd, bars), active: s.loopRegionActive } : null
  useSongVersions.setState({ switching: kind })
  // practice mode keeps how you practise across the switch (practiceMode.ts)
  expectVersionSwitch(f.path)
  try { await openSongByPath(f.path) } finally { useSongVersions.setState({ switching: null }) }
  const n = useStore.getState()
  if (norm((n.midi as any)?._filePath) !== norm(f.path)) { expectVersionSwitch(null); return }   // not opened (kept the song with unsaved changes)
  const nb = n.barStarts
  const dur = n.midi?.duration ?? Infinity
  const at = (p: number) => Math.max(0, Math.min(dur, timeAtBar(p, nb)))
  useStore.setState({ currentTime: at(place) })
  if (loop) useStore.setState({ loopStart: at(loop.a), loopEnd: at(loop.b), loopRegionActive: loop.active })
  // the queue's song is this one in its other version
  const q = n.queue
  if (oldPath && norm(q.paths[q.index]) === norm(oldPath)) {
    useStore.setState({ queue: { paths: q.paths.map((p, i) => (i === q.index ? f.path : p)), index: q.index } })
  }
}

// kept up to date while practising: another song, or practice mode opened
useStore.subscribe((s, prev) => {
  if (s.midi === prev.midi) return
  // Hands apart moved notes in the same file (handsApart.ts): nothing to look up
  if (norm((s.midi as any)?._filePath) === norm((prev.midi as any)?._filePath) && useSongVersions.getState().of) return
  void refreshSongVersions()
})
usePractice.subscribe((p, prev) => {
  if (p.active !== prev.active || (p.songReady && !prev.songReady)) void refreshSongVersions()
})
