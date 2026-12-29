import { convertForeignFileToMidiBuffer, sameMusic, fingersForCopy } from '../utils/foreignFormatImport'
import { parseMidiBuffer } from '../utils/midiParser'
import { readMidi, midiBytes } from '../utils/midiBytes'
import { trimSmfLead } from '../utils/smfLead'
import { buildScore, type ScoreNote } from './score'
import { matchWritten, readWritten, writtenTexts, timeForLength, attachWritten, attachedWritten, MARK, SCORE_PREFIX, type WrittenScore } from './written'
import { attachFingers, FILE_FINGERS } from '../utils/fingering'
import { arrangeBytes } from '../practice/arrangeSong'

// a small piano part: `bars` are the insides of each measure, two staves
function xml(bars: string[], o: { fifths?: number; mode?: string; time?: [number, number]; name?: string; first?: string } = {}): Uint8Array {
  const [n, d] = o.time ?? [4, 4]
  const attrs = `<attributes><divisions>4</divisions><key><fifths>${o.fifths ?? 0}</fifths>${o.mode ? `<mode>${o.mode}</mode>` : ''}</key><time><beats>${n}</beats><beat-type>${d}</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>`
  return new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>${o.name ?? 'Piano'}</part-name><score-instrument id="I1"><instrument-name>Piano</instrument-name></score-instrument><midi-instrument id="I1"><midi-channel>1</midi-channel><midi-program>1</midi-program></midi-instrument></score-part></part-list><part id="P1">${bars.map((b, i) => `<measure number="${i + 1}"${i === 0 ? o.first ?? '' : ''}>${i === 0 ? attrs : ''}${b}</measure>`).join('')}</part></score-partwise>`)
}
const T: Record<number, string> = { 16: 'whole', 8: 'half', 4: 'quarter', 2: 'eighth', 1: '16th', 6: 'quarter' }
/** "F#4" "Bb3" "B#3" … for `dur` sixteenths */
const note = (name: string, dur: number, voice = 1, staff = 1, extra = '') => {
  const [, step, acc, oct] = /^([A-G])([#b]*)(\d)$/.exec(name)!
  const alter = acc.length * (acc[0] === 'b' ? -1 : 1)
  return `<note>${extra.includes('<grace') ? extra : ''}<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${oct}</octave></pitch>${extra.includes('<grace') ? '' : `<duration>${dur}</duration>`}<voice>${voice}</voice><type>${T[dur]}</type>${dur === 6 ? '<dot/>' : ''}<staff>${staff}</staff>${extra.includes('<grace') ? '' : extra}</note>`
}
const back = (n: number) => `<backup><duration>${n}</duration></backup>`
const ahead = (n: number) => `<forward><duration>${n}</duration></forward>`

const open = (buf: ArrayBuffer, change?: (n: ScoreNote[]) => ScoreNote[], shift = 0) => {
  const m = parseMidiBuffer(buf, 'x.mid', 'x.mid') as any
  let notes: ScoreNote[] = m.tracks.slice(0, 2).flatMap((t: any, i: number) => t.notes.map((n: any) => ({ midi: n.midi, time: n.time, dur: n.duration, hand: i ? 'L' : 'R' })))
  if (change) notes = change(notes)
  const sig = (t: number) => { let s = m._timeSigMap[0]; for (const x of m._timeSigMap) if (x.time <= t + 1e-6) s = x; return s }
  const file = m._written && matchWritten(m._written, { notes, beatTimes: m._beatTimes, bars: m._barStarts.map((s: number) => ({ start: s, num: sig(s).num, den: sig(s).den })), shift })
  const score = buildScore({ notes, beatTimes: m._beatTimes, barStarts: m._barStarts, timeSigs: m._timeSigMap, duration: m.duration, keyFifths: 0, fromFile: file })
  return { m, notes, file, score }
}
const ab = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer
const near = (a: number, b: number) => Math.abs(a - b) < 0.01

export async function runWrittenTest(): Promise<number> {
  console.group('[written] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string, got?: unknown) => { c ? pass++ : (fail++, console.error('FAIL:', m, got ?? '')) }

  // alphaTab takes a `window` for a real browser page; the test page isn't one
  // (the same way round as foreignFormatImportTest.ts)
  const g = globalThis as any, savedWindow = g.window, savedDocument = g.document
  delete g.window; delete g.document
  try {
  // C minor-ish: names a MIDI file can't tell (B♯, C♭), a triplet, a grace note
  const names = xml([
    note('B#3', 4) + note('Cb5', 4) + note('D#4', 4) + note('Eb4', 4) + back(16) + note('C3', 16, 2, 2),
    note('G4', 2, 1, 1, '<grace slash="yes"/>') + note('A4', 8) + note('G4', 4) + `<note><rest/><duration>4</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>` + back(16) + note('F2', 8, 2, 2) + note('F#2', 8, 2, 2),
  ])
  {
    const { score, file, m } = open(await convertForeignFileToMidiBuffer(names, 'musicxml'))
    const n = score.bars[0].R.map(e => e.names?.join())
    check(n.join(' ') === 'b#/3 cb/5 d#/4 eb/4', 'every name as the file writes it, B♯ and C♭ in the right octave', n)
    check(file!.R.filter(Boolean).length === 2 && file!.L.filter(Boolean).length === 2, 'both bars from the file', file!.why)
    const a = score.bars[1].R[0]
    check(a.graces?.length === 1 && a.graces[0].names?.join() === 'g/4' && a.graces[0].slash, 'the grace note stands before its note', a)
    check(m._written.v === 1 && m._source === 'musicxml', 'the song knows it was imported')
  }

  // the bar lines and the key
  {
    const up = xml([note('G4', 4) + back(4) + note('G2', 4, 2, 2), note('C5', 16) + back(16) + note('C3', 16, 2, 2), note('C5', 16) + back(16) + note('C3', 16, 2, 2)], { fifths: -1, mode: 'minor', first: ' implicit="yes"' })
    const { m, score } = open(await convertForeignFileToMidiBuffer(up, 'musicxml'))
    check(near(m._barStarts[1], 0.5) && near(m._barStarts[2], 2.5), 'an upbeat of one beat: bar 2 starts after it', m._barStarts)
    check(score.bars[0].shown?.num === 4 && score.bars[0].num === 1, 'the upbeat prints the written 4/4', score.bars[0])
    check(m._keySignature?.key === 'F' && m._keySignature?.scale === 'minor', 'the written key: one flat, minor', m._keySignature)
    check(score.bars[1].fifths === -1, 'and its signature on every bar')
  }
  check(JSON.stringify([timeForLength(4, 4, 3840), timeForLength(4, 4, 960), timeForLength(2, 4, 240), timeForLength(3, 4, 1440)]) === '[{"n":4,"d":4},{"n":1,"d":4},{"n":1,"d":16},{"n":3,"d":8}]', 'the time a short bar needs', [timeForLength(3, 4, 1440)])

  // a bar whose first voice is empty: skip ahead, step back, then the notes
  {
    const { m, file } = open(await convertForeignFileToMidiBuffer(xml([
      note('C5', 16) + back(16) + note('C3', 16, 2, 2),
      ahead(16) + back(16) + note('E5', 8) + note('F5', 8) + back(16) + note('A2', 16, 2, 2),
    ]), 'musicxml'))
    check(near(m.tracks[0].notes[1].time, 2) && near(m.tracks[1].notes[1].time, 2), 'an empty voice first: the next one still starts with the bar', m.tracks.map((t: any) => t.notes.map((n: any) => n.time)))
    check(file!.R.filter(Boolean).length === 2, 'and is written there', file!.why)
  }

  // a dotted rhythm over the beat, tied notes, a second voice
  const four = xml([
    note('E5', 6) + note('F5', 2) + note('G5', 8, 1, 1, '<tie type="start"/><notations><tied type="start"/></notations>').replace('<voice>', '<voice>') + back(16) + note('C3', 16, 2, 2),
    note('C5', 16) + back(16) + note('E4', 8, 3, 1) + note('F4', 8, 3, 1) + back(16) + note('C3', 16, 2, 2),
    note('D5', 16) + back(16) + note('G2', 16, 2, 2),
    note('C5', 16) + back(16) + note('C3', 16, 2, 2),
  ])
  const buf = await convertForeignFileToMidiBuffer(four, 'musicxml')
  {
    const { score } = open(buf)
    check(score.bars[0].R.map(e => `${e.value?.d}${'.'.repeat(e.value?.dots ?? 0)}`).join() === 'q.,8,h', 'values as written', score.bars[0].R)
    check(score.bars[1].R2?.length === 2 && score.bars[1].R[0].keys![0] === 72, 'two voices, the higher one on top', score.bars[1])
  }
  // changed since: that bar by Orfeo's rules, the others as they were
  {
    const edited = open(buf, ns => ns.map(n => n.midi === 74 ? { ...n, midi: 76 } : n))
    check([0, 1, 2, 3].map(i => !!edited.file!.R[i]).join() === 'true,true,false,true', 'one note changed: only its bar', edited.file!.why)
    check(edited.file!.L.slice(0, 4).every(Boolean), 'the other hand stays as written')
    check(edited.score.bars[2].R[0].keys![0] === 76 && !!edited.score.bars[2].R[0].names, 'and the changed bar shows the new note')
    const longer = open(buf, ns => ns.map(n => n.midi === 74 ? { ...n, dur: n.dur / 4 } : n))
    check(!longer.file!.R[2], 'a note cut short is a change too')
    const added = open(buf, ns => [...ns, { midi: 79, time: 6.5, dur: 0.5, hand: 'R' }])
    check([0, 1, 2, 3].map(i => !!added.file!.R[i]).join() === 'true,true,true,false', 'a note added', added.file!.why)
    const moved = open(buf, ns => ns.map(n => ({ ...n, hand: n.hand === 'R' ? 'L' : 'R' })))
    check(moved.file!.R.slice(0, 4).every(Boolean) && moved.score.bars[0].R[0].keys![0] === 48, 'hands the other way round: each finds its staff')
  }
  // saved, slower and in another key
  {
    const midi = readMidi(new Uint8Array(await convertForeignFileToMidiBuffer(xml([note('F#4', 8) + note('Bb4', 8) + back(16) + note('D3', 16, 2, 2), note('G4', 16) + back(16) + note('G2', 16, 2, 2)], { fifths: 1 }), 'musicxml')))
    for (const t of midi.header.tempos) t.bpm *= 0.7
    for (const t of midi.tracks) for (const n of t.notes) n.midi += 3
    const { score, file } = open(ab(midiBytes(midi)))
    check(file!.R.slice(0, 2).every(Boolean), 'after saving in another key and tempo it still fits', file?.why)
    check(score.bars[0].fifths === -2, 'G up a minor third: B♭ major', score.bars[0].fifths)
    check(score.bars[0].R.map(e => e.names![0]).join() === 'a/4,db/5', 'the names move with it', score.bars[0].R.map(e => e.names))
  }
  // a note marked to ring on (Guitar Pro) sounds longer than it is written
  {
    const ringing = (marked: boolean) => {
      const m = parseMidiBuffer(buf.slice(0), 'x.mid', 'x.mid') as any
      if (marked) for (const p of m._written.parts) for (const b of p.bars) for (const v of b.v) for (const w of v) for (const n of w.n ?? []) n[2] |= MARK.ring
      const notes: ScoreNote[] = m.tracks.slice(0, 2).flatMap((t: any, i: number) => t.notes.map((n: any) => ({ midi: n.midi, time: n.time, dur: n.duration * (n.midi === 74 ? 3 : 1), hand: i ? 'L' : 'R' })))
      return matchWritten(m._written, { notes, beatTimes: m._beatTimes, bars: m._barStarts.map((start: number) => ({ start, num: 4, den: 4 })) })!
    }
    check(!!ringing(true).R[2] && !ringing(false).R[2], 'a ringing note keeps its written length, a plain one held longer is a change')
  }
  // a grace note alone in an empty bar stands before the rest
  {
    const { score, file } = open(await convertForeignFileToMidiBuffer(xml([
      note('C5', 16) + back(16) + note('C3', 4, 2, 2, '<grace slash="yes"/>') + '<note><rest measure="yes"/><duration>16</duration><voice>2</voice><staff>2</staff></note>',
      note('C5', 16) + back(16) + note('C3', 16, 2, 2)]), 'musicxml'))
    check(!!file!.L[0] && score.bars[0].L.some(e => e.graces?.length === 1), 'a lone grace note is written', [file!.why, score.bars[0].L])
  }
  // under a trill many notes sound: only the trill's own are excused
  {
    const tr = await convertForeignFileToMidiBuffer(xml([note('C5', 16, 1, 1, '<notations><ornaments><trill-mark/></ornaments></notations>') + back(16) + note('C3', 16, 2, 2), note('C5', 16) + back(16) + note('C3', 16, 2, 2)]), 'musicxml')
    const at = (midi: number, dur: number) => !!open(tr, ns => [...ns, { midi, time: 0.53, dur, hand: 'R' }]).file!.R[0]
    check(!!open(tr).file!.R[0] && at(74, 0.05) && !at(79, 0.05) && !at(74, 0.8), 'a trill as written; another note added under it is seen', [at(74, 0.05), at(79, 0.05), at(74, 0.8)])
  }
  // a tie the file never ends holds only its own note, and later ones keep their length
  {
    const { m, file } = open(await convertForeignFileToMidiBuffer(xml([
      note('C5', 16, 1, 1, '<tie type="start"/><notations><tied type="start"/></notations>') + back(16) + note('C3', 16, 2, 2),
      ...[0, 1].map(() => note('D5', 16) + back(16) + note('C3', 16, 2, 2)),
      note('C5', 4, 1, 1, '<tie type="stop"/><notations><tied type="stop"/></notations>') + note('E5', 4) + note('C5', 8) + back(16) + note('C3', 16, 2, 2)]), 'musicxml'))
    const c = m.tracks[0].notes.filter((n: any) => n.midi === 72).map((n: any) => +n.duration.toFixed(1))
    check(c.join() === '2,0.5,1', 'a loose tie: every note its own length', c)
    check(file!.R.filter(Boolean).length === 4, 'and as written', file!.why)
  }
  // a grace note first of all: the music still starts on the bar line
  {
    const { m, file } = open(await convertForeignFileToMidiBuffer(xml([
      note('B4', 2, 1, 1, '<grace slash="yes"/>') + note('C5', 8) + note('D5', 8) + back(16) + note('C3', 16, 2, 2), note('B4', 2, 1, 1, '<grace slash="yes"/>') + note('B4', 16) + back(16) + note('C3', 16, 2, 2)]), 'musicxml'))
    check(near(m.tracks[0].notes.find((n: any) => n.midi === 74).time, 1) && near(m.tracks[1].notes[1].time, 2) && m.tracks[1].notes[0].time === 0, 'nothing after it is late', m.tracks[0].notes.map((n: any) => n.time))
    check(file!.R.filter(Boolean).length === 2 && file!.L.filter(Boolean).length === 2, 'grace notes, also on the key of their own note, as written', file!.why)
  }
  // a copy from an earlier Orfeo: is it the same music?
  {
    const other = readMidi(new Uint8Array(buf.slice(0))); other.tracks[0].notes[0].ticks += other.header.ppq
    const saved = readMidi(new Uint8Array(buf.slice(0))); saved.header.meta.push({ type: 'text', text: 'ORFEO_HANDS_APPROVED', ticks: 0 }); saved.tracks[0].name = 'Mine'
    check(sameMusic(new Uint8Array(buf.slice(0)), midiBytes(saved)) && !sameMusic(new Uint8Array(buf.slice(0)), midiBytes(other)), 'names and marks make no difference, a moved note does')
  }
  // an arranged song carries the notation on
  {
    const m = parseMidiBuffer(buf.slice(0), 'x.mid', 'x.mid') as any
    const kept = parseMidiBuffer(ab(arrangeBytes(new Uint8Array(buf.slice(0)), { mode: 'easier' }).bytes), 'y.mid', 'y.mid') as any
    check(JSON.stringify(kept?._written) === JSON.stringify(m._written), 'an arranged song keeps it for the bars left alone')
  }
  // the file's own finger numbers are the notes' own
  {
    const f = (...n: (number | string)[]) => `<notations><technical>${n.map(x => typeof x === 'string' && x.startsWith('<') ? x : `<fingering>${x}</fingering>`).join('')}</technical></notations>`
    const chord = (name: string, dur: number, extra: string) => note(name, dur, 1, 1, extra).replace('<note>', '<note><chord/>')
    const tie = (type: string) => `<tie type="${type}"/><notations><tied type="${type}"/></notations>`
    const bars = [
      note('C5', 4, 1, 1, f(1)) + note('D5', 4, 1, 1, f(2)) + note('E5', 4) + note('F5', 4, 1, 1, f('3-1')) + back(16) + note('C3', 16, 2, 2, f(5)),
      note('C5', 8, 1, 1, f(1)) + chord('E5', 8, f(3)) + chord('G5', 8, f(5)) + note('A5', 4, 1, 1, f(4, '<fingering substitution="yes">2</fingering>')) + note('G5', 4, 1, 1, tie('start') + f(3)) + back(16) + note('C3', 8, 2, 2, f(1)) + note('G2', 8, 2, 2, f(9)),
      note('G5', 8, 1, 1, tie('stop')) + note('G5', 8, 1, 1, f(2)) + back(16) + note('C3', 16, 2, 2, f(4)),
    ]
    const fingers = (m: any) => m.tracks.map((t: any) => t.notes.map((n: any) => `${n.midi}${n.finger ? '=' + n.finger : ''}`).sort().join(' '))
    const bytes = await convertForeignFileToMidiBuffer(xml(bars), 'musicxml'), { m, score } = open(bytes)
    const want = ['72=1 72=1 74=2 76 76=3 77=3 79=2 79=3 79=5 81=4', '43 48=1 48=4 48=5']
    check(fingers(m).join('|') === want.join('|'), 'every number on its note, the first of two; none where the file has none', fingers(m))
    const drawn = matchWritten(m._written, { notes: m.tracks.flatMap((t: any, i: number) => t.notes.map((n: any) => ({ midi: n.midi, time: n.time, dur: n.duration, hand: i ? 'L' : 'R', finger: n.finger }))), beatTimes: m._beatTimes, bars: score.bars.map(b => ({ start: b.start, num: b.num, den: b.den })) })
    check(drawn?.R[1]?.events[0].fingers?.join() === '1,3,5', 'and on the score as written', drawn?.R[1]?.events[0])
    const twice = open(await convertForeignFileToMidiBuffer(xml([bars[0], bars[2] + '<barline location="right"><repeat direction="backward"/></barline>']), 'musicxml')).m
    check(twice.tracks[0].notes.filter((n: any) => n.midi === 74 && n.finger === 2).length === 2, 'a repeat has them both times', fingers(twice))
    const organ = open(await convertForeignFileToMidiBuffer(new TextEncoder().encode(new TextDecoder().decode(xml(bars)).replace('<midi-program>1<', '<midi-program>20<')), 'musicxml')).m
    check(fingers(organ).join('|') === want.join('|'), 'an organ part too', fingers(organ))
    const violin = open(await convertForeignFileToMidiBuffer(new TextEncoder().encode(new TextDecoder().decode(xml(bars)).replace('<midi-program>1<', '<midi-program>41<')), 'musicxml')).m
    check(!violin.tracks.some((t: any) => t.notes.some((n: any) => n.finger)), 'not a violin part', fingers(violin))
    // a copy made before: yours stay, the file's fill the rest
    const old = readMidi(new Uint8Array(bytes.slice(0)))
    old.header.meta = old.header.meta.filter(x => !String(x.text).startsWith('ORFEO_FINGERS:') && !String(x.text).startsWith('ORFEO_IMPORT:'))
    old.header.meta.push({ type: 'text', text: 'ORFEO_IMPORT:2', ticks: 0 }, { type: 'text', text: 'ORFEO_FINGERS:1:5.3*0', ticks: 0 }, { type: 'text', text: 'ORFEO_FINGERS:0:4.9*0', ticks: 0 })
    const copy = midiBytes(old), marks = fingersForCopy(copy, new Uint8Array(bytes.slice(0)))
    attachFingers('C:\\Songs\\Old.mid', marks)
    const again = (b: Uint8Array) => fingers(parseMidiBuffer(ab(b), 'x', 'c:/songs/old.mid')).join('|')
    check(again(copy) === want.join('|').replace('72=1 72=1', '72=1 72=4'), 'an earlier copy: your number stays, the others come from the file', again(copy))
    old.header.meta.push({ type: 'text', text: FILE_FINGERS, ticks: 0 })
    check(again(midiBytes(old)) === fingers(parseMidiBuffer(ab(copy), 'x', 'other.mid')).join('|'), 'once saved, the file says it all: a number taken out stays out')
    const none = await convertForeignFileToMidiBuffer(names, 'musicxml')
    check(fingersForCopy(copy, new Uint8Array(none)).length === 0, 'nothing to add: nothing added')
  }
  // a MIDI file has none; another song's notation doesn't stick
  {
    const w = parseMidiBuffer(buf, 'x', 'x') as any
    const other = open(await convertForeignFileToMidiBuffer(names, 'musicxml'))
    check(matchWritten(w._written, { notes: other.notes, beatTimes: other.m._beatTimes, bars: other.score.bars })?.R.some(Boolean) !== true, 'notation of another song fits no bar')
  }
  // the player skips empty bars at the start
  {
    const bytes = await convertForeignFileToMidiBuffer(xml([
      ...[0, 1].map(() => `<note><rest measure="yes"/><duration>16</duration><voice>1</voice><staff>1</staff></note>`), note('D#4', 16) + back(16) + note('C3', 16, 2, 2), note('E4', 16) + back(16) + note('C3', 16, 2, 2)]), 'musicxml')
    const all = open(bytes), cut = open(trimSmfLead(bytes, 2 * 3840))
    check(all.score.bars[2].R[0].names?.join() === 'd#/4' && !!all.file!.R[2], 'empty bars first', all.file!.why)
    check(cut.score.bars[0].R[0].names?.join() === 'd#/4' && !!cut.file!.R[0] && !!cut.file!.R[1], 'and with those bars skipped', cut.file?.why)
  }
  // in the file: cut into pieces, any language, nothing half read
  {
    const w: WrittenScore = { v: 1, play: [0], len: [3840], bars: [{ n: 4, d: 4, k: 0 }], parts: Array.from({ length: 60 }, () => ({ name: 'Klavír ピアノ “x”: \\ "', bars: [{ c: 4, v: [[{ d: 1, n: [[60, 0, 0] as [number, number, number]] }]] }] })).map((p, i) => ({ ...p, name: p.name + 'ž'.repeat(i * 4) })) }
    const texts = writtenTexts(w)
    check(texts.length > 1 && texts.every(t => t.startsWith(SCORE_PREFIX) && /^[\x20-\x7e]*$/.test(t)), 'plain characters, in pieces', texts.length)
    const meta = [{ text: 'ORFEO_KEY:0:major' }, ...texts.map(text => ({ text }))]
    check(JSON.stringify(readWritten([...meta].reverse())) === JSON.stringify(w), 'read back whole, in any order')
    check(readWritten(meta.slice(0, -1)) === undefined, 'a piece missing: none at all')
    check(readWritten([{ text: SCORE_PREFIX + '0/1:{broken' }]) === undefined && readWritten([]) === undefined, 'broken or absent: none')
    attachWritten('C:\\Songs\\A.mid', w)
    check(attachedWritten('c:/songs/a.mid') === w && attachedWritten('c:/songs/b.mid') === undefined, 'read again from the original, by its converted file')
  }
  } finally { g.window = savedWindow; g.document = savedDocument }
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
