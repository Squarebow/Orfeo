import { buildScore, clefPlan, shownTime, timeChangesAt, splitLength, onTheGrid, isSwung, fifthsOf, keySpecOf, spell, type ScoreNote, type ScoreEvent } from './score'
import { fitPage, lineLayout, pedalSpans, lineHead, barWidth, barNeed, barsFit } from './draw'

// 4/4 at 120: a beat every half second. Lengths below are in 48ths of a whole
// note: 12 a quarter, 6 an eighth, 3 a sixteenth, 4 a triplet eighth.
const beats = Array.from({ length: 65 }, (_, i) => i * 0.5)
const sig44 = [{ num: 4, den: 4, time: 0 }]
const N = (midi: number, time: number, dur: number, hand: 'L' | 'R' = 'R'): ScoreNote => ({ midi, time, dur, hand })
const show = (evs: ScoreEvent[] = []) => evs.map(e => (e.keys ? e.keys.join('+') : e.ghost ? 'g' : 'r') + ':' + e.len + (e.tie ? '~' : '') + (e.triplet !== undefined ? '³' : '')).join(' ')
const one = (notes: ScoreNote[], extra: Partial<Parameters<typeof buildScore>[0]> = {}) =>
  buildScore({ notes, beatTimes: beats, barStarts: [0, 2, 4, 6], timeSigs: sig44, duration: 8, keyFifths: 0, ...extra })

