import { useStore } from '../../store'
import type { ParsedMidi } from '../../types'
import { findTiming, type FNote } from './finder'
import { otherChoices } from './choices'
import { withSureMarks } from './sure'
import { barsOf, bpmOf, gridMap, hitsOf, moveOne, segmentOf, settle, tapPlace, type FoundBars } from './bars'
import { applyTempoCorrection, correctionToFile, correctionToSong, sanitizeCorrections } from '../tempoCorrection'
import { cancelTap, changeBarsFromHere, isTapCapturing, keepTap, registerTap, setBarPattern } from '../tapTempoSession'
import { openFixTiming, hearAnother, moveTheOne, finishPlace, followPlace, stepPlace, watchPlace, placeIsRight, keepFix } from '../fixTimingSession'

// A tune with a clear beat: bass on 1, chords, a melody, drums. `at` = the time of beat b.
function tune(bars: number, perBar: number, at: (b: number) => number): FNote[] {
  const out: FNote[] = [], roots = [36, 41, 43, 36]
  const n = (b: number, len: number, p: number, v: number, x: Partial<FNote> = {}) => out.push({ t: at(b), d: at(b + len) - at(b), p, v, drum: false, bass: false, ...x })
  for (let bar = 0; bar < bars; bar++) {
    const b = bar * perBar, r = roots[bar % 4]
    n(b, perBar, r, 0.9, { bass: true })
    n(b, 0.1, 36, 0.9, { drum: true })
    for (let k = 1; k < perBar; k++) { for (const p of [r + 16, r + 19, r + 24]) n(b + k, 0.8, p, 0.5); n(b + k, 0.1, perBar === 4 && k % 2 ? 38 : 42, 0.7, { drum: true }) }
    n(b, 1.5, r + 36, 0.8); n(b + 1.5, 0.5, r + 38, 0.6); n(b + 2, perBar - 2, r + 40, 0.7)
  }
  return out
}

const EVEN: FoundBars = { beats: Array.from({ length: 41 }, (_, i) => 1 + i * 0.5), ones: [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40], perBar: 4, places: [{ from: 7, to: 13 }] }

function song(): ParsedMidi {
  const beats = Array.from({ length: 45 }, (_, i) => i)
  return {
    fileName: 't.mid', duration: 40, bpm: 60, timeSignatureNumerator: 4, timeSignatureDenominator: 4, tracks: [], noteCount: 0,
    ...({ _beatTimes: beats, _barTimes: beats.filter(b => b % 4 === 0), _barStarts: beats.filter(b => b % 4 === 0), _tempoMap: [{ bpm: 60, time: 0 }], _timeSigMap: [{ num: 4, den: 4, time: 0 }], _raw: new Uint8Array([7, 7, 7]).buffer } as any),
  } as ParsedMidi
}

