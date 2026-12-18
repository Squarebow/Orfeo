import { Midi } from '@tonejs/midi'
import type { Track } from '@tonejs/midi'
import { joinGapTicks, joinRuns, cmdJoinNotes, cmdChopNotes } from './joinNotes'
import { editableCopyToBuffer, type ToneNote } from './noteEditorCommands'
import { buildNoteEditSummary, noteEditsChangeMusic } from './noteEditorState'

export function runJoinNotesTest(): number {
  console.group('[joinNotes] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const ppq = 480
  const sixteenth = ppq / 4
  const addNote = (track: Track, midi: number, ticks: number, durationTicks: number, velocity = 0.5): ToneNote => {
    const before = new Set(track.notes)
    track.addNote({ midi, ticks, durationTicks, velocity })
    return track.notes.find(n => !before.has(n))!
  }
  function plain(midi: number, ticks: number, durationTicks = sixteenth) {
    return { midi, ticks, durationTicks }
  }

  // 12 touching sixteenths become one held note, keeping the first note's touch and hand
  {
    const m = new Midi()
    const track = m.addTrack()
    const notes: ToneNote[] = []
    for (let i = 0; i < 12; i++) {
      const n = addNote(track, 60, i * sixteenth, sixteenth, i === 0 ? 0.42 : 0.7)
      if (i === 0) { (n as any).hand = 'R'; (n as any).finger = 2 }
      else (n as any).hand = 'L'
      notes.push(n)
    }
    const cmd = cmdJoinNotes(new Map([[track, notes]]), ppq)
    check(!!cmd, '12 touching sixteenths can join')
    check(cmd?.description === 'Join 12 notes into 1', `join description is ${cmd?.description}`)
    cmd!.apply()
    check(track.notes.length === 1 && track.notes[0] === notes[0], 'joined note is the same first object')
    check(track.notes[0].durationTicks === 12 * sixteenth, 'joined note lasts all 12 sixteenths')
    check(track.notes[0].velocity === 0.42 && (track.notes[0] as any).hand === 'R' && (track.notes[0] as any).finger === 2,
      'joined note keeps the first touch, hand and finger')
    check(buildNoteEditSummary([cmd!.description]) === 'joined 12 notes into 1', 'summary reports joined 12 notes into 1')
    check(noteEditsChangeMusic([cmd!.description]), 'joining notes counts as a music change')
    check(buildNoteEditSummary([cmd!.description, 'Join 3 notes into 1']) === 'joined 15 notes into 2', 'summary sums join commands')

    const back = new Midi(editableCopyToBuffer(m))
    const backNotes = back.tracks.flatMap(t => t.notes)
    check(backNotes.length === 1 && backNotes[0].ticks === 0 && backNotes[0].durationTicks === 12 * sixteenth,
      'joined length survives save and re-read')
  }

  // Gap of exactly a 32nd joins; one tick more does not; joinRuns sorts a copy
  {
    const gap = joinGapTicks(ppq)
    check(gap === sixteenth / 2, 'join gap is a 32nd')
    const input = [plain(60, 180, sixteenth), plain(60, 0, sixteenth)]
    const runs = joinRuns(input, gap)
    check(runs.length === 1 && runs[0].length === 2, 'a gap of exactly a 32nd joins')
    check(runs[0][0].ticks === 0 && runs[0][1].ticks === 180, 'joinRuns works in sorted copy order')
    check(input[0].ticks === 180 && input[1].ticks === 0, 'joinRuns does not mutate its input')
    check(joinRuns([plain(60, 0, sixteenth), plain(60, 181, sixteenth)], gap).length === 0,
      'a gap one tick over a 32nd does not join')
    // repeated eighths held 30 of 48 ticks at 96 a beat, as in a real bass line
    check(joinRuns([0, 48, 96, 144].map(t => plain(50, t, 30)), joinGapTicks(96)).length === 0,
      'real repeated eighth notes stay apart')
    check(joinRuns([plain(60, 0, sixteenth), plain(64, sixteenth, sixteenth)], gap).length === 0,
      'different keys never join')
  }

  // Two held blocks with a bar between them stay two notes
  {
    const m = new Midi()
    const track = m.addTrack()
    const notes: ToneNote[] = []
    for (let block = 0; block < 2; block++) {
      const start = block === 0 ? 0 : 4 * sixteenth + 4 * ppq
      for (let i = 0; i < 4; i++) notes.push(addNote(track, 62, start + i * sixteenth, sixteenth, 0.6))
    }
    const cmd = cmdJoinNotes(new Map([[track, notes]]), ppq)!
    check(cmd.description === 'Join 8 notes into 2', `two blocks description is ${cmd.description}`)
    cmd.apply()
    check(track.notes.length === 2 && track.notes[0].durationTicks === 4 * sixteenth && track.notes[1].durationTicks === 4 * sixteenth,
      'two held blocks with a bar between them become two notes')
  }

  // Tracks are never joined across each other
  {
    const m = new Midi()
    const t1 = m.addTrack()
    const t2 = m.addTrack()
    const a = addNote(t1, 60, 0, sixteenth)
    const b = addNote(t2, 60, sixteenth, sixteenth)
    check(cmdJoinNotes(new Map<Track, ToneNote[]>([[t1, [a]], [t2, [b]]]), ppq) === null,
      'notes on different tracks are not joined')
    const a2 = addNote(t1, 60, sixteenth, sixteenth)
    const b2 = addNote(t2, 60, 2 * sixteenth, sixteenth)
    const cmd = cmdJoinNotes(new Map<Track, ToneNote[]>([[t1, [a, a2]], [t2, [b, b2]]]), ppq)!
    cmd.apply()
    check(cmd.description === 'Join 4 notes into 2' && t1.notes.length === 1 && t2.notes.length === 1,
      'each track joins on its own')
  }

  // Unselected notes are untouched
  {
    const m = new Midi()
    const track = m.addTrack()
    const selected = [addNote(track, 60, 0, sixteenth, 0.5), addNote(track, 60, sixteenth, sixteenth, 0.5)]
    const untouched = addNote(track, 64, 0, 600, 0.9)
    const cmd = cmdJoinNotes(new Map([[track, selected]]), ppq)!
    cmd.apply()
    check(track.notes.includes(untouched) && untouched.durationTicks === 600, 'unselected note stays untouched')
    check(cmd.kept.length === 1 && cmd.removed.length === 1, 'kept and removed lists are reported')
  }

  // Overlapping notes end at the latest end
  {
    const m = new Midi()
    const track = m.addTrack()
    const first = addNote(track, 60, 0, 240)
    const second = addNote(track, 60, 120, 480)
    const third = addNote(track, 60, 240, 120)
    const cmd = cmdJoinNotes(new Map([[track, [third, second, first]]]), ppq)!
    cmd.apply()
    check(track.notes.length === 1 && track.notes[0] === first && first.durationTicks === 600,
      'overlapping notes end at the latest end')
  }

  // Nothing joinable returns null
  {
    const m = new Midi()
    const track = m.addTrack()
    const one = addNote(track, 60, 0, sixteenth)
    check(cmdJoinNotes(new Map([[track, [one]]]), ppq) === null, 'a single note is not joinable')
    check(cmdJoinNotes(new Map(), ppq) === null, 'an empty map is not joinable')
    const far1 = addNote(track, 60, 1000, sixteenth)
    const far2 = addNote(track, 60, 2000, sixteenth)
    check(cmdJoinNotes(new Map([[track, [far1, far2]]]), ppq) === null, 'far apart notes are not joinable')
  }

  // Undo restores exact order, count, durations and objects; redo works again
  {
    const m = new Midi()
    const track = m.addTrack()
    const b = addNote(track, 60, 120, sixteenth, 0.5)
    const x = addNote(track, 72, 50, 300, 0.8)
    const a = addNote(track, 60, 0, sixteenth, 0.6)
    const c = addNote(track, 60, 240, sixteenth, 0.5)
    track.notes.splice(0, track.notes.length, b, x, a, c)
    const originalOrder = track.notes.slice()
    const cmd = cmdJoinNotes(new Map([[track, [a, b, c]]]), ppq)!
    cmd.apply()
    check(track.notes.length === 2 && track.notes[0] === x && track.notes[1] === a, 'join compacts in place and keeps other notes')
    check(a.durationTicks === 3 * sixteenth, 'join extends the kept note')
    cmd.revert()
    check(track.notes.length === originalOrder.length && track.notes.every((n, i) => n === originalOrder[i]),
      'undo restores exact order and objects')
    check(a.durationTicks === sixteenth && b.durationTicks === sixteenth && c.durationTicks === sixteenth,
      'undo restores original durations')
    cmd.apply()
    check(track.notes.length === 2 && track.notes[0] === x && track.notes[1] === a && a.durationTicks === 3 * sixteenth,
      'redo works after undo with the same objects')
    cmd.revert()
    check(track.notes.length === originalOrder.length && track.notes[0] === b && track.notes[3] === c,
      'undo again restores the original order')
  }

  // Chop then join gives back the original start and length; undoing both restores the original
  {
    const m = new Midi()
    const track = m.addTrack()
    const long = addNote(track, 60, 200, 500, 0.65)
    ;(long as any).hand = 'R'
    ;(long as any).handConfidence = 0.9
    ;(long as any).handSource = 'manual'
    const short = addNote(track, 64, 1000, sixteenth, 0.5)
    const originalOrder = track.notes.slice()
    const chop = cmdChopNotes([track], ppq)
    check(!!chop && chop.description === 'Chop 1 notes', `chop description is ${chop?.description}`)
    chop!.apply()
    check(track.notes.length === 6 && long.durationTicks === sixteenth, 'chop makes sixteenth pieces')
    const pieces = track.notes.filter(n => n.midi === 60)
    check(pieces.every(n => n.velocity === 0.65 && (n as any).hand === 'R' && (n as any).handConfidence === 0.9 && (n as any).handSource === 'manual'),
      'chopped pieces keep velocity and hand fields')
    check(pieces[pieces.length - 1].ticks === 680 && pieces[pieces.length - 1].durationTicks === 20, 'last chopped piece is shorter')
    const added = track.notes.filter(n => n !== long && n !== short)
    check(added.length === 4, 'chop added the remaining pieces')
    chop!.revert()
    check(track.notes.length === originalOrder.length && track.notes.every((n, i) => n === originalOrder[i]) && long.durationTicks === 500,
      'chopping can be undone back to the original objects')
    chop!.apply()
    const addedAgain = track.notes.filter(n => n !== long && n !== short)
    check(addedAgain.length === 4 && addedAgain.every(n => added.includes(n)), 'redoing a chop keeps the same added objects')

    const join = cmdJoinNotes(new Map([[track, track.notes.slice()]]), ppq)!
    join.apply()
    const joined = track.notes.find(n => n.midi === 60)!
    const other = track.notes.find(n => n.midi === 64)!
    check(joined.ticks === 200 && joined.durationTicks === 500, 'chop then join gives back the original start and length')
    check(other.ticks === 1000 && other.durationTicks === sixteenth, 'chop then join leaves other notes alone')
    join.revert()
    chop!.revert()
    check(track.notes.length === originalOrder.length && track.notes[0] === long && track.notes[1] === short &&
      long.ticks === 200 && long.durationTicks === 500 && short.durationTicks === sixteenth,
      'undoing both restores the original')

    const mNone = new Midi()
    const tNone = mNone.addTrack()
    addNote(tNone, 60, 0, sixteenth, 0.5)
    check(cmdChopNotes([tNone], ppq) === null, 'nothing long enough to chop is null')

    const mRem = new Midi()
    const tRem = mRem.addTrack()
    const rem = addNote(tRem, 60, 0, 120.5, 0.5)
    const chopRem = cmdChopNotes([tRem], ppq)!
    chopRem.apply()
    check(tRem.notes.length === 1 && tRem.notes[0] === rem && rem.durationTicks === 120,
      'a remainder under 1 tick is skipped')
  }

  console.log(`  joinNotes: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
