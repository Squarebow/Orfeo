import { isChopped, joinChopped, heldNotes, CHOP_ROW } from './choppedNotes'

export function runChoppedNotesTest(): number {
  console.group('[choppedNotes] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  type N = { midi: number; time: number; duration: number; velocity: number }
  const row = (midi: number, time: number, n: number, step: number, velocity = 0.5, length = step): N[] =>
    Array.from({ length: n }, (_, i) => ({ midi, time: time + i * step, duration: length, velocity }))
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6

  // a held chord written as rows of sixteenths at 187 BPM
  const chord = [40, 43, 52, 55].flatMap(m => row(m, 0, 48, 0.08))
  check(isChopped(chord), 'a chord hammered twelve times a second is chopped')
  const held = heldNotes(chord)!
  check(held.length === 4 && held.every(n => near(n.duration, 3.84)), 'each row becomes one held note, as long as the row')
  check(chord.length === 192 && chord[0].duration === 0.08, 'the notes read stay as they are')
  check(heldNotes(chord) === held, 'the same part is worked out once')
  check(!isChopped(held) && heldNotes(held) === null, 'once joined, nothing is left to join')
  check(isChopped([40, 52].flatMap(m => Array.from({ length: 24 }, (_, i) => row(m, i * 0.08, 1, 0.08, 0.5 - i * 0.01)).flat())), 'a chopped note may fade')

  // a chopped pad running into a bass note on the same key: the bass note stays a stroke of its own
  const pad = [...row(40, 0, 24, 0.08, 0.1), { midi: 40, time: 1.92, duration: 0.08, velocity: 0.4 }, ...row(52, 0, 24, 0.08, 0.1)]
  joinChopped(pad)
  check(pad.length === 3 && pad.some(n => near(n.time, 1.92) && n.velocity === 0.4), 'a louder note is struck again, never swallowed')
  // the same key struck twice at once in a chopped part: one stroke
  const twice = [...row(60, 0, 24, 0.08), ...row(60, 0, 24, 0.08), ...row(64, 0, 24, 0.08)]
  check(isChopped(twice) && (joinChopped(twice), twice.length === 2), 'doubled rows become one note')

  // ── Really repeated notes are never chopped ones ──
  check(!isChopped([48, 60, 64, 67].flatMap(m => row(m, 0, 200, 0.143))), 'rock and roll piano: fast repeated chords with no gap (7 a second)')
  check(!isChopped(row(60, 0, 200, 0.116)), 'the fastest repeated piano notes found in real songs (8.6 a second)')
  check(!isChopped([50, 57].flatMap(m => row(m, 0, 64, 0.08, 0.5, 0.05))), 'short strokes with a silence between them')
  check(!isChopped(Array.from({ length: 64 }, (_, i) => ({ midi: 57, time: i * 0.07, duration: 0.07, velocity: i % 2 ? 0.7 : 0.4 }))), 'a tremolo with accents')
  check(!isChopped(Array.from({ length: 30 }, (_, i) => row(60 + (i % 5), i * 0.6, CHOP_ROW - 2, 0.08)).flat()), 'short fast ornaments')
  // an off-beat rhythm: a one-beat chord, then the same chord again for a sixteenth
  const pairs = Array.from({ length: 28 }, (_, b) => [47, 52, 59, 62].flatMap(m => [{ midi: m, time: b * 0.963, duration: 0.321, velocity: 0.5 }, { midi: m, time: b * 0.963 + 0.321, duration: 0.08, velocity: 0.5 }])).flat()
  check(!isChopped(pairs), 'a long and a short stroke is a rhythm')
  const mixed = [...chord, ...pairs.map(n => ({ ...n, time: n.time + 10 }))]
  joinChopped(mixed)
  check(mixed.length === 4 + pairs.length, 'and it stays one when the rest of the part is chopped')

  console.log(`  choppedNotes: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