export function runFixTimingTest(): number {
  console.group('[fix timing] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const near = (a: number, b: number, tol = 1e-3) => Math.abs(a - b) <= tol
  const rising = (x: number[]) => x.every((t, i) => i === 0 || t > x[i - 1])

  // ── Finding ────────────────────────────────────────────────────────────────
  for (const [perBar, bpm] of [[4, 120], [3, 132]]) {
    const at = (b: number) => 0.7 + b * 60 / bpm, notes = tune(24, perBar, at), res = findTiming(notes)!
    const found = barsOf(withSureMarks(notes, res), hitsOf(notes), true)
    check(near(bpmOf(found), bpm, 1.5), `${bpm} bpm heard, got ${bpmOf(found).toFixed(1)}`)
    check(found.perBar === perBar, `${perBar} beats a bar, got ${found.perBar}`)
    check(near(found.beats[found.ones[0]], at(0), 0.005), `bar 1 on the first bass note, got ${found.beats[found.ones[0]]}`)
    const others = otherChoices(notes, res)
    check(others.length >= 1 && others.every(o => o.beats.length >= 8 && rising(o.beats)), 'other choices, each with bars')
  }
  check(findTiming([]) === null, 'no notes, no beat')
  check(JSON.stringify(settle([1.01, 1.52, 1.99], [{ t: 1, w: 1 }, { t: 2, w: 1 }])) === '[1,1.5,2]', 'beats go to their notes, and sit even between them')

  // ── Bars, the 1, taps ──────────────────────────────────────────────────────
  const later = moveOne(EVEN, 1), back = moveOne(later, -1)
  check(later.ones[0] === 1 && back.ones.join() === EVEN.ones.join(), 'the 1 moves and comes back')
  check(moveOne(EVEN, -1).ones.join() === '3,7,11,15,19,23,27,31,35,39', 'one beat earlier')

  const map = gridMap(later, 25)
  check(map.beats[0] === 0 && map.beats.at(-1)! >= 25 && rising(map.beats), 'from the start of the song to its end')
  check(near(map.bars[0], 1.5) || near(map.bars[0] + 2, 1.5), `bars counted back, got ${map.bars[0]}`)
  check(map.tempo.length === 1 && near(map.tempo[0].bpm, 120) && map.tempo[0].time === 0, 'one steady tempo')
  check(map.sigs.length === 1 && map.sigs[0].num === 4, 'one time signature')

  // five slower beats tapped where seven were found: the sure bars after it stay where they are
  const taps = [7, 8.02, 9, 10.01, 11, 12, 13.01]
  const tapped = tapPlace(EVEN, 0, taps, [])!
  check(tapped.beats.filter(t => t > 6.9 && t < 13.1).length === 7, 'the taps are the beats there')
  check(rising(tapped.beats) && tapped.beats.includes(6.5) && tapped.beats.includes(13.5), 'the beats on both sides stay')
  check(tapped.ones.map(i => tapped.beats[i]).filter(t => t < 7 || t > 13.1).join() === EVEN.ones.map(i => EVEN.beats[i]).filter(t => t < 7 || t > 13.1).join(), 'the bar lines on both sides stay')
  check(tapped.places.length === 1 && tapped.places[0].done === true, 'the place is checked')
  const half = tapPlace(EVEN, 0, [7, 7.5, 8, 8.5, 9], [])!
  check(half.places.length === 2 && half.places[0].done === true && !half.places[1].done && near(half.places[1].from, 9), 'what the taps did not reach stays to check')
  check(tapPlace(EVEN, 0, [7, 8, 8.05], []) === null, 'too few taps (a double tap counts once)')
  check(tapPlace(EVEN, 0, [7.03, 7.52, 8.04, 8.5, 9], [{ t: 7, w: 1 }, { t: 8, w: 1 }])!.beats.includes(8), 'taps go to the notes they mean')
  const onOnes = tapPlace(EVEN, 0, [7, 10, 13], [], true)!
  check(onOnes.beats.includes(7.75) && onOnes.ones.map(i => onOnes.beats[i]).includes(10), 'tapping only the 1 fills in the beats')
  const intro = tapPlace({ ...EVEN, places: [{ from: 1, to: 5 }] }, 0, [1, 1.9, 3, 4, 5], [])!
  check(intro.ones.map(i => intro.beats[i]).includes(5) && intro.ones.includes(0), 'a tapped opening counts back from the first sure bar')

  // one place over the whole song, tapped for a while from a beat Orfeo didn't take for a 1
  const free: FoundBars = { ...EVEN, places: [{ from: 1, to: 21 }] }
  const partly = tapPlace(free, 0, [1.5, 2, 2.5, 3, 3.5, 4], [])!
  check(partly.ones.map(i => partly.beats[i]).slice(0, 4).join() === '1.5,3.5,5.5,7.5', `the first tap is a 1, and the bars go on from it, got ${partly.ones.map(i => partly.beats[i]).slice(0, 4)}`)
  const more = tapPlace(partly, partly.places.findIndex(p => !p.done && p.from > 2), [4.5, 5, 5.5, 6], [])!
  check(more.ones.map(i => more.beats[i]).slice(0, 4).join() === '1.5,3.5,5.5,7.5', 'tapping on goes on from the bars already tapped')

  // ── Kept, stored, opened again ─────────────────────────────────────────────
  const seg = segmentOf(tapped, 25), stored = sanitizeCorrections(JSON.parse(JSON.stringify({ k: { segments: [seg] } }))).k
  check(JSON.stringify(stored.segments[0]) === JSON.stringify(seg), 'kept bars come back as they were')
  check(segmentOf(EVEN, 25).check?.[0].join() === '7,13', 'the places still to check are remembered')
  const lead = 3, file = correctionToFile({ segments: [seg] }, lead, null), song2 = correctionToSong(file, lead).segments[0]
  check(seg.map!.beats.every((b, i) => near(b, song2.map!.beats[i], 1e-6)), 'the same with empty bars skipped')
  const again = segmentOf(moveOne(tapped, 1), 25)
  check(near(correctionToFile({ segments: [again] }, lead, file).segments[0].map!.bars[0], again.map!.bars[0] + lead, 1e-6), 'a second fix replaces the first, empty bars skipped or not')

  // ── The panel's session (the background reader can't start here: kept bars stand in for found ones) ──
  const S = () => useStore.getState() as any
  S().setMidi(song()); S().setTempoCorrections({}); S().setTapTempoPadEnabled(false); S().setMetronomeEnabled(false)
  const plain = S().midi._beatTimes.join()
  openFixTiming()
  check(S().tapSession?.fix && S().tapTempoPadEnabled && !isTapCapturing(), 'opens with the button on, and Space still plays')
  cancelTap()
  check(!S().tapSession && S().midi._beatTimes.join() === plain && !S().metronomeEnabled, 'cancel changes nothing')

  S().setSongCorrection(S().songKey, { segments: [segmentOf(EVEN, 40)] })
  openFixTiming()
  const fix = () => S().tapSession.fix
  check(fix().kept && fix().choices.length === 1 && fix().choices[0].places.length === 1, 'kept bars come first, with their place to check')
  check(S().metronomeEnabled, 'clicks on while listening')
  const bar0 = S().midi._barTimes[0]
  moveTheOne(1)
  check(near(S().midi._barTimes[0], (bar0 + 0.5) % 2), `the bar lines move on screen, got ${S().midi._barTimes[0]} from ${bar0}`)
  moveTheOne(-1)
  hearAnother(1)
  check(fix().cur === 0, 'no other choice, nothing happens')
  const patch = (p: any) => useStore.setState({ tapSession: { ...S().tapSession, ...p } } as any)
  // going through the unsure parts, and playing into one
  const one = fix().choices[0], part = (from: number, done = false) => ({ from, to: from + 3, done })
  patch({ fix: { ...fix(), choices: [{ ...one, places: [part(4), part(12), part(20, true), part(28)] }] } })
  useStore.setState({ currentTime: 0 } as any)
  const go = (d: 1 | -1) => { stepPlace(d); return fix().spot }
  check([go(1), go(1), go(1), go(1)].join() === '0,1,3,0', 'forward: part by part, checked ones left out, round to the first')
  check([go(-1), go(-1)].join() === '3,1', 'and back')
  followPlace(11); check(fix().spot === 1, 'the bar before a part is no other part')
  followPlace(13); check(fix().spot === 1, 'still the same part')
  followPlace(21); check(fix().spot === 1, 'a checked part asks nothing')
  followPlace(29); check(fix().spot === 3, 'playing into an unsure part asks about it')
  followPlace(5); check(fix().spot === 0, 'also after going back in the song')
  patch({ fix: { ...fix(), choices: [one], spot: null } })
  // tapping the place, as Tap it with Space does once the song has jumped there
  patch({ fix: { ...fix(), spot: 0 }, phase: 'armed', taps: [] })
  for (const x of taps) { useStore.setState({ currentTime: x } as any); registerTap() }
  check(isTapCapturing(), 'Space taps')
  watchPlace({ currentTime: 14.2, playbackState: 'playing' }, { currentTime: 14.1, playbackState: 'playing' })
  check(S().tapSession.phase === 'preview' && fix().note === 'tapped' && fix().choices[0].places[0].done, 'past the end of the place the tapping ends by itself')
  check(S().midi._beatTimes.includes(12) && !S().midi._beatTimes.includes(12.5), 'the tapped beats are on the song')
  patch({ fix: { ...fix(), spot: 0 }, phase: 'armed', taps: [7] }); finishPlace()
  check(fix().note === 'few' && fix().spot === 0, 'too few taps: try again, same place')
  placeIsRight()
  check(fix().spot === null, "it's right: on to the next")
  const before = S().midi._beatTimes.join()
  keepTap()
  check(!S().tapSession && S().midi._beatTimes.join() === before && S().tempoCorrections[S().songKey].segments[0].found === true, 'kept')
  S().setMidi(song())
  check(S().midi._beatTimes.join() === before, 'and there when the song is opened again')

  // an older kept tempo is only shown: opening the panel, listening around and Keep leave it as it was
  const mine = S().tempoCorrections
  for (const old of [{ start: 0, anchor: 0, period: 2, beatsPerBar: 4, den: 4, snap: { ratio: 2, barShift: 0 } }, { start: 0, anchor: 0.2, period: 0.25, beatsPerBar: 6, den: 8 }]) {
    S().setSongCorrection(S().songKey, { segments: [old] })
    const was = JSON.stringify(S().tempoCorrections), shown = JSON.stringify([S().midi._beatTimes, S().midi._tempoMap, S().midi._timeSigMap])
    const same = () => JSON.stringify([S().midi._beatTimes, S().midi._tempoMap, S().midi._timeSigMap]) === shown
    openFixTiming()
    check(same() && S().metronomeEnabled, 'an older kept tempo shows as it is')
    patch({ fix: { ...fix(), stage: 'all', choices: [...fix().choices, EVEN] } })
    hearAnother(1); check(!same(), 'another beat shows'); hearAnother(-1); check(same(), 'and back')
    keepFix()
    check(!S().tapSession && JSON.stringify(S().tempoCorrections) === was, 'Keep leaves it as it was')
  }
  openFixTiming(); moveTheOne(1); keepFix()
  check(S().midi._timeSigMap.every((x: any) => x.den === 8) && S().midi._timeSigMap[0].num === 6, '6/8 stays 6/8 when its 1 moves')
  S().setTempoCorrections(mine)

  // new bars from here on follow the found beats instead of one even tempo
  useStore.setState({ currentTime: 9 } as any)
  changeBarsFromHere()
  check(setBarPattern('3') && S().midi._beatTimes.join() === before, 'other bars, the same beats')
  const from9 = S().midi._barTimes.filter((x: number) => x >= 8.9), bt = S().midi._beatTimes as number[]
  check(bt.indexOf(from9[1]) - bt.indexOf(from9[0]) === 3, 'three beats a bar from here')
  cancelTap()
  check(applyTempoCorrection(song(), S().tempoCorrections[S().songKey]) !== null, 'still applies')
  S().setMidi(null)

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
