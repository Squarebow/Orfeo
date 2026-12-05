import { arrange, TUNE_CENTRE, BASS_CENTRE, type ArrangedNote } from './arranger'
import { handsPlayable, tracksFaults } from './songCheck'
import { handsCrossedShare } from '../utils/practiceReadiness'
import type { RoleNote, RoleTrack } from './partRoles'

export function runArrangerTest(): number {
  console.group('[arranger] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // a 64-second band: a singer low in the voice (A3 around), a bass, a guitar
  // strumming eighths on four chords (two bars each), a fiddle in the gaps
  const D = 64
  const n = (midi: number, time: number, duration = 0.4): RoleNote => ({ midi, time, duration })
  const T = (index: number, notes: RoleNote[], isDrum = false): RoleTrack => ({ index, notes, isDrum, program: 0 })
  const beats = Array.from({ length: D * 2 }, (_, i) => i * 0.5)
  const scale = [57, 59, 60, 62, 64, 62, 60, 59]
  const verse = (t: number) => t < 20 || (t >= 28 && t < 52)
  const singer = beats.filter(t => verse(t)).map((t, i) => n(scale[i % 8], t, 0.45))
  // the fiddle plays eighths in the breaks (20 seconds of them)
  const fiddle = Array.from({ length: D * 4 }, (_, i) => i * 0.25).filter(t => !verse(t)).map((t, i) => n(scale[i % 8] + 19, t, 0.2))
  const CHORDS = [[48, 52, 55], [53, 57, 60], [55, 59, 62], [48, 52, 55]]
  const chordAt = (t: number) => CHORDS[Math.floor(t / 4) % 4]
  const strum = beats.flatMap(t => [0, 0.25].flatMap(d => chordAt(t + d).map(m => n(m, t + d, 0.2))))
  const bass = beats.filter((_, i) => i % 2 === 0).map(t => n(chordAt(t)[0] - 12, t, 0.9))
  const drums = beats.map(t => n(36, t, 0.1))
  const a = arrange([T(0, singer), T(1, bass), T(2, strum), T(3, fiddle), T(9, drums, true)], { duration: D })
  const R = a.notes.filter(x => x.hand === 'R'), L = a.notes.filter(x => x.hand === 'L')
  const as = (track: number) => a.used.find(u => u.track === track)?.as

  check(as(0) === 'tune' && as(3) === 'tune-in-rests' && as(1) === 'bass' && as(2) === 'chord-changes', 'singer = tune, fiddle = tune in the gaps, bass = bass, strum = chord changes')
  const tune = R.filter(x => x.part === 'tune' && x.from === 0)
  check(tune.length === singer.length, 'every note of the tune is kept')
  const med = (ns: ArrangedNote[]) => { const s = ns.map(x => x.midi).sort((p, q) => p - q); return s[s.length >> 1] }
  check(Math.abs(med(tune) - TUNE_CENTRE) <= 6, `the tune moved by octaves to where a right hand plays it (median ${med(tune)})`)
  check(tune.every((x, i) => x.midi - singer[i].midi === tune[0].midi - singer[0].midi && (x.midi - singer[i].midi) % 12 === 0), 'the tune moved by whole octaves, every note the same')
  check(Math.abs(med(L.filter(x => x.part === 'bass')) - BASS_CENTRE) <= 6, 'the bass sits where a left hand plays it')
  check(R.some(x => x.from === 3 && x.part === 'tune'), 'the fiddle carries the tune where the singer rests')
  // the strum: 256 strokes, 8 chord changes
  const changes = new Set(a.notes.filter(x => x.part === 'harmony').map(x => x.time))
  check(changes.size <= 16, `the strum is only its chord changes (${changes.size} moments, from 256 strokes)`)
  // what a lesson needs: playable, no key twice at once, hands apart
  const p = handsPlayable(a.notes)
  check(p.bad === 0, 'every moment playable by two hands')
  const ff = tracksFaults([{ notes: L }, { notes: R }])
  check(ff.stacked === 0 && ff.tooFast === 0, 'no key struck twice at once or too fast')
  check(handsCrossedShare(L, R) === 0, 'the hands never cross')
  check(Math.max(...momentSizes(R)) <= 3 && Math.max(...momentSizes(L)) <= 3, 'at most three keys at once per hand')
  check(!a.notes.some(x => x.from === 9), 'no drums in the hands')

  // karaoke cue notes on key 0 in the singer's track: not music, never in the hands
  const cued = arrange([T(0, [...singer, n(0, 0.1, 0.1), n(0, 30, 0.1)]), T(1, bass), T(2, strum)], { duration: D })
  check(cued.notes.every(x => x.midi >= 21 && x.midi <= 108), 'cue notes below the keyboard: left out, every note on the 88 keys')

  // a tune that dives below the bass: the tune stays, the left hand makes room
  const dive = singer.map((x, i) => (i % 16 >= 12 ? { ...x, midi: x.midi - 24 } : x))
  const d = arrange([T(0, dive), T(1, bass), T(2, strum)], { duration: D })
  const dR = d.notes.filter(x => x.hand === 'R'), dL = d.notes.filter(x => x.hand === 'L')
  check(dR.filter(x => x.part === 'tune').length === dive.length, 'a tune that dives low: every note still there')
  check(handsCrossedShare(dL, dR) === 0, 'a tune that dives low: the hands still never cross')

  // no bass part: the lowest note of each chord change becomes the bass
  const b2 = arrange([T(0, singer), T(1, strum)], { duration: D })
  check(b2.notes.some(x => x.part === 'bass' && x.hand === 'L'), 'no bass part: the left hand still has a bass')
  // nothing but chords: the right hand plays them around middle C
  const c3 = arrange([T(0, strum)], { duration: D })
  check(c3.notes.filter(x => x.hand === 'R').every(x => x.midi >= 60 && x.midi < 72), 'no tune: right-hand chords around middle C')

  // ── the rebuild from the song's own piano part ──
  // a piano part as written: right hand octaves and five-note chords, left hand
  // octave basses and wide chords, beside a singer and a band
  const pR = beats.flatMap(t => { const c = chordAt(t); return [c[0] + 12, c[1] + 12, c[2] + 12, c[0] + 24, c[1] + 24].map(m => ({ ...n(m, t, 0.45), hand: 'R' as const, track: 5 })) })
  const pL = beats.filter((_, i) => i % 2 === 0).flatMap(t => { const c = chordAt(t); return [c[0] - 24, c[0] - 12, c[2] - 12 + 12].map(m => ({ ...n(m, t, 0.9), hand: 'L' as const, track: 6 })) })
  const piano = { tracks: [5, 6], notes: [...pR, ...pL] }
  const band = [T(0, singer), T(1, bass), T(2, strum), T(5, pR), T(6, pL)]
  const e = arrange(band, { duration: D, piano, mode: 'easier' })
  const eR = e.notes.filter(x => x.hand === 'R'), eL = e.notes.filter(x => x.hand === 'L')
  check(e.base === 'piano' && e.notes.every(x => x.part === 'piano'), 'easier: built from the piano part only, nothing from the band')
  check(Math.max(...momentSizes(eR)) <= 3 && Math.max(...momentSizes(eL)) <= 3, 'easier: at most three keys at once per hand')
  const sameName = (ns: ArrangedNote[]) => groups(ns).some(g => new Set(g.map(x => x.midi % 12)).size < g.length)
  const span = (ns: ArrangedNote[]) => Math.max(...groups(ns).map(g => Math.max(...g.map(x => x.midi)) - Math.min(...g.map(x => x.midi))))
  check(!sameName(eR) && !sameName(eL), 'easier: no note doubled in one hand')
  check(span(eR) <= 12 && span(eL) <= 12, 'easier: no stretch past an octave')
  check(groups(pR as unknown as ArrangedNote[]).every(g => eR.some(x => Math.abs(x.time - g[0].time) < 0.01 && x.midi === Math.max(...g.map(y => y.midi)))), "easier: the right hand's top note always kept")
  check(groups(pL as unknown as ArrangedNote[]).every(g => eL.some(x => Math.abs(x.time - g[0].time) < 0.01 && x.midi === Math.min(...g.map(y => y.midi)))), "easier: the left hand's bass always kept")
  // with the tune: the singer on top, the piano gives way where it collides
  const w = arrange(band, { duration: D, piano, mode: 'tune' })
  const wT = w.notes.filter(x => x.part === 'tune'), wR = w.notes.filter(x => x.hand === 'R' && x.part === 'piano')
  check(wT.length === singer.length && wT.every((x, i) => (x.midi - singer[i].midi) % 12 === 0), 'with the tune: every note of the tune, moved by whole octaves')
  check(wR.every(x => !wT.some(t => t.time < x.time + x.duration - 0.03 && x.time < t.time + t.duration - 0.03 && x.midi > t.midi - 3)), "with the tune: no right-hand note at, over or just under the tune while it sounds")
  check(wR.length > 0, 'with the tune: the chord under the tune stays')
  check(Math.max(...momentSizes(w.notes.filter(x => x.hand === 'R'))) <= 3, 'with the tune: still at most three keys at once in the right hand')
  // a tune far over the piano's right hand: the hand never stretches past a tenth
  const lowR = pR.map(x => ({ ...x, midi: x.midi - 12 }))
  const far = arrange([T(0, singer.map(x => ({ ...x, midi: x.midi + 12 }))), T(5, lowR), T(6, pL)], { duration: D, piano: { tracks: [5, 6], notes: [...lowR, ...pL] }, mode: 'tune' })
  const fR = far.notes.filter(x => x.hand === 'R')
  check(handsPlayable(fR).tooWide === 0 && fR.some(x => x.part === 'piano'), 'a tune far over the right hand: no stretch past a tenth, the chord moved up under it')
  // the piano already plays the tune: nothing added
  const plays = { tracks: [5, 6], notes: [...singer.map(x => ({ ...x, midi: x.midi + 12, hand: 'R' as const, track: 5 })), ...pL] }
  const already = arrange([T(0, singer), T(5, plays.notes.filter(x => x.hand === 'R')), T(6, pL)], { duration: D, piano: plays, mode: 'tune' })
  check(!already.notes.some(x => x.part === 'tune') && already.tune === 'in-piano', 'the piano plays the tune (read as the melody itself): nothing added')
  // the singer is the melody, the piano doubles it: still nothing added
  const dbl = arrange([T(0, singer), T(5, plays.notes.filter(x => x.hand === 'R')), T(6, pL)], { duration: D, piano: plays, mode: 'tune', lyricTimes: singer.map(x => x.time) })
  check(!dbl.notes.some(x => x.part === 'tune') && dbl.tune === 'in-piano', 'the singer is the tune and the piano doubles it: nothing added')
  // no piano at all, easier: bass and chords, no tune
  const noTune = arrange([T(0, singer), T(1, bass), T(2, strum)], { duration: D, mode: 'easier' })
  check(noTune.base === 'band' && !noTune.notes.some(x => x.part === 'tune') && noTune.notes.some(x => x.part === 'bass'), 'no piano, easier: bass and chords, no tune')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}

function groups(ns: ArrangedNote[]): ArrangedNote[][] {
  const s = [...ns].sort((a, b) => a.time - b.time), out: ArrangedNote[][] = []
  for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j].time - s[i].time <= 0.03) j++; out.push(s.slice(i, j)); i = j }
  return out
}

function momentSizes(ns: ArrangedNote[]): number[] {
  const s = [...ns].sort((a, b) => a.time - b.time), out: number[] = []
  for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j].time - s[i].time <= 0.03) j++; out.push(j - i); i = j }
  return out.length ? out : [0]
}
