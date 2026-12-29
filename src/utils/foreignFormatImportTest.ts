import { Midi } from '@tonejs/midi'
import { convertForeignFileToMidiBuffer } from './foreignFormatImport'
import { assignHandsByTrack, type HandTrack, type HandInput } from './handAssignment'

// ── A minimal MusicXML fixture builder ───────────────────────────────────────
// `staffCount` staves under one piano/organ part, one whole note per staff a
// couple of octaves apart so avg-pitch-gap/collision-rate are never in doubt.
function gmProgramXml(program: number): string {
  // MusicXML <midi-program> is 1-based.
  return `<midi-program>${program + 1}</midi-program>`
}

function part(id: string, name: string, channel: number, program: number, staffCount: number, octaves: number[]): string {
  const clefs = Array.from({ length: staffCount }, (_, i) =>
    `<clef number="${i + 1}"><sign>${i === 0 ? 'G' : 'F'}</sign><line>${i === 0 ? 2 : 4}</line></clef>`).join('')
  const notes: string[] = []
  for (let i = 0; i < staffCount; i++) {
    if (i > 0) notes.push(`<backup><duration>4</duration></backup>`)
    notes.push(
      `<note><pitch><step>C</step><octave>${octaves[i]}</octave></pitch><duration>4</duration>` +
      `<voice>${i + 1}</voice><type>whole</type><staff>${i + 1}</staff></note>`
    )
  }
  return `<part id="${id}">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        ${staffCount > 1 ? `<staves>${staffCount}</staves>` : ''}
        ${clefs}
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      ${notes.join('\n')}
    </measure>
  </part>`
}

