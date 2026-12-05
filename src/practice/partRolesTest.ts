import { readParts, partStats, tuneScore, type RoleNote, type RoleTrack } from './partRoles'
import { lyricTicks } from '../utils/lyricsCheck'

export function runPartRolesTest(): number {
  console.group('[partRoles] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // a 64-second song, two beats a second
  const D = 64
  const n = (midi: number, time: number, duration = 0.4): RoleNote => ({ midi, time, duration })
  const T = (index: number, notes: RoleNote[], isDrum = false): RoleTrack => ({ index, notes, isDrum, program: 0 })
  const beats = Array.from({ length: D * 2 }, (_, i) => i * 0.5)
  // a tune: steps up and down a scale, a breath every 8 bars
  const scale = [67, 69, 71, 72, 74, 72, 71, 69]
  const tune = beats.filter((t, i) => i % 16 < 14).map((t, i) => n(scale[i % 8] + (Math.floor(i / 32) % 2 ? 2 : 0), t, 0.45))
  const bass = beats.filter((_, i) => i % 2 === 0).map((t, i) => n([36, 41, 43, 36][Math.floor(i / 4) % 4], t, 0.9))
  const strum = beats.flatMap(t => [55, 59, 62].map(m => n(m, t, 0.2)))
  const chords = beats.filter((_, i) => i % 4 === 0).flatMap((t, i) => ([[60, 64, 67], [60, 65, 69], [62, 67, 71], [59, 62, 67]][i % 4]).map(m => n(m, t, 1.8)))
  // an arpeggio going round the same four keys all song, lower than the tune
  const arp = Array.from({ length: D * 4 }, (_, i) => n([60, 64, 67, 64][i % 4], i * 0.25, 0.2))
  const colour = [n(84, 10), n(86, 10.5), n(88, 11)]
  const drums = beats.map(t => n(36, t, 0.1))

  const parts = readParts([T(0, tune), T(1, bass), T(2, strum), T(3, chords), T(4, arp), T(5, colour), T(6, drums, true)], { duration: D })
  const role = (i: number) => parts.find(p => p.track === i)?.role
  check(role(0) === 'melody', 'the tune is the melody')
  check(role(1) === 'bass', 'single low notes: the bass')
  check(role(2) === 'strum', 'the same chord on every beat: a strum')
  check(role(3) === 'chords', 'chords that change: chords')
  check(role(4) === 'line', 'an arpeggio going round, all song long: a line, not the melody')
  check(role(5) === 'colour', 'three notes: colour')
  check(role(6) === 'drums', 'the drum channel: drums')
  check(tuneScore(partStats(tune, D)) > tuneScore(partStats(arp, D)), 'the tune sounds more like a tune than the arpeggio')

  // a whistle in the breaks: plays where the singer rests
  const verse = tune.filter(x => x.time < 32)
  const whistle = beats.filter(t => t >= 34).map((t, i) => n(scale[i % 8] + 12, t, 0.45))
  const harmony = verse.map(x => n(x.midi - 4, x.time, x.duration))
  const duet = readParts([T(0, verse), T(1, whistle), T(2, harmony)], { duration: D })
  const sung = duet.find(p => p.role === 'melody')
  check(sung?.track === 0, 'the singer (the longer, stepwise line) is the melody')
  const wh = duet.find(p => p.track === 1)!, hm = duet.find(p => p.track === 2)!
  check(wh.role === 'line' && (wh.rests ?? 0) > 0.8, 'the whistle plays while the melody rests')
  check(hm.role === 'line' && (hm.rests ?? 1) < 0.2, 'the harmony voice sings over the melody')

  // lyrics decide: the part whose notes start on the syllables sings them
  const words = verse.map(x => x.time)
  const sing = readParts([T(0, verse), T(1, harmony.map(x => n(x.midi, x.time + 0.25, x.duration)))], { duration: D, lyricTimes: words })
  check(sing.find(p => p.role === 'melody')?.track === 0 && /lyrics/.test(sing.find(p => p.role === 'melody')!.why), 'with lyrics: the part that sings them')
  // a busy strum lands on most syllables by chance, but most of its strokes fall between them
  const busy = Array.from({ length: D * 8 }, (_, i) => n(64 + (i % 3), i * 0.125, 0.1))
  const st = partStats(busy, D, words)
  check((st.sings ?? 0) > 0.9 && (st.onWords ?? 1) < 0.3, 'a busy line hits the syllables by chance, few of its own notes are on them')

  // the syllable times out of a .kar file's text events
  check(lyricTicks(karFile()).length === 60, 'a .kar file: one time per sung syllable, header lines left out')
  check(lyricTicks(new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 0, 1, 0xe0])).length === 0, 'no tracks: no syllables')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}

/** A minimal .kar: the karaoke mark, then 60 syllables as text events, 120 ticks apart */
function karFile(): Uint8Array {
  const ev: number[] = []
  const text = (delta: number, s: string) => { ev.push(delta, 0xff, 0x01, s.length, ...[...s].map(c => c.charCodeAt(0))) }
  text(0, '@KMIDI KARAOKE FILE')
  for (let i = 0; i < 60; i++) text(i ? 120 : 0, i % 8 === 0 ? '/la' : 'la')
  ev.push(0, 0xff, 0x2f, 0)
  const len = ev.length
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 1, 1, 0xe0,
    0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...ev])
}
