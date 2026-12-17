import { fileFaults, tracksFaults, handsPlayable, findCopies, findTunes, checkSong, sharedShare, type CheckNote, type CheckTrack } from './songCheck'
import { songPracticeState } from '../utils/practiceReadiness'
import type { ParsedNote } from '../types'

export function runSongCheckTest(): number {
  console.group('[songCheck] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // a left hand on C3 chords, a right hand tune, one bar a second
  const lh = (): CheckNote[] => Array.from({ length: 32 }, (_, i) => [48, 52, 55].map(m => ({ midi: m, time: i * 0.5, duration: 0.45, hand: 'L' as const }))).flat()
  const rh = (): CheckNote[] => Array.from({ length: 32 }, (_, i) => ({ midi: 72 + (i % 5), time: i * 0.5, duration: 0.45, hand: 'R' as const }))
  const tr = (index: number, notes: CheckNote[], group = 'piano', name = `T${index}`): CheckTrack => ({ index, name, group, isDrum: false, notes })
  const read = (ns: CheckNote[]) => ns.map(n => ({ ...n, hand: (n.midi < 60 ? 'L' : 'R') as 'L' | 'R' }))

  // ── The notes themselves ──
  {
    const f = fileFaults([...rh(), ...rh()])
    check(f.stacked === 32 && f.tooFast === 0, `every note struck twice at once ${f.stacked}`)
    const fast = Array.from({ length: 20 }, (_, i) => ({ midi: 60, time: i * 0.04, duration: 0.03 }))
    check(fileFaults(fast).tooFast === 19, 'a key re-struck every 40 ms is too fast for a hand')
    check(fileFaults([{ midi: 110, time: 0, duration: 1 }, { midi: 20, time: 1, duration: 1 }]).outOfRange === 2, 'keys outside the 88')
    check(tracksFaults([{ notes: rh() }, { notes: rh() }]).stacked === 0, 'the same key on two tracks is a copy or a unison, not a doubled note')
  }

  // ── Hands that can play it ──
  {
    check(handsPlayable([...lh(), ...rh()]).bad === 0, 'ordinary hands play everything')
    const six = [60, 62, 64, 65, 67, 69].map(m => ({ midi: m, time: 0, duration: 1, hand: 'R' as const }))
    check(handsPlayable(six).tooMany === 1, 'six keys at once in one hand')
    check(handsPlayable([{ midi: 48, time: 0, duration: 1, hand: 'L' }, { midi: 67, time: 0, duration: 1, hand: 'L' }]).tooWide === 1, 'a twelfth in one hand')
    check(handsPlayable([{ midi: 48, time: 0, duration: 1, hand: 'L' }, { midi: 64, time: 0, duration: 1, hand: 'L' }]).tooWide === 0, 'a tenth is fine')
    check(handsPlayable([{ midi: 40, time: 0, duration: 0.05, hand: 'L' }, { midi: 64, time: 0.05, duration: 0.2, hand: 'L' }]).tooFar === 1, 'two octaves in 50 ms')
    check(handsPlayable([{ midi: 40, time: 0, duration: 0.2, hand: 'L' }, { midi: 64, time: 0.25, duration: 0.2, hand: 'L' }]).tooFar === 0, 'two octaves in a quarter of a second: a stride leap')
  }

  // ── Copies and tunes ──
  {
    check(sharedShare(rh(), rh()) === 1 && sharedShare(lh(), rh()) === 0, 'shared notes')
    const s = findCopies([tr(0, [...lh(), ...rh()]), tr(1, rh())])
    check(s.length === 1 && s[0].kind === 'leave-out' && s[0].track === 1 && (s[0] as any).of === 0, 'a piano copying the other piano is left out')
    check(findCopies([tr(0, rh()), tr(1, rh(), 'strings')]).length === 0, 'the only piano doubling the strings stays')
    check(findCopies([tr(0, rh(), 'piano'), tr(1, rh(), 'piano')]).length === 1, 'of two identical pianos one goes')
    const tune = rh().map(n => ({ ...n, midi: n.midi - 12 }))
    const t = findTunes([tr(0, [...lh(), ...rh()]), tr(1, tune), tr(2, rh(), 'voice')], new Set())
    check(t.length === 1 && t[0].kind === 'leave-out' && t[0].track === 1, 'a piano doubling the voice an octave down is left out')
    check(findTunes([tr(1, tune), tr(2, rh(), 'voice')], new Set()).length === 0, 'unless it is the only piano')
  }

  // ── The whole check ──
  {
    const c = checkSong([tr(0, lh()), tr(1, rh()), tr(2, rh()), tr(3, [{ midi: 60, time: 0, duration: 16 }, ...Array.from({ length: 10 }, (_, i) => ({ midi: 84, time: i, duration: 0.5 }))])], { read })
    check(c.suggestions.some(s => s.kind === 'leave-out' && s.track === 2 && s.why === 'copy'), 'the copy is suggested out')
    check(c.suggestions.some(s => s.kind === 'merge' && s.tracks.join() === '0,1,3'), `three parts of one piano merged ${JSON.stringify(c.suggestions)}`)
    // more than two hands can play: the smallest part goes
    const cluster = (t0: number) => [60, 62, 64, 65, 67, 69, 71].map(m => ({ midi: m, time: t0, duration: 0.4 }))
    const extra = Array.from({ length: 32 }, (_, i) => cluster(i * 0.5)).flat().map(n => ({ ...n, midi: n.midi + 12 }))
    const c2 = checkSong([tr(0, lh()), tr(1, rh()), tr(2, extra.slice(0, 70))], { read })
    check(c2.suggestions.some(s => s.kind === 'leave-out' && s.why === 'too-much' && s.track === 2), `too much for two hands: the smallest part out ${JSON.stringify(c2.suggestions)}`)
    // two parts too much together, either one alone playable: the part that
    // plays most is kept, the sparse one goes (17. 12.: a piano playing all
    // through was suggested out to keep one that comes in now and then)
    const full = Array.from({ length: 64 }, (_, i) => [48, 52, 55, 72, 76, 79].map(m => ({ midi: m, time: i * 0.5, duration: 0.45 }))).flat()
    full.push(...[72, 74, 76, 77, 79, 81, 83].map(m => ({ midi: m, time: 40, duration: 0.4 })))   // one hard moment of its own
    const sparse = Array.from({ length: 10 }, (_, i) => [74, 77, 81, 84].map(m => ({ midi: m, time: i * 3, duration: 0.45 }))).flat()
    const keepFull = checkSong([tr(0, full), tr(1, sparse)], { read })
    check(keepFull.suggestions.some(s => s.kind === 'leave-out' && s.why === 'too-much' && s.track === 1) && keepFull.pianos.join() === '0', `the part playing all through is kept ${JSON.stringify(keepFull.suggestions)}`)
    // the file's own hands that no hand could play
    const badR = Array.from({ length: 32 }, (_, i) => [72, 91].map(m => ({ midi: m, time: i * 0.5, duration: 0.4 }))).flat()
    const c3 = checkSong([tr(0, lh()), tr(1, badR)], { read, hands: new Map([[0, 'L'], [1, 'R']]) })
    check(c3.problems.some(p => p.kind === 'unplayable'), 'right hand stretching more than an octave and a half all through')
    const c4 = checkSong([tr(0, [...rh(), ...rh()])], { read })
    check(c4.problems.some(p => p.kind === 'stacked'), 'doubled notes reported')
    // a song made from a Guitar Pro file: a warning, nothing else changes
    const own = { left: 0, right: 1 }
    const gp = checkSong([tr(0, lh()), tr(1, rh())], { read, own, source: 'guitarpro' })
    const plain = checkSong([tr(0, lh()), tr(1, rh())], { read, own })
    check(gp.problems.some(p => p.kind === 'guitar-pro') && !plain.problems.some(p => p.kind === 'guitar-pro'), 'Guitar Pro files get the warning, others don\'t')
    check(gp.pianos.join() === plain.pianos.join() && gp.suggestions.length === plain.suggestions.length, 'the warning changes nothing else')
    check(!checkSong([tr(0, lh()), tr(1, rh())], { read, own, source: 'musicxml' }).problems.length, 'a MusicXML score gets no warning')
  }

  // ── Names that say another instrument; the file's own hands ──
  {
    const bassLine = Array.from({ length: 60 }, (_, i) => ({ midi: 36 + (i % 5), time: i * 0.5, duration: 0.4 }))
    const c = checkSong([tr(0, [...lh(), ...rh()]), tr(1, bassLine, 'piano', 'Bass')], { read })
    check(c.suggestions.some(s => s.kind === 'instrument' && s.track === 1 && s.program === 33), 'a single line named "Bass" on a piano sound gets a bass')
    const fluteChords = Array.from({ length: 30 }, (_, i) => [72, 76, 79].map(m => ({ midi: m, time: i * 0.5, duration: 0.4 }))).flat()
    const fluteLine = Array.from({ length: 30 }, (_, i) => ({ midi: 72 + (i % 5), time: i * 0.5, duration: 0.4 }))
    check(!checkSong([tr(0, [...lh(), ...rh()]), tr(1, fluteChords, 'piano', 'Flute')], { read }).suggestions.some(s => s.kind === 'instrument' && s.track === 1), 'a "Flute" playing chords keeps its piano sound')
    check(checkSong([tr(0, [...lh(), ...rh()]), tr(1, fluteLine, 'piano', 'Flute')], { read }).suggestions.some(s => s.kind === 'instrument' && s.track === 1 && s.program === 73), 'a "Flute" playing one line gets a flute')
    const c2 = checkSong([tr(0, rh(), 'piano', 'Treble'), tr(1, lh(), 'piano', 'Bass')], { read })
    check(!c2.suggestions.some(s => s.kind === 'instrument'), 'a staff of chords named "Bass" stays the piano')
    check(!checkSong([tr(0, rh(), 'piano', 'Piano RH'), tr(1, lh(), 'piano', 'Piano LH')], { read }).suggestions.length, 'hand tracks keep their piano')
    const c3 = checkSong([tr(0, lh(), 'piano', 'Piano LH'), tr(1, rh(), 'piano', 'Piano RH'), tr(2, rh(), 'piano', 'E.Piano')], { read, own: { left: 0, right: 1 } })
    // a lesson is exactly the two hands (24. 11.): another piano part beside them is suggested to leave out
    check(c3.suggestions.length === 1 && c3.suggestions[0].kind === 'leave-out' && (c3.suggestions[0] as any).track === 2 && c3.pianos.join() === '0,1',
      'the file\'s own two hands are the lesson; another piano part beside them: leave it out')
    // harpsichord and clavinet aren't piano lessons
    const hs = checkSong([{ ...tr(0, lh(), 'piano', 'Harpsichord'), program: 6 }, { ...tr(1, [...rh(), ...rh().map(n => ({ ...n, time: n.time + 16 }))], 'piano', 'Harpsichord'), program: 6 }, tr(2, rh(), 'strings', 'Violin')], { read })
    check(hs.pianos.length === 0, 'a harpsichord continuo is no piano part')
    check(hs.suggestions.filter(x => x.kind === 'instrument' && (x as any).keys === 'harpsichord' && x.program === 0).length === 2, 'a harpsichord part of its own: give it a piano sound (both staves)')
    const dbl = checkSong([tr(0, lh(), 'piano', 'Piano LH'), tr(1, rh(), 'piano', 'Piano RH'), { ...tr(2, rh().map(n => ({ ...n, midi: n.midi + 12 })), 'piano', 'Harpsichord'), program: 6 }], { read, own: { left: 0, right: 1 } })
    check(!dbl.suggestions.some(x => x.kind === 'instrument'), 'a harpsichord doubling the piano an octave up stays in the band')
  }

  // ── Readiness follows ──
  {
    const pn = (ns: CheckNote[], hand: 'L' | 'R') => ns.map(n => ({ ...n, velocity: 0.7, trackIndex: 0, hand, handConfidence: 1 } as unknown as ParsedNote))
    const badR = Array.from({ length: 32 }, (_, i) => [72, 91].map(m => ({ midi: m, time: i * 0.5, duration: 0.4 }))).flat()
    const two = (r: CheckNote[]) => [
      { index: 0, group: 'piano', isDrum: false, name: 'Piano LH', notes: pn(lh(), 'L') },
      { index: 1, group: 'piano', isDrum: false, name: 'Piano RH', notes: pn(r, 'R') },
    ]
    check(songPracticeState(two(rh()), { approved: true }).state === 'ready', 'two approved hand tracks that play like hands: ready')
    check(songPracticeState(two(badR)).state === 'prepare', 'two hand tracks no hand could play: prepare, not ready')
    // Orfeo's own split, not approved yet (3. 12.): to check, never ready
    const unchecked = songPracticeState(two(rh()), { unchecked: true })
    check(unchecked.state === 'check' && unchecked.left === 0 && unchecked.right === 1, "Orfeo's split, not approved: needs checking, not ready")
    check(unchecked.state === 'check' && unchecked.passages >= 0, 'needs checking: says how many places')
    check(songPracticeState(two(badR), { unchecked: true }).state === 'prepare', "Orfeo's split no hand could play: prepare again")
    const doubled = [{ index: 0, group: 'piano', isDrum: false, name: 'Piano', notes: pn([...lh(), ...lh(), ...rh(), ...rh()], 'R') }]
    const st = songPracticeState(doubled)
    check(st.state === 'cant' && st.reason === 'messy', 'every note doubled: no lesson')
  }

  // ── The hands carried on later on other tracks (Jingle Bells, 5. 12.) ──
  {
    const later = (ns: CheckNote[]) => ns.map(n => ({ ...n, time: n.time + 20 }))
    const own = { left: 0, right: 1 }
    const c = checkSong([tr(0, lh()), tr(1, rh()), tr(2, later(rh())), tr(3, later(lh()))], { read, hands: new Map([[0, 'L'], [1, 'R']]), own })
    const j = c.suggestions.find(s => s.kind === 'join')
    check(!!j && j.kind === 'join' && j.toRight.join() === '2' && j.toLeft.join() === '3', 'later sections on other tracks: joined to their hands, right to right, left to left')
    check(!c.suggestions.some(s => s.kind === 'leave-out') && c.pianos.length === 4, 'later sections: nothing left out, the lesson is the whole piano')
    check(!!j && j.kind === 'join' && !j.before && Math.abs(j.at - 20) < 0.01, 'later sections: they go on from where the hands stop')
    // a piano intro on its own tracks, before the hands come in
    const intro = checkSong([tr(0, later(lh())), tr(1, later(rh())), tr(2, rh()), tr(3, lh())], { read, hands: new Map([[0, 'L'], [1, 'R']]), own })
    const ji = intro.suggestions.find(s => s.kind === 'join')
    check(!!ji && ji.kind === 'join' && ji.before === true && Math.abs(ji.at - 20) < 0.01, 'an intro before the hands: joined, said as until the hands come in')
    // a part playing at the same time as the hands is another part: still left out
    const c2 = checkSong([tr(0, lh()), tr(1, rh()), tr(2, rh().map(n => ({ ...n, midi: n.midi + 7 })))], { read, hands: new Map([[0, 'L'], [1, 'R']]), own })
    check(!c2.suggestions.some(s => s.kind === 'join') && c2.suggestions.some(s => s.kind === 'leave-out'), 'a part beside the hands, at the same time: left out, not joined')
    // far above the hands' reach (a bell, a glockenspiel on a piano sound): not joined
    const c3 = checkSong([tr(0, lh()), tr(1, rh()), tr(2, later(rh()).map(n => ({ ...n, midi: n.midi + 24 })))], { read, hands: new Map([[0, 'L'], [1, 'R']]), own })
    check(!c3.suggestions.some(s => s.kind === 'join'), 'later, but two octaves over the right hand: not joined')
  }

  console.log(`  songCheck: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
