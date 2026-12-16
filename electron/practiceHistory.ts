// ── Practice numbers, kept per song (practice stage 4) ──────────────────────
// Each song's practice history is its own small file in <userData>/practice/,
// never written into the MIDI file and never in the settings file (it grows,
// and the settings file is read on every start). index.json maps a song's
// place in the Library to its file, so a rename or a move in Orfeo only
// rewrites the index, like tags and the file log follow a song.
//
// A song moved or renamed outside Orfeo (Windows Explorer, Finder) is found
// again by its content: keys.json keeps each history's song key (the file's
// bytes, utils/songIdentity.ts), and when a song with no history opens, a
// history whose song is gone from its old place and has the same key moves
// over to the new place. Histories kept before keys.json fall back to the key
// the Library scan remembered for the old place (legacyKey).
//
// The index finds a place whatever its letter case (Song.mid = song.mid, as on
// Windows); places.json keeps each song's place exactly as written, so "is it
// still there?" also works where letter case matters (Linux): before, every
// place with a capital looked moved there, and a copy of a song could take
// over its history (16. 12.).
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, unlinkSync, statSync } from 'fs'
import { join } from 'path'
import { songKey } from '../src/utils/songIdentity'

const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase()

type Index = Record<string, string>   // song path (normalised) → file name
type Keys = Record<string, string>    // history file name → its song's key
type Places = Record<string, string>  // history file name → its song's place as written

export interface PracticeStoreOptions {
  /** the song's key, from its bytes (null: unreadable) */
  keyOf?: (song: string) => string | null
  /** is the song still at this place? */
  exists?: (song: string) => boolean
  /** key remembered elsewhere for a place (the Library scan), for older histories */
  legacyKey?: (song: string) => string | undefined
}

const fileKey = (song: string): string | null => {
  try { const b = readFileSync(song); return songKey(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer) } catch { return null }
}

function readJson<T>(path: string): T | null {
  try { return existsSync(path) ? JSON.parse(readFileSync(path, 'utf-8')) as T : null } catch { return null }
}
// a spare file swapped in, so a power cut never leaves half a file
function writeJson(path: string, data: unknown) {
  const spare = path + '.tmp'
  writeFileSync(spare, JSON.stringify(data))
  renameSync(spare, path)
}

export function practiceStore(dir: string, opts: PracticeStoreOptions = {}) {
  const keyOf = opts.keyOf ?? fileKey
  const exists = opts.exists ?? existsSync
  const indexPath = join(dir, 'index.json')
  const keysPath = join(dir, 'keys.json')
  const placesPath = join(dir, 'places.json')
  const index = (): Index => readJson<Index>(indexPath) ?? {}
  const keys = (): Keys => readJson<Keys>(keysPath) ?? {}
  const places = (): Places => readJson<Places>(placesPath) ?? {}
  /** remember where a history's song is, as written */
  const place = (f: string, song: string) => {
    const pl = places()
    if (pl[f] !== song) { pl[f] = song; writeJson(placesPath, pl) }
  }
  const ensure = () => { if (!existsSync(dir)) mkdirSync(dir, { recursive: true }) }
  const age = (f: string) => { try { return statSync(join(dir, f)).mtimeMs } catch { return 0 } }

  /** A song with no history of its own: is its history waiting at a place
   *  the song has left (moved or renamed outside Orfeo)? Then it moves here.
   *  Two old places with the same song: the one practised last wins. */
  function findMoved(song: string, ix: Index): string | null {
    const pl = places()
    const gone = Object.entries(ix).filter(([p, f]) => !exists(pl[f] ?? p))
    if (!gone.length) return null
    const key = keyOf(song)
    if (!key) return null
    const ks = keys()
    const same = gone.filter(([p, f]) => (ks[f] ?? opts.legacyKey?.(p)) === key)
    if (!same.length) return null
    same.sort((a, b) => age(b[1]) - age(a[1]))
    const [old, f] = same[0]
    delete ix[old]
    ix[norm(song)] = f
    writeJson(indexPath, ix)
    place(f, song)
    return f
  }

  return {
    load(song: string): unknown | null {
      const ix = index()
      const f = ix[norm(song)] ?? findMoved(song, ix)
      return f ? readJson(join(dir, f)) : null
    },
    save(song: string, data: unknown): void {
      ensure()
      const ix = index()
      let f = ix[norm(song)] ?? findMoved(song, ix)
      if (!f) {
        f = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.json`
        ix[norm(song)] = f
        writeJson(indexPath, ix)
      }
      writeJson(join(dir, f), data)
      place(f, song)
      // the song's key, so the history finds it again after a move outside Orfeo
      const key = keyOf(song)
      if (key) {
        const ks = keys()
        if (ks[f] !== key) { ks[f] = key; writeJson(keysPath, ks) }
      }
    },
    forget(song: string): void {
      const ix = index()
      const f = ix[norm(song)]
      if (!f) return
      delete ix[norm(song)]
      writeJson(indexPath, ix)
      try { unlinkSync(join(dir, f)) } catch {}
      const ks = keys()
      if (f in ks) { delete ks[f]; writeJson(keysPath, ks) }
      const pl = places()
      if (f in pl) { delete pl[f]; writeJson(placesPath, pl) }
    },
    /** A song saved as a new version (_ORFEO_vN): the new one starts with a
     *  copy of the history so far, so weeks of progress carry on; the earlier
     *  version keeps its own. A version that already has history keeps it. */
    carry(from: string, to: string): void {
      if (norm(from) === norm(to)) return
      const ix = index()
      const f = ix[norm(from)]
      if (!f || ix[norm(to)]) return
      const data = readJson(join(dir, f))
      if (data === null) return
      const g = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.json`
      writeJson(join(dir, g), data)
      ix[norm(to)] = g
      writeJson(indexPath, ix)
      place(g, to)
      const key = keyOf(to)
      if (key) { const ks = keys(); ks[g] = key; writeJson(keysPath, ks) }
    },
    /** Songs renamed or moved in Orfeo: their history goes with them */
    remap(pairs: { oldPath: string; newPath: string }[]): void {
      if (!pairs.length || !existsSync(indexPath)) return
      const ix = index()
      let changed = false
      for (const { oldPath, newPath } of pairs) {
        const f = ix[norm(oldPath)]
        if (!f || norm(oldPath) === norm(newPath)) continue
        // a song already there keeps its own history
        if (!ix[norm(newPath)]) { ix[norm(newPath)] = f; place(f, newPath) }
        delete ix[norm(oldPath)]
        changed = true
      }
      if (changed) writeJson(indexPath, ix)
    },
  }
}
