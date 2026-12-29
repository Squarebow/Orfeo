import {
  FIRST_CHOICES, LIMITS, ROUND, OneKey, addAnswer, answer, goOn, missedLately, nextNote, noteBar, noteId, notePool, readAnswers, readChoices,
  showMe, spellKey, startRound, stepRange, writtenName, type TutorChoices, type TutorNote,
} from './tutor'

export function runTutorTest(): number {
  console.group('[tutor] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const ids = (p: TutorNote[]) => p.map(noteId)
  const with_ = (c: Partial<TutorChoices>): TutorChoices => ({ ...FIRST_CHOICES, ...c })

  // ── which notes are asked
  const start = notePool(FIRST_CHOICES)
  check(start[0].midi === 60 && start[start.length - 1].midi === 79 && start.length === 12, 'treble, C4 to G5, white keys')
  check(start.every(n => n.clef === 'treble' && n.spelled.alter === 0), 'no sharps or flats unless asked for')
  const sharps = notePool(with_({ signs: 'sharps' })), flats = notePool(with_({ signs: 'flats' })), mixed = notePool(with_({ signs: 'both' }))
  check(ids(sharps).includes('treble:f#/4') && ids(sharps).includes('treble:a#/4') && !ids(sharps).some(i => /b\//.test(i.slice(8))), 'sharps, A sharp too, no flats')
  check(ids(flats).includes('treble:gb/4') && ids(flats).includes('treble:bb/4') && !ids(flats).some(i => i.includes('#')), 'flats, no sharps')
  check(ids(mixed).includes('treble:f#/4') && ids(mixed).includes('treble:gb/4'), 'both ways of writing one key')
  check(![...sharps, ...flats].some(n => ['e#', 'b#', 'cb', 'fb'].some(x => noteId(n).includes(`:${x}/`))), 'never E sharp, B sharp, C flat, F flat')
  const both = notePool(with_({ clef: 'both' }))
  check(both.filter(n => n.midi === 60).map(n => n.clef).join() === 'treble,bass', 'middle C on either staff')
  check(both.every(n => n.midi === 60 || n.clef === (n.midi > 60 ? 'treble' : 'bass')), 'the rest on its own staff')
  check(notePool(FIRST_CHOICES, { low: 65, high: 71 }).map(n => n.midi).join() === '65,67,69,71', 'only keys the keyboard has')
  check(notePool(FIRST_CHOICES, { low: 21, high: 40 }).length === 0, 'none within reach: nothing asked')
  check(new Set(ids(mixed)).size === mixed.length, 'every note is remembered on its own')

  // ── the range
  const r = FIRST_CHOICES.ranges.treble
  check(stepRange('treble', r, 'low', 1).low === 62 && stepRange('treble', r, 'high', -1).high === 77, 'a white key at a time')
  let narrow = r; for (let i = 0; i < 30; i++) narrow = stepRange('treble', narrow, 'high', -1)
  check(narrow.high === 67, 'never fewer than five white keys')
  let wide = r; for (let i = 0; i < 60; i++) { wide = stepRange('treble', wide, 'high', 1); wide = stepRange('treble', wide, 'low', -1) }
  check(wide.low === LIMITS.treble.low && wide.high === LIMITS.treble.high, 'up to three ledger lines')

  // ── names, as written
  const sa = { sa: 0, script: 'latin' as const }
  check(writtenName(spellKey(70, 'sharp'), 'english', sa) === 'A♯4', 'A sharp is A sharp, not B flat')
  check(writtenName(spellKey(71, 'flat'), 'central-european', sa) === 'H4' && writtenName(spellKey(70, 'flat'), 'central-european', sa) === 'B4', 'H and B')
  check(writtenName(spellKey(66, 'flat'), 'solfege', sa) === 'Sol♭4', 'Sol flat')
  check(writtenName(spellKey(60, 'sharp'), 'hidden', sa) === 'C4', 'names switched off elsewhere: letters here')
  check(writtenName(spellKey(66, 'sharp'), 'sargam', sa) === 'Ma′' && writtenName(spellKey(67, 'sharp'), 'sargam', { ...sa, sa: 7 }) === 'Sa', 'Sargam, counted from Sa')

  // ── the next note
  let seed = 7
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  let last: TutorNote | null = null, repeats = 0
  for (let i = 0; i < 2000; i++) { const n: TutorNote = nextNote(mixed, {}, last, random)!; if (n.midi === last?.midi) repeats++; last = n }
  check(repeats === 0, 'never the same key twice running')
  const missed = addAnswer(addAnswer({}, 'treble:e/4', false), 'treble:e/4', false)
  let e = 0, f = 0
  last = null
  for (let i = 0; i < 20000; i++) { const n: TutorNote = nextNote(start, missed, last, random)!; if (n.midi === 64) e++; if (n.midi === 65) f++; last = n }
  check(e / f > 2.2 && e / f < 3.3, `a missed note comes up about three times as often (${(e / f).toFixed(2)})`)
  check(nextNote([], {}, null) === null && nextNote([start[0]], {}, start[0]) === null, 'nothing left to ask: none')
  check(nextNote(start, {}, null, () => 1) !== null, 'the edge of the draw still gives a note')

  // ── what's remembered
  let log = {}
  for (let i = 0; i < 25; i++) log = addAnswer(log, 'bass:c/3', i !== 0)
  check((log as any)['bass:c/3'] === '1'.repeat(20), 'the last 20 answers')
  check(missedLately({ a: '1110' }, 'a') && !missedLately({ a: '0111' }, 'a') && !missedLately({}, 'a'), 'three right in a row: no longer missed')

  // ── a round
  const c4 = start[0], d4 = start[1]
  let q = answer(startRound(c4), 62)
  check(q.round.state === 'ask' && q.round.pressed === 62 && q.kept === false && q.round.missed.length === 1, 'a wrong key: the note stays')
  q = answer(q.round, 64)
  check(q.kept === null && q.round.missed.length === 1, 'wrong again: counted once')
  q = answer(q.round, 60)
  check(q.round.state === 'right' && q.round.right === 0 && q.kept === null, 'found at last: on, but not right at the first try')
  check(answer(q.round, 60).round === q.round, 'keys after the answer are no answer')
  let round = goOn(q.round, d4)
  check(round.n === 2 && round.state === 'ask' && round.pressed === null && !round.slipped && round.missed.length === 1, 'the next note starts afresh')
  const s = showMe(round)
  check(s.round.shown && s.kept === false && showMe(s.round).kept === null, 'Show me counts as missed, once')
  round = startRound(c4)
  for (let i = 0; i < ROUND; i++) { const a = answer(round, round.note!.midi); check(a.kept === true, 'right at once'); round = goOn(a.round, round.note === c4 ? d4 : c4) }
  check(round.state === 'done' && round.right === 20 && round.n === 20, '20 of 20')

  // ── one key or a chord
  const k = new OneKey()
  check(k.press(1000) === 'wait' && k.alone(), 'one key')
  check(k.press(2000) === 'wait' && k.press(2020) === 'chord' && !k.alone() && k.press(2050) === 'chord', 'three keys at once are no answer')
  check(k.press(2300) === 'wait' && k.alone(), 'a key a moment later is')

  // ── on the staff
  const bar = noteBar({ midi: 66, clef: 'bass', spelled: spellKey(66, 'flat') })
  check(bar.L[0].names![0] === 'gb/4' && !!bar.R[0].ghost && bar.clef!.L === 'bass', 'written as asked, on its staff, the other empty')

  // ── read back
  check(JSON.stringify(readChoices(null)) === JSON.stringify(FIRST_CHOICES), 'nothing saved: how it starts')
  const back = readChoices({ clef: 'bass', signs: 'flats', showName: true, ranges: { bass: { low: 36, high: 60 }, treble: { low: 61, high: 79 }, both: { low: 60, high: 41 } } })
  check(back.clef === 'bass' && back.signs === 'flats' && back.showName && back.ranges.bass.low === 36, 'choices kept')
  check(back.ranges.treble.low === 60 && back.ranges.both.low === 41, 'a range that makes no sense is dropped')
  check(FIRST_CHOICES.ranges.bass.low === 41, 'how it starts is left alone')
  check(JSON.stringify(readAnswers({ 'treble:f#/4': '101', 'x': '1', 'bass:c/3': 'no', 'bass:d/3': 4 })) === '{"treble:f#/4":"101"}', 'only answers read back')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
