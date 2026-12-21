import { pickVersions, otherVersions, barPlace, timeAtBar, hasVersionSwitch, pianoAlone, type VersionFile } from './songVersions'

export function runSongVersionsTest(): number {
  console.group('[songVersions] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const f = (path: string, kind: VersionFile['kind'], n: number, ready: boolean): VersionFile => ({ path, kind, n, ready })

  const files = [
    f('D:/m/Song.mid', 'written', 0, false),
    f('D:/m/Orfeo/Song_ORFEO_v1.mid', 'written', 1, true),
    f('D:/m/Orfeo/Song_ORFEO_v2.mid', 'easier', 2, true),
    f('D:/m/Orfeo/Song_ORFEO_v3.mid', 'easier', 3, false),
    f('D:/m/Orfeo/Song_ORFEO_v4.mid', 'written', 4, true),
  ]
  const p = pickVersions(files)
  check(p.written?.n === 4, 'as written: the newest version ready to practise')
  check(p.easier?.n === 2, 'easier: a ready one before a newer one whose hands are not approved')
  check(!p.tune, 'no tune version: none offered')
  const open = pickVersions(files, 'd:\\m\\Orfeo\\Song_ORFEO_v1.mid')
  check(open.written?.n === 1, 'the open file is the one for its kind, whatever the slashes and case')
  check(pickVersions([f('a', 'written', 0, false), f('b', 'written', 1, false)]).written?.path === 'b', 'none ready: the newest')

  check(hasVersionSwitch({ of: 'x', kinds: { written: files[1], easier: files[2] }, current: 'written', switching: null }), 'a rebuilt version beside the song: the switch shows')
  check(!hasVersionSwitch({ of: 'x', kinds: { written: files[1] }, current: 'written', switching: null }), 'only as written: no switch')
  check(!hasVersionSwitch({ of: 'x', kinds: { easier: files[2] }, current: 'easier', switching: null }), 'only the open rebuild: nothing to switch to')

  // bars at 0, 2, 4, 6 s in one version; 0, 2.5, 5, 7.5 s in the other
  const a = [0, 2, 4, 6], b = [0, 2.5, 5, 7.5]
  check(Math.abs(barPlace(3, a) - 1.5) < 1e-9, 'halfway through the second bar')
  check(Math.abs(timeAtBar(barPlace(3, a), b) - 3.75) < 1e-9, 'the same place by bar in the other version')
  check(Math.abs(timeAtBar(barPlace(7, a), b) - 8.75) < 1e-9, 'past the last bar line: the last bar length carries on')
  check(timeAtBar(barPlace(4.2, []), []) === 4.2, 'no bars: the time itself')

  // the original open, its finished lesson beside it: offered, not hidden behind the original
  const orig = 'd:\\m\\Song.mid'
  const vs: VersionFile[] = [
    { path: orig, kind: 'written', n: 0, ready: false },
    { path: 'd:\\m\\Orfeo\\Song_ORFEO_v1.mid', kind: 'written', n: 1, ready: true },
    { path: 'd:\\m\\Orfeo\\Song_ORFEO_v2.mid', kind: 'written', n: 2, ready: false },
  ]
  check(pickVersions(vs, orig).written?.n === 0, 'one per kind: the open original stands for its kind')
  check(otherVersions(vs, orig).written?.n === 1, 'the other versions: the finished lesson, before a newer one not finished')
  check(Object.keys(otherVersions([vs[0]], orig)).length === 0, 'no other version: nothing to offer')

  console.log(`${pass} passed, ${fail} failed`)
  // piano alone: every playing track a piano, drums and empty tracks aside
  const tr = (index: number, program: number, isDrum = false) => ({ index, program, isDrum })
  const notes = (counts: Record<number, number>) => (i: number) => counts[i] ?? 0
  check(pianoAlone([tr(0, 0), tr(1, 0)], notes({ 0: 300, 1: 200 })), 'two piano hands: piano alone')
  check(pianoAlone([tr(0, 0), tr(1, 0), tr(2, 1)], notes({ 0: 300, 1: 200, 2: 90 })), 'a left-out second piano is still a piano')
  check(pianoAlone([tr(0, 0), tr(1, 0), tr(9, 0, true)], notes({ 0: 300, 1: 200, 9: 500 })), 'drums aside')
  check(pianoAlone([tr(0, 0), tr(1, 0), tr(2, 33)], notes({ 0: 300, 1: 200 })), 'an empty bass track does not count')
  check(!pianoAlone([tr(0, 0), tr(1, 0), tr(2, 33)], notes({ 0: 300, 1: 200, 2: 150 })), 'a bass that plays: a band')
  check(!pianoAlone([tr(0, 0), tr(1, 52)], notes({ 0: 300, 1: 80 })), 'a voice: a band')
  check(!pianoAlone([], notes({})), 'nothing plays: not piano alone')
  console.groupEnd()
  return fail
}
