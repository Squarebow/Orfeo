import { findMovedSongs, pruneRecords, type KeyRecords, type MovedDeps } from './movedSongs'
import { songKey } from '../src/utils/songIdentity'
import { remapQueue } from '../src/utils/practiceQueue'
import { remapSongTags } from '../src/utils/libraryTags'

export async function runMovedSongsTest(): Promise<number> {
  console.group('[movedSongs] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // a pretend disk: path → content
  const disk = new Map<string, string>()
  let reads = 0
  const deps = (legacy: Record<string, string> = {}): MovedDeps => ({
    stat: async (p) => (disk.has(p) ? { size: disk.get(p)!.length, mtime: 1 } : null),
    read: async (p) => { reads++; return new TextEncoder().encode(disk.get(p)!) },
    legacyKey: (p) => legacy[p],
  })
  const key = (s: string) => songKey(new TextEncoder().encode(s).buffer as ArrayBuffer)

  disk.set('D:/Midi/a.mid', 'song a'); disk.set('D:/Midi/b.mid', 'song b')
  const rec: KeyRecords = {}
  check((await findMovedSongs(['D:/Midi/a.mid'], ['D:/Midi/a.mid', 'D:/Midi/b.mid'], rec, deps())).length === 0, 'nothing moved: nothing found')
  check(rec['d:/midi/a.mid']?.key === key('song a'), 'a marked song\'s key is kept while it is in place')

  // moved and renamed in Explorer
  disk.delete('D:/Midi/a.mid'); disk.set('D:/Midi/Library/A (new name).mid', 'song a')
  const lib = ['D:/Midi/Library/A (new name).mid', 'D:/Midi/b.mid']
  const pairs = await findMovedSongs(['D:/Midi/a.mid'], lib, rec, deps())
  check(pairs.length === 1 && pairs[0].oldPath === 'D:/Midi/a.mid' && pairs[0].newPath === 'D:/Midi/Library/A (new name).mid', 'moved and renamed: found by its content')
  check(!rec['d:/midi/a.mid'], 'the old place is forgotten once found')

  // an older mark: the key the Library scan remembered
  disk.set('D:/Midi/Library/c.mid', 'song c')
  const p2 = await findMovedSongs(['D:/Old/c.mid'], ['D:/Midi/Library/c.mid'], {}, deps({ 'D:/Old/c.mid': key('song c') }))
  check(p2.length === 1 && p2[0].newPath === 'D:/Midi/Library/c.mid', 'older marks follow by the Library scan\'s key')

  // gone with no key known, or no song with that content: left alone
  check((await findMovedSongs(['D:/Old/x.mid'], lib, {}, deps())).length === 0, 'no key known: left alone')
  check((await findMovedSongs(['D:/Old/x.mid'], lib, {}, deps({ 'D:/Old/x.mid': key('deleted song') }))).length === 0, 'deleted, not moved: left alone')

  // two copies: one without marks of its own wins, then the same name
  disk.set('D:/Midi/Library/d.mid', 'song d'); disk.set('D:/Midi/Top/d.mid', 'song d'); disk.set('D:/Midi/Top/other d.mid', 'song d')
  const p3 = await findMovedSongs(['D:/Old/d.mid', 'D:/Midi/Library/d.mid'], ['D:/Midi/Library/d.mid', 'D:/Midi/Top/other d.mid', 'D:/Midi/Top/d.mid'], {}, deps({ 'D:/Old/d.mid': key('song d') }))
  check(p3.length === 1 && p3[0].newPath === 'D:/Midi/Top/d.mid', `two copies: the unmarked one with the same name (${p3[0]?.newPath})`)

  // nothing gone: the Library isn't read at all
  reads = 0
  const r2: KeyRecords = {}
  await findMovedSongs(['D:/Midi/b.mid'], lib, r2, deps())
  await findMovedSongs(['D:/Midi/b.mid'], lib, r2, deps())
  check(reads === 1, `only the marked song is read, once (${reads} reads)`)

  pruneRecords(r2, ['D:/Midi/c.mid'])
  check(Object.keys(r2).length === 0, 'records of places no longer marked or in the Library are dropped')

  // the marks merge rather than double
  const q = remapQueue({ paths: ['D:/Old/a.mid', 'D:/New/a.mid', 'D:/z.mid'], index: 2 }, [{ oldPath: 'D:/Old/a.mid', newPath: 'D:/New/a.mid' }])
  check(q.paths.join() === 'D:/New/a.mid,D:/z.mid' && q.index === 1, `queue: a song moved onto one already queued is there once (${q.paths.join()} @${q.index})`)
  const t = remapSongTags({ 'D:/Old/a.mid': ['Test2.0', 'Pop'], 'D:/New/a.mid': ['pop', 'Jazz'] }, [{ oldPath: 'D:/Old/a.mid', newPath: 'D:/New/a.mid' }])
  check(Object.keys(t).length === 1 && t['D:/New/a.mid'].length === 3, `tags: both sets, each once (${JSON.stringify(t)})`)

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
