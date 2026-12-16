import { mkdtempSync, rmSync, readdirSync, mkdirSync, writeFileSync, renameSync, unlinkSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { practiceStore } from './practiceHistory'
import { songKey } from '../src/utils/songIdentity'

export function runPracticeHistoryTest(): number {
  console.group('[practiceHistory] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const dir = join(mkdtempSync(join(tmpdir(), 'orfeo-practice-')), 'practice')
  try {
    const st = practiceStore(dir)
    check(st.load('C:\\Lib\\a.mid') === null, 'nothing kept yet')
    st.save('C:\\Lib\\a.mid', { v: 1, sessions: [1] })
    check((st.load('C:/lib/A.mid') as any)?.sessions?.[0] === 1, 'kept, found again whatever the slashes and capitals')
    st.save('C:\\Lib\\a.mid', { v: 1, sessions: [1, 2] })
    check(readdirSync(dir).filter(f => !['index.json', 'keys.json', 'places.json'].includes(f)).length === 1, 'one file per song, written over')
    check(!readdirSync(dir).some(f => f.endsWith('.tmp')), 'no spare file left behind')

    st.remap([{ oldPath: 'C:\\Lib\\a.mid', newPath: 'C:\\Lib\\Jazz\\a.mid' }])
    check(st.load('C:\\Lib\\a.mid') === null && (st.load('C:\\Lib\\Jazz\\a.mid') as any)?.sessions?.length === 2, 'moved: the history goes with the song')

    st.save('C:\\Lib\\b.mid', { v: 1, sessions: [9] })
    st.remap([{ oldPath: 'C:\\Lib\\Jazz\\a.mid', newPath: 'C:\\Lib\\b.mid' }])
    check((st.load('C:\\Lib\\b.mid') as any)?.sessions?.[0] === 9, 'a song already there keeps its own history')

    // a new version carries on the history; each then keeps its own
    st.carry('C:/Lib/b.mid', 'C:/Lib/Orfeo/b_ORFEO_v1.mid')
    check((st.load('C:/Lib/Orfeo/b_ORFEO_v1.mid') as any)?.sessions?.[0] === 9, 'a new version starts with the history so far')
    st.save('C:/Lib/Orfeo/b_ORFEO_v1.mid', { v: 1, sessions: [9, 10] })
    check((st.load('C:/Lib/b.mid') as any)?.sessions?.length === 1, 'the earlier version keeps its own history')
    st.save('C:/Lib/c.mid', { v: 1, sessions: [5] })
    st.carry('C:/Lib/c.mid', 'C:/Lib/Orfeo/b_ORFEO_v1.mid')
    check((st.load('C:/Lib/Orfeo/b_ORFEO_v1.mid') as any)?.sessions?.length === 2, 'a version with history of its own keeps it')

    st.forget('C:\\Lib\\b.mid')
    check(st.load('C:\\Lib\\b.mid') === null, 'forgotten')

    // ── moved or renamed outside Orfeo: found again by the song's content ──
    const lib = join(dir, '..', 'lib')
    mkdirSync(join(lib, 'Jazz'), { recursive: true })
    const song = (name: string, body: string) => { const p = join(lib, name); writeFileSync(p, body); return p }
    const m = practiceStore(join(dir, '..', 'practice2'))
    const a = song('blue.mid', 'MThd blue')
    m.save(a, { v: 1, sessions: [1, 2] })
    const a2 = join(lib, 'Jazz', 'Blue in Green.mid')
    renameSync(a, a2)                                   // moved and renamed in Explorer
    check((m.load(a2) as any)?.sessions?.length === 2, 'moved and renamed outside Orfeo: the history finds the song')
    check(m.load(a) === null, 'the old place no longer has it')
    m.save(a2, { v: 1, sessions: [1, 2, 3] })
    check((m.load(a2) as any)?.sessions?.length === 3, 'and goes on at the new place')

    const other = song('other.mid', 'MThd other')
    check(m.load(other) === null, 'a different song never takes it')
    const c = song('waltz.mid', 'MThd waltz')
    m.save(c, { v: 1, sessions: [7] })
    const twin = song('waltz copy.mid', 'MThd waltz')
    check(m.load(twin) === null, 'a copy beside a song still in place starts its own')

    // a system where letter case matters (Linux): a song whose place has
    // capitals is still in place, so a copy of it starts its own history
    {
      const there = new Set(['/home/Ana/Music/Waltz.mid', '/home/Ana/Music/Waltz copy.mid'])
      const cs = practiceStore(join(dir, '..', 'practice4'), { keyOf: () => 'same-song', exists: (p) => there.has(p) })
      cs.save('/home/Ana/Music/Waltz.mid', { v: 1, sessions: [7] })
      check(cs.load('/home/Ana/Music/Waltz copy.mid') === null, 'letter case matters: a copy beside a song still in place starts its own')
      check((cs.load('/home/Ana/Music/Waltz.mid') as any)?.sessions?.[0] === 7, 'letter case matters: the song keeps its history')
      there.delete('/home/Ana/Music/Waltz.mid'); there.add('/home/Ana/Jazz/Waltz.mid')
      check((cs.load('/home/Ana/Jazz/Waltz.mid') as any)?.sessions?.[0] === 7, 'letter case matters: moved, the history still finds it')
    }

    // older histories: the key the Library scan remembered for the old place
    const legacyDir = join(dir, '..', 'practice3')
    const old = join(lib, 'old place.mid')
    const L = practiceStore(legacyDir, { keyOf: () => null })
    writeFileSync(old, 'MThd legacy'); L.save(old, { v: 1, sessions: [4] }); unlinkSync(old)
    const moved = song('new place.mid', 'MThd legacy')
    const keyOfMoved = songKey(new TextEncoder().encode('MThd legacy').buffer as ArrayBuffer)
    const L2 = practiceStore(legacyDir, { legacyKey: (p) => (p.toLowerCase().endsWith('old place.mid') ? keyOfMoved : undefined) })
    check((L2.load(moved) as any)?.sessions?.[0] === 4, 'an older history follows by the key the Library scan kept')
  } finally {
    rmSync(join(dir, '..'), { recursive: true, force: true })
  }
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
