import { arrangerStep, arrangerFlow, stepNumber, stagedTracks, wrongSounds, channelSound, NOTHING_STAGED, oneHandOnly } from './lessonArranger'
import { checkSong, type CheckNote, type CheckTrack, type SongCheck } from './songCheck'
import { songCheckOf } from './songCheckOf'
import { songPracticeState, type SongPractice } from '../utils/practiceReadiness'

export function runLessonArrangerTest(): number {
  console.group('[lessonArranger] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const none: SongCheck = { suggestions: [], problems: [], pianos: [0] }
  const read = (ns: CheckNote[]) => ns.map(n => ({ ...n, hand: (n.midi < 60 ? 'L' : 'R') as 'L' | 'R' }))
  function tr(index: number, notes: CheckNote[], group = 'piano', name = `T${index}`, program = 0): CheckTrack {
    return { index, name, group, isDrum: false, notes, program }
  }

  // ── Which step a song opens on ──
  {
    const st = (s: SongPractice) => arrangerStep(s, none)
    check(st({ state: 'ready', left: 0, right: 1 }).step === 4, 'a lesson opens on Ready (step 4)')
    check(st({ state: 'one-hand', track: 0, hand: 'R' }).step === 4, 'a one-hand lesson opens on Ready')
    const c = st({ state: 'check', left: 0, right: 1, passages: 3, split: true })
    check(c.step === 2 && !(c as any).split, 'split, not checked: the hands, nothing to split')
    const p = st({ state: 'prepare', tracks: [0], passages: 3 })
    check(p.step === 2 && (p as any).split === true, 'one piano track: the hands, split first')
    const out: SongCheck = { suggestions: [{ kind: 'leave-out', track: 1, why: 'copy', of: 0 }], problems: [], pianos: [0] }
    const p1 = arrangerStep({ state: 'prepare', tracks: [0, 1], passages: 0 }, out)
    check(p1.step === 1 && (p1 as any).why === 'pianos', 'a copy to leave out: the piano part first')
    // only the steps this song goes through, numbered from 1 (17. 12.)
    const f = (w: Parameters<typeof arrangerFlow>[0], a = false) => arrangerFlow(w, a).join(',')
    check(f({ step: 1, why: 'no-piano' }) === '1,3,4', 'no piano: the piano part, listen, ready (an arrangement needs no hands step)')
    check(f({ step: 1, why: 'pianos' }) === '1,2,3,4', 'pianos to choose: all four steps')
    check(f({ step: 2, split: true }) === '2,3,4', 'one piano track: the hands, listen, ready')
    check(f({ step: 4 }, true) === '1,3,4' && f({ step: 4 }) === '2,3,4', 'a lesson: the steps it came by')
    check(stepNumber([2, 3, 4], 2) === 1 && stepNumber([2, 3, 4], 3) === 2 && stepNumber([1, 3, 4], 4) === 3, 'steps numbered from 1 in the flow')
    for (const reason of ['too-many', 'no-piano', 'messy'] as const) {
      const s = st({ state: 'cant', reason, pianos: 3 })
      check(s.step === 1 && (s as any).why === (reason === 'too-many' ? 'pianos' : reason), `can't (${reason}): step 1`)
    }
  }

  // ── The Everywhere case: leftover flute and choir bars with no instrument set ──
  {
    const line = (n: number, base: number) => Array.from({ length: n }, (_, i) => ({ midi: base + (i % 5), time: i * 0.5, duration: 0.4 }))
    const chords = (n: number, base: number) => Array.from({ length: n }, (_, i) => [base, base + 4, base + 7].map(m => ({ midi: m, time: i, duration: 0.9 }))).flat()
    const band = [tr(0, line(300, 36), 'bass', 'Bass guitar', 33), tr(1, chords(130, 60), 'ensemble', 'Chorale (1)', 52)]
    const flute2 = tr(2, line(26, 72), 'piano', 'Flute (2)'), chorale3 = tr(3, chords(20, 64), 'piano', 'Chorale (3)')
    const all = [...band, flute2, chorale3]
    const c = checkSong(all, { read })
    const ws = wrongSounds(c)
    check(ws.length === 2 && ws.some(s => s.track === 2 && s.program === 73) && ws.some(s => s.track === 3 && s.program === 52), `both get their own sound ${JSON.stringify(ws)}`)
    const fixed = stagedTracks(all, { program: Object.fromEntries(ws.map(s => [s.track, s.program])), role: {} })
    const again = checkSong(fixed, { read })
    check(again.pianos.length === 0, 'with the sounds fixed, no piano is left')
    const step = arrangerStep({ state: 'cant', reason: 'no-piano', pianos: 0 }, again)
    check(step.step === 1 && (step as any).why === 'no-piano', 'so step 1 offers Arrange for piano')
    check(fixed.find(t => t.index === 2)!.group === 'pipe', 'a flute sound is in the pipe group')
  }

  // ── Staged roles ──
  {
    const ts = [tr(0, []), tr(1, []), tr(2, [])]
    check(stagedTracks(ts, { program: {}, role: { 2: 'out' } }).map(t => t.index).join() === '0,1', 'left out: gone')
    check(stagedTracks(ts, { program: {}, role: { 1: 'band' } })[1].group === 'band', 'kept in the band: not a piano part')
    check(stagedTracks(ts, NOTHING_STAGED).length === 3, 'nothing staged: unchanged')
  }

  // ── A left hand that plays little is still a hand (Why: 17 left-hand notes after the split) ──
  {
    const pn = (midi: number, time: number, hand?: 'L' | 'R') => ({ midi, time, duration: 0.4, velocity: 0.8, trackIndex: 0, hand }) as any
    const band = { index: 0, name: 'Strings', group: 'ensemble', isDrum: false, program: 48, notes: Array.from({ length: 200 }, (_, i) => pn(60, i * 0.5)) }
    const right = { index: 1, name: 'Piano Right Hand', group: 'piano', isDrum: false, program: 0, notes: Array.from({ length: 176 }, (_, i) => pn(72 + (i % 5), i * 0.5, 'R')) }
    const left = { index: 2, name: 'Piano Left Hand', group: 'piano', isDrum: false, program: 0, notes: Array.from({ length: 17 }, (_, i) => pn(40, i * 4, 'L')) }
    const st = songPracticeState([band, right, left], { unchecked: true })
    check(st.state === 'check' && st.left === 2 && st.right === 1, `split hands with a quiet left hand are the hands: ${JSON.stringify(st)}`)
    const solo = songPracticeState([band, { ...left, name: 'Organ fill', notes: left.notes.map((n: any) => ({ ...n, hand: undefined })) }, right])
    check(solo.state !== 'check', 'a short piano part with no hand of its own is still colour in the band')
    const named = songPracticeState([band, { ...left, notes: left.notes.map((n: any) => ({ ...n, hand: undefined })) }, { ...right, notes: right.notes.map((n: any) => ({ ...n, hand: undefined })) }])
    check(named.state !== 'check', 'track names alone never make a quiet part a hand')
  }

  // ── One channel, one sound ──
  {
    const ts = [{ index: 0, channel: 3, program: 72, group: 'pipe' }, { index: 1, channel: 3, program: 0, group: 'piano' }, { index: 2, channel: 5, program: 0, group: 'piano' }]
    check(channelSound(ts, 1, 73, new Set([1, 2])) === 72, 'the second flute takes the sound of the first flute on their channel')
    check(channelSound(ts, 2, 52, new Set([1, 2])) === 52, 'alone on its channel: the sound its name says')
  }

  // ── Fast enough to read again on every tick ──
  {
    const big = Array.from({ length: 16 }, (_, k) => tr(k, Array.from({ length: 500 }, (_, i) => ({ midi: 40 + ((i * 7 + k) % 40), time: i * 0.25, duration: 0.2 }))))
    const t0 = performance.now()
    checkSong(stagedTracks(big, { program: { 3: 52 }, role: { 5: 'out' } }), { read })
    const ms = performance.now() - t0
    check(ms < 200, `16 tracks of 500 notes read again in ${Math.round(ms)} ms`)
  }

  // ── Long notes chopped into rows of short ones (#65): read as held notes ──
  {
    const chop = (midi: number, from: number, len: number, step = 0.08) => Array.from({ length: Math.round(len / step) }, (_, i) => ({ midi, time: from + i * step, duration: step, velocity: 0.5 }))
    const CH = [[40, 52, 64, 67], [45, 52, 61, 69], [43, 50, 62, 71], [47, 54, 63, 66]]
    const song = Array.from({ length: 16 }, (_, b) => CH[b % 4].flatMap(m => chop(m, b * 2, 2, 0.04))).flat().sort((a, b) => a.time - b.time)
    const tracks = [{ ...tr(0, song), notes: song as any }]
    const c = songCheckOf(tracks, [], {})
    check(c.chopped?.join() === '0' && c.problems.length === 0, `a chopped piano part is named, and reads clean ${JSON.stringify(c)}`)
    check(songCheckOf(tracks, [], {}, undefined, null, true).problems.some(p => p.kind === 'too-fast'), 'as written it is still faster than a hand can play')
    check(songPracticeState(tracks).state === 'prepare', 'the song can become a lesson')
    check(songPracticeState(tracks, { asWritten: true }).state === 'cant', 'kept as written it cannot')
    check(songPracticeState(tracks, { approved: true }).state !== 'ready', 'never a ready lesson while the file still has them chopped')
    const at = arrangerStep({ state: 'check', left: 0, right: 1, passages: 0, split: true }, { ...none, chopped: [0] })
    check(at.step === 1 && (at as any).why === 'chopped', 'two chopped hands: joined in the piano part first, no step of its own')
    check(arrangerFlow(at, false).join() === '1,2,3,4', 'the same four steps')
    const band = songCheckOf([...tracks, { ...tr(1, song, 'strings', 'Strings', 48), notes: song as any }], [], {})
    check(band.chopped?.join() === '0', 'the band is never joined: a tremolo is written the same way')
  }

  // one hand's part alone: no two-hand lesson in it
  const high = Array.from({ length: 40 }, (_, i) => ({ midi: 66 + (i % 15), time: i * 0.25, duration: 0.2 }))
  check(oneHandOnly(high) === 'R', 'a part high up only: the right hand alone')
  const wide = Array.from({ length: 40 }, (_, i) => ({ midi: i % 2 ? 76 + (i % 7) : 40 + (i % 7), time: Math.floor(i / 2) * 0.5, duration: 0.4 }))
  check(oneHandOnly(wide) === null, 'low and high notes together: both hands')

  console.log(`  lessonArranger: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}

