// ── Songs moved or renamed outside Orfeo ─────────────────────────────────────
// The user, 5. 12.: songs get moved between folders in Windows Explorer (to
// consolidate the Library), and their tags, the practice queue, stars and the
// hidden mark stayed behind at the old place. Orfeo keeps the content key
// (utils/songIdentity.ts) of every song that carries one of those marks;
// when such a song is gone from its place and a Library song has the same
// key, the marks move to it (the renderer's remapLibraryPaths, and the main
// process's file log and practice history, remapFileLog in main.ts).
// Older places use the key the Library scan remembered (libraryTrustIndex).
import { songKey } from '../src/utils/songIdentity'

export interface KeyRecord { size: number; mtime: number; key: string }
export type KeyRecords = Record<string, KeyRecord>   // normalised path → its song's key
export interface MovedDeps {
  stat: (p: string) => Promise<{ size: number; mtime: number } | null>
  read: (p: string) => Promise<Uint8Array>
  /** the key the Library scan remembered for a place, for marks older than the records */
  legacyKey?: (p: string) => string | undefined
}

export const normPath = (p: string) => p.replace(/\\/g, '/').toLowerCase()
const base = (p: string) => normPath(p).split('/').pop() ?? ''

async function keyFor(p: string, rec: KeyRecords, d: MovedDeps): Promise<string | null> {
  const st = await d.stat(p)
  if (!st) return null
  const r = rec[normPath(p)]
  if (r && r.size === st.size && r.mtime === st.mtime) return r.key
  try {
    const b = await d.read(p)
    const key = songKey(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
    rec[normPath(p)] = { size: st.size, mtime: st.mtime, key }
    return key
  } catch { return null }
}

/** Marked songs (`wanted`) gone from their place, and where in the Library
 *  (`library`) each went. `records` is updated in place (keep it for next time). */
export async function findMovedSongs(wanted: string[], library: string[], records: KeyRecords, d: MovedDeps): Promise<{ oldPath: string; newPath: string }[]> {
  const seen = new Set<string>()
  const marked = wanted.filter(p => { const k = normPath(p); if (seen.has(k)) return false; seen.add(k); return true })
  const gone: { path: string; key: string }[] = []
  for (const p of marked) {
    if (await d.stat(p)) { await keyFor(p, records, d); continue }   // still there: its key kept for a later move
    const key = records[normPath(p)]?.key ?? d.legacyKey?.(p)
    if (key) gone.push({ path: p, key })
  }
  if (!gone.length) return []
  const want = new Set(gone.map(g => g.key))
  const byKey = new Map<string, string[]>()
  for (const p of library) {
    const k = await keyFor(p, records, d)
    if (k && want.has(k)) byKey.set(k, [...(byKey.get(k) ?? []), p])
  }
  const markedNow = new Set(marked.map(normPath))
  const pairs: { oldPath: string; newPath: string }[] = []
  for (const g of gone) {
    const found = byKey.get(g.key)
    if (!found?.length) continue
    // two copies of the same file: one without marks of its own first, then the same name
    const rank = (p: string) => (markedNow.has(normPath(p)) ? 2 : 0) + (base(p) === base(g.path) ? 0 : 1)
    const to = [...found].sort((a, b) => rank(a) - rank(b))[0]
    pairs.push({ oldPath: g.path, newPath: to })
    delete records[normPath(g.path)]
  }
  return pairs
}

/** Records of places neither marked nor in the Library any more are dropped */
export function pruneRecords(records: KeyRecords, keep: string[]): void {
  const k = new Set(keep.map(normPath))
  for (const p of Object.keys(records)) if (!k.has(p)) delete records[p]
}