function scoreXml(parts: { id: string; name: string; channel: number; program: number }[], partBodies: string[]): Uint8Array {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <part-list>
    ${parts.map(p => `<score-part id="${p.id}">
      <part-name>${p.name}</part-name>
      <score-instrument id="${p.id}-I1"><instrument-name>${p.name}</instrument-name></score-instrument>
      <midi-instrument id="${p.id}-I1"><midi-channel>${p.channel}</midi-channel>${gmProgramXml(p.program)}</midi-instrument>
    </score-part>`).join('\n')}
  </part-list>
  ${partBodies.join('\n')}
</score-partwise>`
  return new TextEncoder().encode(xml)
}

function multiStaffFixture(staffCount: number, program: number, octaves: number[]): Uint8Array {
  const p = { id: 'P1', name: 'Keys', channel: 1, program }
  return scoreXml([p], [part(p.id, p.name, p.channel, p.program, staffCount, octaves)])
}

// Two separate grand-staff pianos, each on its own MIDI channel, as a duet
// score would notate them — not two staves of one part.
function twoPianosFixture(): Uint8Array {
  const p1 = { id: 'P1', name: 'Piano 1', channel: 1, program: 0 }
  const p2 = { id: 'P2', name: 'Piano 2', channel: 2, program: 0 }
  return scoreXml([p1, p2], [
    part(p1.id, p1.name, p1.channel, p1.program, 2, [5, 3]),
    part(p2.id, p2.name, p2.channel, p2.program, 2, [6, 2]),
  ])
}

// Build the HandTrack[] midiParser.ts would hand to assignHandsByTrack(): one
// entry per note-carrying MIDI track, grouped by nothing else.
function toHandTracks(midi: Midi): HandTrack<HandInput>[] {
  return midi.tracks.filter(t => t.notes.length > 0).map(t => ({
    name: t.name ?? '',
    channel: t.channel ?? -1,
    group: 'piano',
    notes: t.notes.map(n => ({ midi: n.midi, time: n.time, duration: n.duration })),
  }))
}

export async function runForeignFormatImportTest(): Promise<number> {
  console.group('[ForeignFormatImport] grand-staff hand-split self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // runAllTests.ts's headless harness stubs a minimal `window`/`document` for
  // modules that merely check `typeof window !== 'undefined'` (see
  // installTestEnvironment() there). alphaTab's own environment detection
  // goes further — seeing a `window` at all, it assumes a real browser DOM
  // (Element, canvas, …) is available and crashes on the stub. None of that
  // affects what's under test here (alphaTab is only ever used import-only,
  // rendering disabled), so the stub is removed for the duration of this
  // test and restored after — a test-local workaround, not a harness change.
  const g = globalThis as any
  const savedWindow = g.window
  const savedDocument = g.document
  delete g.window
  delete g.document

  try {

    // ── Case A: grand-staff piano (2 staves) — the reported bug's exact shape.
    // Before the fix, alphaTab merges both staves onto one track AND one
    // channel; after it, each staff is its own track sharing the original
    // channel — the same convention MuseScore's own MIDI export uses — so
    // findStavePairs() (handAssignment.ts) trusts it outright, upper staff
    // right hand, lower left, never second-guessed.
    {
      const buf = await convertForeignFileToMidiBuffer(multiStaffFixture(2, 0, [5, 3]), 'musicxml')
      const midi = new Midi(buf)
      const real = midi.tracks.filter(t => t.notes.length > 0)
      check(real.length === 2, `expected 2 note-carrying tracks for a grand-staff piano, got ${real.length}`)
      check(new Set(real.map(t => t.channel)).size === 1, 'expected both staves to share one channel')
      const treble = real.find(t => t.notes[0].midi > 60)
      const bass = real.find(t => t.notes[0].midi <= 60)
      check(!!treble && !!bass, 'expected one treble-range and one bass-range track')

      const assignments = assignHandsByTrack(toHandTracks(midi))
      check(assignments.every(a => a.confidence === 1), 'expected the staff pair to be trusted outright (confidence 1)')
      check(assignments.every(a => a.hand === (a.note.midi > 60 ? 'R' : 'L')),
        'findStavePairs() mislabeled a hand')
    }

    // ── Case B: 3-staff organ (2 manuals + pedal) — same channel-sharing
    // split, but findStavePairs() only ever pairs an exact two — a group of
    // three on one channel is left for the per-track fallback, same as a
    // native MIDI export of the same organ part would get. Checked here only
    // for the track/channel shape the split is responsible for, not the
    // fallback's hand choices (handAssignment.ts's own concern). ──────────
    {
      const buf = await convertForeignFileToMidiBuffer(multiStaffFixture(3, 20, [5, 4, 2]), 'musicxml')
      const midi = new Midi(buf)
      const real = midi.tracks.filter(t => t.notes.length > 0)
      check(real.length === 3, `expected 3 note-carrying tracks for a 3-staff organ, got ${real.length}`)
      check(new Set(real.map(t => t.channel)).size === 1, 'expected all three staves to share one channel')
      check(assignHandsByTrack(toHandTracks(midi)).length === 3, 'every staff note should still get a hand')
    }

    // ── Case C: regression — a single-staff keyboard part must NOT be split. ──
    {
      const buf = await convertForeignFileToMidiBuffer(multiStaffFixture(1, 0, [5]), 'musicxml')
      const midi = new Midi(buf)
      const real = midi.tracks.filter(t => t.notes.length > 0)
      check(real.length === 1, `single-staff part should stay as one track, got ${real.length}`)
    }

    // ── Case D: regression — a single-staff non-keyboard instrument (e.g. a
    // violin) must not be touched either. ─────────────────────────────────────
    {
      const buf = await convertForeignFileToMidiBuffer(multiStaffFixture(1, 40, [5]), 'musicxml')
      const midi = new Midi(buf)
      const real = midi.tracks.filter(t => t.notes.length > 0)
      check(real.length === 1, `single-staff non-keyboard part should stay as one track, got ${real.length}`)
    }

    // ── Case E: two separate grand-staff pianos (a duet) — each part's own
    // channel keeps its split independent of the other's; findStavePairs()
    // must pair each piano with itself, never pooling the two instruments
    // together. ────────────────────────────────────────────────────────────
    {
      const buf = await convertForeignFileToMidiBuffer(twoPianosFixture(), 'musicxml')
      const midi = new Midi(buf)
      const real = midi.tracks.filter(t => t.notes.length > 0)
      check(real.length === 4, `expected 4 note-carrying tracks for two duet pianos, got ${real.length}`)
      check(new Set(real.map(t => t.channel)).size === 2, 'expected each piano to keep its own channel')

      const assignments = assignHandsByTrack(toHandTracks(midi))
      check(assignments.every(a => a.confidence === 1), 'expected both pianos to be trusted outright (confidence 1)')
      check(assignments.every(a => a.hand === (a.note.midi > 60 ? 'R' : 'L')),
        'a note ended up on the wrong hand — the two pianos may have been pooled together')
    }

    // ── Case F: names and origin. alphaTab writes no names; the converter puts
    // each part's name back and marks where the file came from. ──────────────
    {
      const midi = new Midi(await convertForeignFileToMidiBuffer(twoPianosFixture(), 'musicxml'))
      const names = midi.tracks.filter(t => t.notes.length > 0).map(t => t.name)
      check(names.filter(n => n === 'Piano 1').length === 2 && names.filter(n => n === 'Piano 2').length === 2, `part names kept on every staff, got ${JSON.stringify(names)}`)
      check((midi.header.meta as any[]).some(m => m.text === 'ORFEO_SOURCE:musicxml'), 'the file says it was converted from MusicXML')
    }

    // ── Case G: a piano written as two tracks the Guitar Pro way ("Piano
    // Melody" / "Piano Bass", each its own channel) becomes one piano with two
    // staves; from MusicXML the same two parts stay two instruments. ─────────
    {
      const mel = { id: 'P1', name: 'Piano Melody', channel: 1, program: 0 }
      const bass = { id: 'P2', name: 'Piano Bass', channel: 2, program: 0 }
      const xml = scoreXml([mel, bass], [part(mel.id, mel.name, 1, 0, 1, [5]), part(bass.id, bass.name, 2, 0, 1, [3])])
      const gp = new Midi(await convertForeignFileToMidiBuffer(xml, 'guitarpro')).tracks.filter(t => t.notes.length > 0)
      check(gp.length === 2 && gp[0].channel === gp[1].channel, 'Guitar Pro: melody and bass tracks share one channel')
      const a = assignHandsByTrack(toHandTracks(new Midi(await convertForeignFileToMidiBuffer(xml, 'guitarpro'))))
      check(a.every(x => x.confidence === 1 && x.hand === (x.note.midi > 60 ? 'R' : 'L')), 'Guitar Pro: read as a piano\'s two staves, melody right, bass left')
      const mx = new Midi(await convertForeignFileToMidiBuffer(xml, 'musicxml')).tracks.filter(t => t.notes.length > 0)
      check(mx.length === 2 && mx[0].channel !== mx[1].channel, 'MusicXML: two parts keep two channels')
    }

    // ── Case H: every instrument its own channel, drums apart, never past 15 ──
    {
      const parts = Array.from({ length: 8 }, (_, i) => ({ id: `P${i + 1}`, name: `Part ${i + 1}`, channel: 1, program: 40 + i }))
      const midi = new Midi(await convertForeignFileToMidiBuffer(scoreXml(parts, parts.map(p => part(p.id, p.name, 1, p.program, 1, [5]))), 'musicxml'))
      const real = midi.tracks.filter(t => t.notes.length > 0)
      check(real.length === 8 && new Set(real.map(t => t.channel)).size === 8 && real.every(t => t.channel >= 0 && t.channel <= 15 && t.channel !== 9),
        `8 instruments on 8 channels of their own, got ${JSON.stringify(real.map(t => t.channel))}`)
    }

    // ── Case I: small notes, a bar longer than its time signature, loudness ─────
    {
      const n = (step: string, oct: number, dur: number, staff: number, more = '') => `<note>${more}<pitch><step>${step}</step><octave>${oct}</octave></pitch>${more.includes('grace') ? '' : `<duration>${dur}</duration>`}<voice>${staff}</voice><type>${dur === 4 ? 'whole' : dur === 2 ? 'half' : 'quarter'}</type><staff>${staff}</staff></note>`
      const rest = (dur: number, staff: number) => `<note><rest/><duration>${dur}</duration><voice>${staff}</voice><staff>${staff}</staff></note>`
      const mark = (what: string, staff = 1) => `<direction><direction-type>${what}</direction-type><staff>${staff}</staff></direction>`
      const back = (d: number) => `<backup><duration>${d}</duration></backup>`
      const four = (staff: number, oct: number) => ['C', 'D', 'E', 'F'].map(x => n(x, oct, 1, staff)).join('')
      const score = (program: number) => {
        const p = { id: 'P1', name: 'Keys', channel: 1, program }
        return scoreXml([p], [`<part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>
          ${mark('<dynamics><p/></dynamics>')}${rest(4, 1)}${back(4)}${four(2, 3)}</measure>
          <measure number="2">${rest(1, 1)}${n('G', 5, 4, 1)}${back(5)}${n('G', 2, 1, 2, '<cue/>')}${four(2, 3)}</measure>
          <measure number="3">${mark('<wedge type="crescendo" number="1"/>')}${four(1, 5)}${mark('<wedge type="stop" number="1"/>')}${back(4)}${four(2, 3)}</measure>
          <measure number="4">${mark('<dynamics><f/></dynamics>')}${four(1, 5)}${back(4)}${four(2, 3)}</measure></part>`])
      }
      const midi = new Midi(await convertForeignFileToMidiBuffer(score(0), 'musicxml'))
      const all = midi.tracks.flatMap(t => t.notes.map(x => ({ midi: x.midi, q: x.ticks / midi.header.ppq, v: Math.round(x.velocity * 127) }))).sort((a, b) => a.q - b.q)
      const at = (m: number, q: number) => all.find(x => x.midi === m && Math.abs(x.q - q) < 0.01)
      check(all.filter(x => x.q < 4).length === 4 && all.filter(x => x.q < 4).every(x => x.v === 47), `a mark over the right hand's rest counts for the left at once, got ${JSON.stringify(all.filter(x => x.q < 4).map(x => x.v))}`)
      check(!!at(43, 4) && !!at(48, 5) && !!at(53, 8), 'a small note is played, and what follows stays in its place')
      check(!!at(72, 9) && !!at(48, 9), 'a bar of five beats under 4/4 keeps all five: the next starts after it')
      check(JSON.stringify(midi.header.timeSignatures.map(s => [s.ticks / midi.header.ppq, s.timeSignature.join('/')])) === '[[0,"4/4"],[4,"5/4"],[9,"4/4"]]', `its bar line is where it's written, got ${JSON.stringify(midi.header.timeSignatures)}`)
      const grow = [72, 74, 76, 77].map((m, i) => at(m, 9 + i)?.v ?? 0)
      check(grow[0] === 47 && grow[1] > grow[0] && grow[2] > grow[1] && grow[3] > grow[2] && grow[3] < 95 && at(72, 13)?.v === 95, `a crescendo grows from p to f, got ${JSON.stringify(grow)}`)
      check([48, 50, 52, 53].every((m, i) => at(m, 9 + i)?.v === grow[i]), 'both hands grow together')
      const sf = (m: string) => { const p = { id: 'P1', name: 'Keys', channel: 1, program: 0 }; return scoreXml([p], [`<part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${mark('<dynamics><mp/></dynamics>')}${n('C', 5, 1, 1)}${mark(`<dynamics><${m}/></dynamics>`)}${['D', 'E', 'F'].map(x => n(x, 5, 1, 1)).join('')}</measure></part>`]) }
      const heard = async (m: string) => new Midi(await convertForeignFileToMidiBuffer(sf(m), 'musicxml')).tracks.flatMap(t => t.notes.map(x => Math.round(x.velocity * 127)))
      check(JSON.stringify(await heard('sf')) === '[63,111,63,63]', `sf is one note, then back, got ${JSON.stringify(await heard('sf'))}`)
      check(JSON.stringify(await heard('fp')) === '[63,95,47,47]', `fp: one loud note, then soft, got ${JSON.stringify(await heard('fp'))}`)
      const violin = new Midi(await convertForeignFileToMidiBuffer(score(40), 'musicxml'))
      check(!violin.tracks.some(t => t.notes.some(x => x.midi === 43)), "another instrument's cue notes stay silent")
    }

  } finally {
    g.window = savedWindow
    g.document = savedDocument
  }

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