export function runScoreTest(): number {
  console.group('[score] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string, got?: unknown) => { c ? pass++ : (fail++, console.error('FAIL:', m, got ?? '')) }

  // ── note values that keep the beats visible (in sixteenths) ──
  check(splitLength(0, 16, 16).join() === '16', 'a whole bar: a whole note')
  check(splitLength(4, 8, 16).join() === '4,4', 'a half note from beat 2: two quarters tied (the middle of the bar shows)')
  check(splitLength(2, 4, 16).join() === '2,2', 'an off-beat quarter: two eighths tied over the beat')
  check(splitLength(0, 6, 16).join() === '6', 'a dotted quarter on the beat')
  check(splitLength(0, 12, 12).join() === '12', 'a whole bar of 3/4: a dotted half')
  check(splitLength(0, 6, 12, true).join() === '6' && splitLength(6, 6, 12, true).join() === '6', '6/8: two dotted quarters')
  check(splitLength(6, 6, 12).join() === '2,4', '3/4: the same length from the middle of beat 2 shows beat 3')

  // ── common syncopations (the default), the way printed music writes them ──
  check(splitLength(2, 4, 16, false, true).join() === '4', '4/4: eighth, QUARTER, quarter, eighth — the off-beat quarter is one note', splitLength(2, 4, 16, false, true))
  check(splitLength(6, 4, 16, false, true).join() === '2,2', '4/4: an off-beat quarter across the middle of the bar is still tied', splitLength(6, 4, 16, false, true))
  check(splitLength(0, 12, 16, false, true).join() === '12', '4/4: a dotted half on beat 1', splitLength(0, 12, 16, false, true))
  check(splitLength(2, 6, 16, false, true).join() === '6', '4/4: eighth, then a dotted quarter to the middle', splitLength(2, 6, 16, false, true))
  check(splitLength(1, 2, 16, false, true).join() === '2', 'sixteenth, EIGHTH, sixteenth inside a beat', splitLength(1, 2, 16, false, true))
  check(splitLength(3, 2, 16, false, true).join() === '1,1', 'an eighth across a beat from a sixteenth is tied', splitLength(3, 2, 16, false, true))
  check(splitLength(4, 8, 12, false, true).join() === '8', '3/4: a half note on beat 2', splitLength(4, 8, 12, false, true))
  check(splitLength(2, 4, 12, false, true).join() === '4' && splitLength(6, 4, 12, false, true).join() === '4', '3/4: off-beat quarters', [splitLength(2, 4, 12, false, true), splitLength(6, 4, 12, false, true)])
  check(splitLength(2, 4, 8, false, true).join() === '4', '2/4: eighth, quarter, eighth')
  check(splitLength(4, 8, 16, false, true).join() === '4,4', '4/4: a half note from beat 2 still shows the middle')
  check(splitLength(2, 4, 16).join() === '2,2' && splitLength(0, 12, 16).join() === '8,4', 'show every beat: tied as before')
  check(splitLength(3, 6, 12, true, true).join() === splitLength(3, 6, 12, true).join(), '6/8 is written as before')

  // ── a simple tune ──
  {
    const s = one([N(60, 0, 0.5), N(62, 0.5, 0.5), N(64, 1, 1), N(48, 0, 1, 'L')])
    check(show(s.bars[0].R) === '60:12 62:12 64:24', 'quarter, quarter, half', show(s.bars[0].R))
    check(show(s.bars[0].L) === '48:24 r:24', 'left hand: a half note, then a half rest', show(s.bars[0].L))
    check(show(s.bars[1].R) === 'r:48', 'an empty bar: a whole-bar rest')
    check(Math.abs(s.bars[0].R[1].time - 0.5) < 1e-9, 'each note knows where it sounds')
    check(!s.swing, 'straight')
  }
  // ── played in by hand: a little early or late still lands on the beat ──
  check(show(one([N(60, 0.02, 0.45), N(62, 0.48, 0.5), N(64, 1.03, 0.95)]).bars[0].R).startsWith('60:12 62:12 64:'), 'loose timing rounded to the beat')
  // ── chords, and a held note cut where the next one starts ──
  {
    const held = one([N(60, 0, 2), N(64, 0, 2), N(67, 0, 2), N(72, 1, 1)]).bars[0]
    check(show(held.R) === 'r:24 72:24' || show(held.R2).startsWith('60+64+67:48'), 'a chord held under the next note: its own voice, at full length', [show(held.R), show(held.R2)])
    const legato = one([N(60, 0, 1.1), N(64, 1, 1)]).bars[0]
    check(!legato.R2 && show(legato.R) === '60:24 64:24', 'a legato overlap is still one voice', [show(legato.R), show(legato.R2)])
    const tune = one([N(76, 0, 2), N(60, 0.5, 0.5), N(64, 1, 0.5), N(60, 1.5, 0.5)]).bars[0]
    check(show(tune.R) === '76:48' && !!tune.R2, 'a tune note held on top, the others moving under it', [show(tune.R), show(tune.R2)])
  }
  {
    const s = one([N(76, 0, 2), N(60, 0, 0.5), N(64, 0.5, 0.5), N(60, 1, 0.5), N(64, 1.5, 0.5)]).bars[0]
    check(show(s.R) === '76:48' && show(s.R2) === '60:12 64:12 60:12 64:12', 'an accompaniment starting with the held tune note', [show(s.R), show(s.R2)])
    check(!one([N(60, 0, 2), N(60, 0, 0.25), N(67, 0, 2), N(55, 1, 0.5)]).bars[0].R2?.some(e => e.keys?.includes(60)), 'a note doubled in the file is written once')
    check(show(one([N(60, 0, 0.125), N(62, 0.125, 0.375), N(64, 0.5, 0.5)]).bars[0].R).startsWith('60:3 62:9 64:12'), 'sixteenth, dotted eighth: one note, no tie')
  }
  {
    const b = one([N(75, 0, 2), N(63, 0, 2), N(67, 0, 1.5), N(63, 1.5, 0.5), N(67, 1.5, 0.5)]).bars[0]
    check(show(b.R) === '75:48' && show(b.R2) === '63+67:36 63+67:12', 'a key struck again isn\'t also held on', [show(b.R), show(b.R2)])
    const sung = one([N(67, 0, 2), N(63, 0, 1), N(63, 0.5, 1.5), N(65, 1.25, 0.5), N(67, 1.75, 0.25)]).bars[0]
    check(show(sung.R) === '67:24~ 67:6 65:12 67:6' && show(sung.R2) === '63:12 63:12~ 63:24', 'a tune whose notes ring on stays one line on top', [show(sung.R), show(sung.R2)])
    const sweep = one(Array.from({ length: 9 }, (_, i) => N(60 + i * 4, i * 0.05, 1.9 - i * 0.05))).bars[0].R.filter(e => e.keys)
    check(sweep.length > 2, 'a sweep wider than a hand is not a rolled chord', show(sweep))
  }
  // ── a slide from the next key is a grace note ──
  {
    const e = one([N(63, 0.92, 0.08), N(64, 1, 0.5), N(67, 1, 0.5)], { grid: 2 }).bars[0].R.find(e => e.keys)
    check(e?.keys?.join() === '64,67' && e.graces?.length === 1 && e.graces[0].names?.join() === 'd#/4', 'D♯ into E: a grace note before the chord', e)
    check(!one([N(63, 0, 0.25), N(64, 0.25, 0.25)]).bars[0].R[0].graces, 'two ordinary sixteenths are not')
  }
  // ── a rolled chord is one chord ──
  {
    const roll = one([N(48, 0, 2, 'L'), N(55, 0.06, 1.9, 'L'), N(60, 0.12, 1.85, 'L'), N(64, 0.18, 1.8), N(67, 0.24, 1.75), N(72, 0.3, 1.7)]).bars[0]
    check(show(roll.L) === '48+55+60:48' && show(roll.R) === '64+67+72:48', 'rolled through both hands: one chord in each, on the beat', [show(roll.L), show(roll.R)])
    const before = one([N(60, 0.88, 1.1), N(64, 0.94, 1.05), N(67, 1, 1)]).bars[0].R
    check(show(before) === 'r:24 60+64+67:24', 'rolled into the beat: on the beat', show(before))
    const tune = one([N(72, 0, 2), N(60, 0, 2), N(64, 0.0625, 1.9), N(67, 0.125, 1.85)]).bars[0].R
    check(show(tune) === '60+64+67+72:48', 'rolled under a tune note', show(tune))
    check(one([N(60, 0, 0.06), N(62, 0.0625, 0.06), N(64, 0.125, 0.06), N(65, 0.1875, 0.06), N(67, 0.25, 0.25)]).bars[0].R.filter(e => e.keys).length === 5, 'a fast run is not a roll')
  }
  // ── fast notes (a beat is half a second) ──
  {
    const run = (n: number, len: number) => Array.from({ length: n }, (_, i) => N(60 + i, i * len, len))
    check(show(one(run(8, 1 / 16)).bars[0].R).startsWith(run(8, 0).map(n => `${n.midi}:1.5`).join(' ')), 'eight in a beat: thirty-seconds', show(one(run(8, 1 / 16)).bars[0].R))
    const six = one(run(6, 1 / 12)).bars[0].R
    check(six.slice(0, 6).every(e => e.len === 2 && e.triplet !== undefined) && new Set(six.slice(0, 6).map(e => e.triplet)).size === 2, 'six in a beat: two sixteenth triplets', show(six))
    check(show(one([N(60, 0, 3 / 16), N(62, 3 / 16, 1 / 16), N(64, 0.25, 0.25)]).bars[0].R).startsWith('60:4.5 62:1.5 64:6'), 'a dotted sixteenth and a thirty-second', show(one([N(60, 0, 3 / 16), N(62, 3 / 16, 1 / 16), N(64, 0.25, 0.25)]).bars[0].R))
    check(one([N(60, 0, 0.04), N(62, 0.047, 0.45), N(64, 0.5, 0.5)]).bars[0].R.every(e => e.len >= 3), 'a grace note is no thirty-second')
    check(show(one([N(60, 0, 0.12), N(62, 0.25, 0.12), N(64, 0.5, 0.5)]).bars[0].R).startsWith('60:6 62:6 64:12'), 'short eighths stay eighths, without little rests', show(one([N(60, 0, 0.12), N(62, 0.25, 0.12), N(64, 0.5, 0.5)]).bars[0].R))
  }
  // ── over the bar line: tied ──
  {
    const s = one([N(60, 1.5, 1)])
    check(show(s.bars[0].R) === 'r:24 r:12 60:12~' && show(s.bars[1].R).startsWith('60:12'), 'from beat 4, tied into the next bar', show(s.bars[0].R) + ' | ' + show(s.bars[1].R))
  }
  // ── eighths only, for a file played in by hand ──
  check(one([N(60, 0, 0.12), N(62, 0.13, 0.12)], { grid: 2 }).bars[0].R.every(e => e.len % 6 === 0), 'nothing shorter than an eighth')
  // ── tempo changes don't matter: it's all in beats ──
  {
    const slow = [0, 1, 2, 3, 4, 4.25, 4.5, 4.75, 5]
    const s = buildScore({ notes: [N(60, 1, 1), N(62, 4.5, 0.25)], beatTimes: slow, barStarts: [0, 4], timeSigs: sig44, duration: 5, keyFifths: 0 })
    check(show(s.bars[0].R) === 'r:12 60:12 r:24' && show(s.bars[1].R) === 'r:24 62:12 r:12', 'the same note values at any tempo', show(s.bars[0].R) + ' | ' + show(s.bars[1].R))
  }

  // ── triplets ──
  {
    const third = 0.5 / 3
    const s = one([N(60, 0, third), N(62, third, third), N(64, 2 * third, third), N(65, 0.5, 0.5), N(67, 1, 1)])
    check(show(s.bars[0].R) === '60:4³ 62:4³ 64:4³ 65:12 67:24', 'three in a beat: a triplet, then straight again', show(s.bars[0].R))
    const t = s.bars[0].R.filter(e => e.triplet !== undefined)
    check(t.length === 3 && new Set(t.map(e => e.triplet)).size === 1, 'one bracket for the three')
    const lq = one([N(60, 0, 2 * third), N(62, 2 * third, third)])
    check(show(lq.bars[0].R).startsWith('60:8³ 62:4³'), 'long-short in three: a quarter and an eighth under one triplet', show(lq.bars[0].R))
  }
  // ── swing: written straight, with the swing mark ──
  {
    const sw: ScoreNote[] = []
    for (let b = 0; b < 12; b++) { sw.push(N(60 + (b % 5), b * 0.5, 0.3)); sw.push(N(62 + (b % 4), b * 0.5 + 0.5 * 2 / 3, 0.15)) }
    check(isSwung(sw, beats), 'off-beats two thirds in: swung')
    const s = one(sw)
    check(s.swing && s.bars[0].R.every(e => e.len === 6 && e.triplet === undefined), 'swung eighths written as straight eighths', show(s.bars[0].R))
    check(!isSwung([N(60, 0, 0.25), N(62, 0.25, 0.25), N(64, 0.5, 0.25)], beats), 'straight eighths are not swing')
  }
  // ── two voices: a note held under moving ones ──
  {
    const s = one([N(48, 0, 2, 'L'), N(55, 0, 0.5, 'L'), N(60, 0.5, 0.5, 'L'), N(64, 1, 0.5, 'L'), N(60, 1.5, 0.5, 'L')])
    check(show(s.bars[0].L2) === '48:48', 'the held bass note: its own voice, a whole note', show(s.bars[0].L2))
    check(show(s.bars[0].L) === '55:12 60:12 64:12 60:12', 'the moving notes above: four quarters', show(s.bars[0].L))
    check(!s.bars[1].L2, 'no second voice where it isn\'t needed')
    check(!one([N(48, 0, 2, 'L'), N(52, 0, 2, 'L')]).bars[0].L2, 'a plain chord stays one voice')
  }
  // ── the pedal ──
  {
    const s = one([N(60, 0, 1)], { pedal: [{ down: 0, up: 1.9 }, { down: 2, up: 3 }] })
    check(s.bars[0].pedal?.length === 2 && s.bars[0].pedal[0].down && !s.bars[0].pedal[1].down, 'down and up in bar 1')
    check(s.bars[1].pedal?.length === 2, 'and again in bar 2')
  }
  // ── chord names above the score, weighted for when there isn't room ──
  {
    const s = one([N(60, 0, 2)], { chords: [{ time: 0, name: 'C' }, { time: 0.9, name: 'C' }, { time: 1.02, name: 'Am' }, { time: 1.27, name: 'D7' }, { time: 1.5, name: 'G' }, { time: 2, name: 'C' }] })
    check(s.bars[0].chords?.map(c => `${c.name}@${c.pos}`).join() === 'C@0,Am@24,D7@30,G@36', 'chord names where they change, a repeat left out', s.bars[0].chords)
    const w = Object.fromEntries((s.bars[0].chords ?? []).map(c => [c.name, c.weight]))
    check(w.C > w.Am && w.Am > w.D7 && w.G > w.D7, 'the bar\'s first chord carries most, a passing one least', w)
    check(s.bars[1].chords?.[0]?.name === 'C', 'the next bar starts with its own chord')
  }
  // ── each part can be switched off ──
  {
    const third = 0.5 / 3
    const trip = [N(60, 0, third), N(62, third, third), N(64, 2 * third, third)]
    check(one(trip, { triplets: false }).bars[0].R.every(e => e.triplet === undefined), 'no triplets when switched off')
    check(!one([N(48, 0, 2, 'L'), N(55, 0, 0.5, 'L'), N(60, 0.5, 0.5, 'L'), N(64, 1, 0.5, 'L')], { voices: false }).bars[0].L2, 'no second voice when switched off')
    const sw: ScoreNote[] = []
    for (let b = 0; b < 12; b++) { sw.push(N(60, b * 0.5, 0.3)); sw.push(N(62, b * 0.5 + 0.5 * 2 / 3, 0.15)) }
    check(!one(sw, { swing: false }).swing, 'swing left as played when switched off')
  }

  // ── fingering: on the note where it starts, not on a tie ──
  {
    const s = one([{ ...N(60, 1.5, 1), finger: 3 }, { ...N(64, 1.5, 1), finger: 5 }, N(67, 0, 0.5)])
    const head = s.bars[0].R.find(e => e.keys?.includes(60))!
    check(JSON.stringify(head.fingers) === '[3,5]', 'the fingers of the chord, one per key', head.fingers)
    check(!s.bars[1].R[0].fingers && !s.bars[0].R[0].fingers, 'not on the tied note, nor a note without one')
  }

  // ── the key ──
  check(fifthsOf(7, false) === 1 && fifthsOf(9, true) === 0 && fifthsOf(5, false) === -1 && fifthsOf(2, true) === -1, 'G major one sharp, A minor none, F major and D minor one flat')
  check(keySpecOf(-3) === 'Eb' && keySpecOf(4) === 'E', 'key names for the drawing')
  check(spell(61, 2) === 'c#/4' && spell(61, -3) === 'db/4' && spell(60, 0) === 'c/4' && spell(21, 0) === 'a/0', 'sharps in sharp keys, flats in flat keys')
  // ── on the grid or not ──
  check(onTheGrid([N(60, 0, 1), N(62, 0.125, 1), N(64, 0.5 / 3, 1)], beats) === 1, 'written in a program: sixteenths and triplets all on the grid')
  check(onTheGrid([N(60, 0.04, 1), N(62, 0.21, 1)], beats) < 0.6, 'played in by hand: off the grid')

  // ── the page: every line whole, whatever the height ──
  const low = one([N(60, 0, 1), N(88, 2, 1), N(28, 0, 1, 'L'), N(21, 4, 1, 'L'), N(55, 6, 1, 'L')])
  const rows: [number, number][] = [[0, 2], [2, 4]], opts = { chords: true, pedal: true, fingering: true }
  for (const h of [140, 220, 300, 500, 900]) {
    const p = fitPage(low, rows, opts, h, 2)
    const bottom = (j: number) => (p.staffY[j % 2] - p.lines[j].upperTop + p.lines[j].height) * p.scale
    check(Math.max(bottom(0), bottom(1)) <= h + 0.01 && p.lines.every((l, j) => p.staffY[j % 2] >= l.upperTop - 0.01), `two lines fit in ${h} px, the lowest bass note too`, [bottom(0), bottom(1)])
  }
  const wide = lineLayout(low.bars.slice(2, 4), opts), plain = lineLayout(one([N(72, 0, 1), N(48, 0, 1, 'L')]).bars.slice(0, 1), opts)
  check(wide.lowerTop + 40 + 13 * 5 < wide.height, 'room under the bass staff for the lowest A')
  check(plain.height < 190 && plain.height < wide.height, 'notes inside the staves: no empty room around them', plain.height)
  // a line with low bass over one with nothing high: closer than two of the widest
  const p2 = fitPage(low, rows, opts, 5000, 2)
  check(p2.height < Math.max(...p2.lines.map(l => l.height)) * 2, 'one line uses the room the other leaves')

  // ── a pickup bar written as its own short time (1/8, then 4/4): printed as
  // 4/4 from the start, the pickup bar short, no "new" time in bar 2 ──
  {
    const pb = [0, ...Array.from({ length: 40 }, (_, i) => 0.25 + i * 0.5)]
    const s = buildScore({ notes: [N(67, 0, 0.25), N(72, 0.25, 2)], beatTimes: pb, barStarts: [0, 0.25, 2.25, 4.25], timeSigs: [{ num: 1, den: 8, time: 0 }, { num: 4, den: 4, time: 0.25 }], duration: 6.25, keyFifths: 0 })
    check(!!s.bars[0].pickup, 'a short first bar before a longer time is a pickup')
    check(timeChangesAt(s.bars, 0) && shownTime(s.bars[0]).num === 4 && shownTime(s.bars[0]).den === 4, 'the pickup bar shows the song\'s time, 4/4', shownTime(s.bars[0]))
    check(!timeChangesAt(s.bars, 1), 'bar 2 shows no new time')
    check(show(s.bars[0].R) === '67:6' && show(s.bars[1].R) === '72:48', 'the pickup eighth, then a whole bar', show(s.bars[0].R) + ' | ' + show(s.bars[1].R))
    const longFirst = buildScore({ notes: [], beatTimes: beats, barStarts: [0, 3, 5], timeSigs: [{ num: 6, den: 4, time: 0 }, { num: 4, den: 4, time: 3 }], duration: 7, keyFifths: 0 })
    check(!longFirst.bars[0].pickup && timeChangesAt(longFirst.bars, 1), 'a longer first bar is no pickup: the change shows')
    const change = buildScore({ notes: [], beatTimes: beats, barStarts: [0, 2, 4, 5.5], timeSigs: [{ num: 4, den: 4, time: 0 }, { num: 3, den: 4, time: 4 }], duration: 7, keyFifths: 0 })
    check(!timeChangesAt(change.bars, 1) && timeChangesAt(change.bars, 2), 'a real change later in the song still shows')
  }

  // ── sharps and flats: by the key and the harmony, a tied note as it began ──
  {
    const dm = one([N(61, 0, 0.5), N(62, 0.5, 0.5)], { keyFifths: -1, keyTonic: 2, keyMinor: true })
    check(dm.bars[0].R[0].names?.join() === 'c#/4', 'D minor: C♯ going to D', dm.bars[0].R[0].names)
    const tied = one([N(66, 1.5, 1)], { harmony: [{ time: 0, notes: ['D', 'F#', 'A', 'C'] }, { time: 2, notes: ['G', 'Bb', 'D'] }] })
    const last = tied.bars[0].R[tied.bars[0].R.length - 1], over = tied.bars[1].R[0]
    check(last.names?.join() === 'f#/4' && over.names?.join() === 'f#/4', 'a note tied over a chord change keeps its spelling', [last.names, over.names])
    const flats = one([N(66, 0, 0.5)], { accidentals: 'flats' })
    check(flats.bars[0].R[0].names?.join() === 'gb/4', 'always flats')
  }

  // ── syncopation in a whole score: notes may syncopate, rests show the beats ──
  {
    const sy = one([N(60, 0, 0.25), N(62, 0.25, 0.5), N(64, 0.75, 0.25)])
    check(show(sy.bars[0].R).startsWith('60:6 62:12 64:6'), 'eighth, quarter, eighth in one beat-and-a-half', show(sy.bars[0].R))
    const strict = one([N(60, 0, 0.25), N(62, 0.25, 0.5), N(64, 0.75, 0.25)], { syncopation: 'beats' })
    check(show(strict.bars[0].R).startsWith('60:6 62:6~ 62:6 64:6'), 'show every beat: the quarter tied', show(strict.bars[0].R))
    const rest = one([N(60, 0, 0.25), N(64, 0.75, 0.25)])
    check(show(rest.bars[0].R).startsWith('60:6 r:6 r:6 64:6'), 'a rest across the beat is split at the beat', show(rest.bars[0].R))
  }

  // ── clefs: a change where a hand moves for a while, not for one bar ──
  {
    const mk = (lh: number[][]) => lh.map((keys, i) => ({ n: i + 1, num: 4, den: 4, units: 48, start: i * 2, end: i * 2 + 2, R: [], L: keys.length ? keys.map((k, j) => ({ pos: j * 12, len: 12, keys: [k], tie: false, time: i * 2 })) : [{ pos: 0, len: 48, keys: null, tie: false, time: i * 2 }] }))
    const low = [48, 52], high = [67, 72]
    check(clefPlan(mk([low, low, high, high, low]), 'L', true).join() === 'bass,bass,treble,treble,bass', 'the left hand climbs for two bars: treble clef there', clefPlan(mk([low, low, high, high, low]), 'L', true))
    check(clefPlan(mk([low, high, low, low]), 'L', true).join() === 'bass,bass,bass,bass', 'one high bar: no clef change', clefPlan(mk([low, high, low, low]), 'L', true))
    check(clefPlan(mk([low, high, [], high, low]), 'L', true).join() === 'bass,treble,treble,treble,bass', 'an empty bar keeps the clef it is in', clefPlan(mk([low, high, [], high, low]), 'L', true))
    check(clefPlan(mk([low, [62, 64], low]), 'L', true).join() === 'bass,bass,bass', 'a few notes above middle C stay in bass clef', clefPlan(mk([low, [62, 64], low]), 'L', true))
    check(clefPlan(mk([high, high, low]), 'L', true)[0] === 'treble', 'a high start begins in treble clef')
    check(clefPlan(mk([low, high, high, low]), 'L', false).every(c => c === 'bass'), 'clef changes off: always bass clef for the left hand')
    check(clefPlan(mk([low, high, high]), 'R', true).every(c => c === 'treble'), 'the right hand is checked against its own notes (none here): treble')
  }

  // ── a hand low on its staff stays in bass clef while its notes fit there ──
  {
    const rh = (keys: number[][]) => keys.map((k, i) => ({ n: i + 1, num: 4, den: 4, units: 48, start: i * 2, end: i * 2 + 2, L: [], R: [{ pos: 0, len: 48, keys: k, tie: false, time: i * 2 }] }))
    const c = clefPlan(rh([[72, 76], [48, 55], [48, 55], [52, 59], [52, 59], [52, 55], [72, 76], [72, 76]]), 'R', true)
    check(c.join() === 'treble,bass,bass,bass,bass,bass,treble,treble', 'E3 and B3 between low bars: no clef change there and back', c)
  }

  // ── the pedal along a line ──
  {
    const spots = [{ time: 0, x: 50 }, { time: 1, x: 150 }, { time: 2, x: 250 }, { time: 4, x: 400 }]
    const P = (...e: [number, boolean][]) => e.map(([time, down]) => ({ time, down }))
    const between = pedalSpans(P([1.3, true], [1.6, false]), spots, false)
    check(between.length === 1 && between[0].from > 150 && between[0].to < 250 && between[0].to > between[0].from, 'pressed and lifted between two notes: drawn between them', between)
    check(pedalSpans(P([0.05, true], [0.95, false]), spots, false).map(p => [p.from, p.to]).join() === '50,150', 'just after a note, just before the next: at the notes')
    const over = pedalSpans(P([1, false], [1.05, true]), spots, true)
    check(over.length === 2 && over[0].open && over[0].from === 50 && over[0].to === 150 && over[1].from === 150 && over[1].goesOn && over[1].to === 400, 'down since the line before, changed, on to the next line', over)
    const long = pedalSpans(P([0, true], [3, false]), [{ time: 0, x: 50 }, { time: 4, x: 400 }], false)
    check(long.length === 1 && long[0].to > 250, 'under one long note', long)
    // any presses at all: always left to right, never over one another
    let seed = 7, ok = true
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let r = 0; r < 300; r++) {
      const ev = Array.from({ length: 12 }, () => rnd() * 4.2).sort((a, b) => a - b).map((time, i) => ({ time, down: i % 2 === 0 }))
      let x = -Infinity
      for (const p of pedalSpans(ev, spots, r % 2 === 0)) { if (p.from < x || p.to <= p.from) ok = false; x = p.to }
    }
    check(ok, 'spans always run left to right')
    check(pedalSpans(P([0, true]), [], false).length === 0, 'nothing drawn: no pedal')
  }

  // ── bars the same width, fewer to a line when they're full ──
  {
    const s = one([N(60, 0, 2), ...Array.from({ length: 16 }, (_, i) => N(61 + (i % 5), 2 + i * 0.125, 0.125))])
    const needs = s.bars.map((_, i) => barNeed(s, i))
    check(needs[1] > needs[0] * 3, 'a bar of sixteenths needs more room than a whole note', needs)
    check(!barsFit(needs, 100) && barsFit(needs, Math.max(...needs)), 'too narrow for the full bar, wide enough')
    const head = lineHead(s, [[0, 2], [2, 4]])
    check(Math.abs(barWidth(1000, head, 4) * 4 + head + 12 - 1000) < 1e-9, 'the bars and the room for the clef fill the line')
  }

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
