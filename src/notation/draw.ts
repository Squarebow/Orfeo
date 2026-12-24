import { Renderer, Stave, StaveNote, GhostNote, Voice, Formatter, Accidental, StaveConnector, Beam, StaveTie, Dot, Tuplet, PedalMarking, Stem, Annotation, type Note } from 'vexflow/bravura'
import type { Score, ScoreBar, ScoreEvent } from './score'
import { keySpecOf, spell, shownTime, SUGGESTED_FINGER } from './score'

// ── Drawing one line of the score (practice stage 8) ─────────────────────────
// A system: the right hand on a treble staff, the left on a bass staff, braced,
// a few bars wide. Clef and key signature (its sharps or flats) at the start of
// every line, the time signature on the first line and wherever it changes;
// triplets bracketed, a second voice (held notes under moving ones) with its
// stems down, the pedal under the bass staff, the chord names on one line
// above the treble staff (only the main harmony when they'd crowd). Every line
// of a page has the same room, measured from the highest and lowest notes of
// the whole song, so nothing collides and nothing moves when a line turns
// over. Notes are drawn by VexFlow (MIT); what to draw comes from score.ts.
// Each note's place is handed back, so the score can follow the song.

export interface Placed { time: number; x: number; hand: 'L' | 'R'; el: SVGElement | null }
export interface SystemLayout { height: number; bars: { n: number; x: number; w: number }[]; notes: Placed[] }
export interface PageLayout { upperTop: number; lowerTop: number; height: number; pedalLine: number; chordY: number }

// 48ths of a whole note → [VexFlow duration, dots]; in a triplet the written value
const DUR: Record<number, [string, number]> = { 48: ['w', 0], 36: ['h', 1], 24: ['h', 0], 18: ['q', 1], 12: ['q', 0], 9: ['8', 1], 6: ['8', 0], 3: ['16', 0] }
const TRIPLET_DUR: Record<number, string> = { 8: 'q', 4: '8' }
const STAFF = 40            // a staff's height: four spaces of 10
const STEP = 5              // one note step (line to space)
const ABOVE_STAFF = 40      // VexFlow puts a staff's top line this far below the y it's given

/** The clef that suits a hand's notes in these bars */
function clefFor(bars: ScoreBar[], hand: 'L' | 'R'): 'treble' | 'bass' {
  const keys = keysOf(bars, hand)
  if (!keys.length) return hand === 'R' ? 'treble' : 'bass'
  const sorted = [...keys].sort((a, b) => a - b), mid = sorted[sorted.length >> 1]
  if (hand === 'R') return mid < 55 ? 'bass' : 'treble'
  return mid > 64 ? 'treble' : 'bass'
}
const keysOf = (bars: ScoreBar[], hand: 'L' | 'R') => bars.flatMap(b => [...b[hand], ...(b[hand === 'R' ? 'R2' : 'L2'] ?? [])].flatMap(e => e.keys ?? []))

// a note's step on the staff (C4 = 35), and each clef's top and bottom lines
const dia = (m: number) => Math.floor(m / 12) * 7 + [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][m % 12]
const LINES = { treble: { top: dia(77), bottom: dia(64) }, bass: { top: dia(57), bottom: dia(43) } }

// text on the page, in points (VexFlow's): its printed size, but never too small to read
// on a page shown small; `up` turns points into page pixels
const up = (pt: number) => pt * 4 / 3
// (and never so big that the words push the music smaller still)
const chordSize = (textScale: number) => Math.min(24, Math.max(11, 8.5 / textScale))
const fingerSize = (textScale: number) => Math.min(18, Math.max(10, 7 / textScale))

const STEM = 35             // a stem's length, from its note
const CLEAR = 6             // air around the outermost thing
/** How far a hand reaches above and below its staff in these bars, in page pixels:
 *  its notes, their stems and the finger numbers standing on them. Note by note:
 *  the highest note is seldom the one with the most numbers */
function reach(bars: ScoreBar[], hand: 'L' | 'R', line: ScoreBar[], finger: number): { above: number; below: number } {
  const lineClef = clefFor(line, hand)
  let above = 0, below = 0
  for (const bar of bars) {
    const l = LINES[bar.clef?.[hand] ?? lineClef]
    const second = bar[hand === 'R' ? 'R2' : 'L2']
    for (const [events, voice] of [[bar[hand], 1], [second ?? [], 2]] as const) for (const ev of events) {
      if (!ev.keys) continue
      // steps from the staff's middle line, up is +
      const steps = ev.keys.map(k => (dia(k) - (l.top + l.bottom) / 2) * STEP)
      const hi = Math.max(...steps), lo = Math.min(...steps)
      const stemUp = second ? voice === 1 : hi + lo < 0
      // notes short enough for a beam follow their group's stems, whichever way it goes
      const beamed = !second && (ev.len <= 9 && Math.abs(hi + lo) < 40)
      let a = Math.max(hi + 5, stemUp || beamed ? hi + STEM : 0) - STAFF / 2
      let b = Math.max(-lo + 5, stemUp && !beamed ? 0 : -lo + STEM) - STAFF / 2
      // a chord's finger numbers stand in one row (drawSystem)
      const n = finger && ev.fingers?.some(Boolean) ? 1 : 0
      if (n && hand === 'R') a = Math.max(a, 8) + n * finger + 12   // a little air under the first number
      if (n && hand === 'L') b = Math.max(b, 8) + n * finger + 8
      if (ev.triplet !== undefined) { if (stemUp) a = Math.max(a, 0) + 14; else b = Math.max(b, 0) + 14 }
      above = Math.max(above, a); below = Math.max(below, b)
    }
  }
  return { above, below }
}

interface PageOpts { chords: boolean; pedal: boolean; fingering?: boolean; textScale?: number }
/** The room one line of the page needs: its own notes, numbers, chord names and pedal,
 *  and no more (20. 12., the user: the bass of the second line was cut off in Split) */
export function lineLayout(bars: ScoreBar[], opts: PageOpts): PageLayout {
  const textScale = opts.textScale ?? 1
  const finger = opts.fingering ? up(fingerSize(textScale)) : 0
  const over = Math.max(8, reach(bars, 'R', bars, finger).above) + CLEAR
  // between the staves: what hangs under the right hand and stands over the left in the same bar
  let between = 44
  for (const bar of bars) between = Math.max(between, reach([bar], 'R', bars, finger).below + reach([bar], 'L', bars, finger).above + CLEAR)
  const under = Math.max(8, reach(bars, 'L', bars, finger).below) + CLEAR
  const named = opts.chords && bars.some(b => b.chords?.length)
  const upperTop = (named ? up(chordSize(textScale)) : 0) + over
  const lowerTop = upperTop + STAFF + between
  const pedalRoom = opts.pedal ? 24 : 0
  return { upperTop, lowerTop, height: lowerTop + STAFF + under + pedalRoom, pedalLine: Math.ceil((under + 4) / 10), chordY: upperTop - over }
}

export interface Page {
  scale: number
  lines: PageLayout[]     // one per line of the song
  staffY: number[]        // where each place on the page has its upper staff
  height: number
}
/** The page: `rows` lines at a time, line j always in place j mod rows. Two lines stand
 *  as close as the pairs that ever meet there allow, so one line's low notes may use
 *  the room another's high notes don't */
function stack(score: Score, lines: [number, number][], opts: PageOpts, rows: number): Omit<Page, 'scale'> {
  const ls = lines.map(([a, b]) => lineLayout(score.bars.slice(a, b), opts))
  const head = (j: number) => ls[j].upperTop, tail = (j: number) => ls[j].height - ls[j].upperTop
  const most = (k: number, f: (j: number) => number) => Math.max(0, ...ls.map((_, j) => j).filter(j => j % rows === k).map(f))
  const staffY = [most(0, head)]
  for (let k = 1; k < rows; k++) staffY.push(staffY[k - 1] + most(k - 1, j => tail(j) + Math.max(0, ...[j + 1, j + 1 - rows].filter(i => i >= 0 && i < ls.length).map(head))))
  return { lines: ls, staffY, height: staffY[rows - 1] + most(rows - 1, tail) }
}

/** The page and its size on screen: the lines always fit in `height`, whole (the words
 *  keep a readable size, so the smaller the page the more room they take) */
export function fitPage(score: Score, lines: [number, number][], opts: Omit<PageOpts, 'textScale'>, height: number, rows: number, max = 1.25): Page {
  let scale = max, page = stack(score, lines, { ...opts, textScale: scale }, rows)
  for (let i = 0; i < 16; i++) {
    const fits = Math.min(max, height / page.height)
    if (fits >= scale) break
    scale = fits * 0.995
    page = stack(score, lines, { ...opts, textScale: scale }, rows)
  }
  return { ...page, scale: Math.min(scale, height / page.height) }
}

interface Made { hand: 'L' | 'R'; voice: 1 | 2; ev: ScoreEvent; note: Note }

/** A tie joins only the notes both chords have (a note let go or added in
 *  between isn't tied) */
function tie(ties: StaveTie[], a: { ev: ScoreEvent; note: Note }, b: { ev: ScoreEvent; note: Note }) {
  const ak = a.ev.keys ?? [], bk = b.ev.keys ?? []
  const first: number[] = [], lastIdx: number[] = []
  ak.forEach((k, i) => { const j = bk.indexOf(k); if (j >= 0) { first.push(i); lastIdx.push(j) } })
  if (first.length) ties.push(new StaveTie({ firstNote: a.note, lastNote: b.note, firstIndexes: first, lastIndexes: lastIdx }))
}

export function drawSystem(el: HTMLDivElement, bars: ScoreBar[], opts: {
  width: number; fifths: number; showTime: (bar: ScoreBar, i: number) => boolean
  tieIn: { R: boolean; L: boolean }; pedalIn: boolean; page: PageLayout
  chords: 'off' | 'main' | 'all'; pedal: boolean; fingering?: boolean
  barNumbers?: 'line' | 'every' | 'off'   // above the treble staff: at the start of each line (not bar 1), every bar, or none
  ink: string; dim: string; chordInk: string; font: string
  textScale?: number   // how much smaller the page is shown: chord names stay readable
}): SystemLayout {
  el.innerHTML = ''
  const { page } = opts
  const renderer = new Renderer(el, Renderer.Backends.SVG)
  renderer.resize(opts.width, page.height)
  const ctx = renderer.getContext()
  ctx.setFillStyle(opts.ink); ctx.setStrokeStyle(opts.ink)
  const keySpec = keySpecOf(opts.fifths)
  const lineClefs = { R: clefFor(bars, 'R'), L: clefFor(bars, 'L') }
  // each bar's clef (score.ts clefPlan); a change inside the line is drawn small, before the bar line
  const clefOf = (i: number, h: 'R' | 'L') => bars[i].clef?.[h] ?? lineClefs[h]
  const clefChange = (i: number, h: 'R' | 'L') => i > 0 && i < bars.length && clefOf(i, h) !== clefOf(i - 1, h)
  const left = 8, right = 4
  const usable = opts.width - left - right
  const hands = ['R', 'L'] as const

  // the first bar carries the clef and key: allow for it, then share out the rest
  const startExtra = 58 + Math.abs(opts.fifths) * 10
  const timeExtra = (i: number) => (opts.showTime(bars[i], i) ? 26 : 0) + (clefChange(i + 1, 'R') || clefChange(i + 1, 'L') ? 24 : 0)
  const weights = bars.map(b => Math.max(1, b.R.length, b.L.length, b.R2?.length ?? 0, b.L2?.length ?? 0) ** 0.6 + 1.2)
  const fixed = startExtra + bars.reduce((a, _, i) => a + timeExtra(i), 0)
  const per = (usable - fixed) / weights.reduce((a, b) => a + b, 0)
  const layout: SystemLayout = { height: page.height, bars: [], notes: [] }
  const last: Record<'R' | 'L', { note: Note; ev: ScoreEvent } | null> = { R: null, L: null }
  const allLow: { ev: ScoreEvent; note: Note }[] = []   // the left hand's first voice, for the pedal
  const chordSpots: { x: number; name: string; weight: number }[] = []

  let x = left
  bars.forEach((bar, i) => {
    const w = weights[i] * per + (i === 0 ? startExtra : 0) + timeExtra(i)
    const staves = { R: new Stave(x, page.upperTop - ABOVE_STAFF, w), L: new Stave(x, page.lowerTop - ABOVE_STAFF, w) }
    for (const h of hands) {
      if (i === 0) staves[h].addClef(clefOf(0, h)).addKeySignature(keySpec)
      // a change inside the line goes at the end of the bar before, as printed music has it
      if (clefChange(i + 1, h)) staves[h].addEndClef(clefOf(i + 1, h), 'small')
      if (opts.showTime(bar, i)) { const ts = shownTime(bar); staves[h].addTimeSignature(`${ts.num}/${ts.den}`) }
    }
    // the bar number, small, above the start of the bar
    const numbered = opts.barNumbers === 'every' ? bar.n > 1 : (opts.barNumbers ?? 'line') === 'line' ? i === 0 && bar.n > 1 : false
    if (numbered) staves.R.setMeasure(bar.n).setFont(opts.font, Math.min(14, Math.max(8, 6.5 / (opts.textScale ?? 1))), 'normal', 'italic')
    const startX = Math.max(...hands.map(h => staves[h].getNoteStartX()))
    for (const h of hands) { staves[h].setNoteStartX(startX); staves[h].setContext(ctx).draw() }
    if (i === 0) {
      new StaveConnector(staves.R, staves.L).setType('brace').setContext(ctx).draw()
      new StaveConnector(staves.R, staves.L).setType('singleLeft').setContext(ctx).draw()
    }
    new StaveConnector(staves.R, staves.L).setType('singleRight').setContext(ctx).draw()

    const voices: Voice[] = [], beams: Beam[] = [], ties: StaveTie[] = [], tuplets: Tuplet[] = []
    const made: Made[] = []
    const byStave: Record<'R' | 'L', Voice[]> = { R: [], L: [] }
    for (const hand of hands) {
      const clef = clefOf(i, hand)
      const second = bar[hand === 'R' ? 'R2' : 'L2']
      const layers: [ScoreEvent[], 1 | 2][] = second ? [[bar[hand], 1], [second, 2]] : [[bar[hand], 1]]
      for (const [events, v] of layers) {
        const stem = second ? (v === 1 ? Stem.UP : Stem.DOWN) : undefined
        const notes: Note[] = events.map(ev => {
          const [d, dots] = ev.triplet !== undefined ? [TRIPLET_DUR[ev.len] ?? '8', 0] : DUR[ev.len] ?? ['16', 0]
          let note: Note
          if (ev.ghost) note = new GhostNote({ duration: d, dots })
          else if (ev.keys) note = new StaveNote({ keys: ev.names ?? ev.keys.map(k => spell(k, opts.fifths)), duration: d, dots, clef, ...(stem !== undefined ? { stemDirection: stem } : { autoStem: true }) })
          else note = new StaveNote({ keys: [clef === 'treble' ? (v === 2 ? 'e/4' : 'b/4') : (v === 2 ? 'f/2' : 'd/3')], duration: d + 'r', dots, clef, alignCenter: ev.len === bar.units && bar.units !== 48 })
          if (dots && !ev.ghost) Dot.buildAndAttach([note as StaveNote], { all: true })
          // the fingering: above the right hand's notes, below the left's. A
          // chord's numbers stand side by side in one row, lowest key first
          // (21. 12., the user: stacked one above another they took so much room
          // that the whole score shrank). The player's own in bold; a chord
          // only Orfeo suggested, lighter, grey and in italics
          if (opts.fingering !== false && ev.fingers && !ev.ghost) {
            const size = fingerSize(opts.textScale ?? 1)
            const fs = ev.fingers.filter(Boolean) as number[]
            if (fs.length) {
              const suggested = fs.every(f => f > SUGGESTED_FINGER)
              const text = fs.map(f => String(f > SUGGESTED_FINGER ? f - SUGGESTED_FINGER : f)).join('')
              const mark = new Annotation(text)
                .setVerticalJustification(hand === 'R' ? Annotation.VerticalJustify.TOP : Annotation.VerticalJustify.BOTTOM)
              mark.setFont(opts.font, size, suggested ? 'normal' : 'bold', suggested ? 'italic' : 'normal')
              if (suggested) mark.setStyle({ fillStyle: '#5c5c66', strokeStyle: '#5c5c66' })
              ;(note as StaveNote).addModifier(mark, 0)
            }
          }
          made.push({ hand, voice: v, ev, note })
          return note
        })
        // triplet brackets: the events sharing a number
        const groups = new Map<number, Note[]>()
        events.forEach((ev, k) => { if (ev.triplet !== undefined) groups.set(ev.triplet, [...(groups.get(ev.triplet) ?? []), notes[k]]) })
        for (const g of groups.values()) tuplets.push(new Tuplet(g, { numNotes: 3, notesOccupied: 2, bracketed: true }))
        const voice = new Voice({ numBeats: bar.num, beatValue: bar.den }).setMode(Voice.Mode.SOFT).addTickables(notes)
        voices.push(voice); byStave[hand].push(voice)
        const real = notes.filter((n, k) => events[k].keys) as StaveNote[]
        beams.push(...Beam.generateBeams(real, { groups: Beam.getDefaultBeamGroups(`${bar.num}/${bar.den}`), ...(stem !== undefined ? { stemDirection: stem, maintainStemDirections: true } : {}) }))
        if (v === 1 && hand === 'L') events.forEach((ev, k) => { if (!ev.ghost) allLow.push({ ev, note: notes[k] }) })

        // ties, from the last bar (or line) and inside this one; the second voice keeps its own
        const mine = made.filter(m => m.hand === hand && m.voice === v)
        mine.forEach((m, k) => {
          const idx = (m.ev.keys ?? []).map((_, j) => j)
          if (k === 0 && m.ev.keys && v === 1) {
            if (last[hand]?.ev.tie) tie(ties, last[hand]!, m)
            else if (i === 0 && opts.tieIn[hand]) ties.push(new StaveTie({ lastNote: m.note, firstIndexes: idx, lastIndexes: idx }))   // from the line before
          }
          const next = mine[k + 1]
          if (m.ev.tie && next?.ev.keys) tie(ties, m, next)
        })
        if (v === 1) {
          const lastEv = mine[mine.length - 1]
          last[hand] = lastEv?.ev.keys ? { note: lastEv.note, ev: lastEv.ev } : null
          if (i === bars.length - 1 && lastEv?.ev.tie && lastEv.ev.keys) { const idx = lastEv.ev.keys.map((_, j) => j); ties.push(new StaveTie({ firstNote: lastEv.note, firstIndexes: idx, lastIndexes: idx })) }   // on to the next line
        }
      }
      Accidental.applyAccidentals(byStave[hand], keySpec)
    }
    const f = new Formatter()
    for (const h of hands) f.joinVoices(byStave[h])
    f.format(voices, Math.max(20, x + w - startX - 12))
    for (const h of hands) for (const v of byStave[h]) v.draw(ctx, staves[h])
    for (const b of beams) b.setContext(ctx).draw()
    for (const t of tuplets) t.setContext(ctx).draw()
    for (const t of ties) t.setContext(ctx).draw()
    // where each chord name goes: at the note (either hand) where it starts
    if (opts.chords !== 'off') for (const c of bar.chords ?? []) {
      if (opts.chords === 'main' && c.weight < 14) continue   // passing chords left out
      const at = [...made].filter(m => !m.ev.ghost && m.ev.pos <= c.pos).sort((a, b) => b.ev.pos - a.ev.pos)[0] ?? made[0]
      if (at) chordSpots.push({ x: c.pos === 0 ? Math.min(at.note.getAbsoluteX(), startX + 2) : at.note.getAbsoluteX(), name: c.name, weight: c.weight })
    }
    for (const m of made) if (m.ev.keys && !m.ev.ghost) layout.notes.push({ time: m.ev.time, x: m.note.getAbsoluteX() + 6, hand: m.hand, el: m.note.getSVGElement() ?? null })
    layout.bars.push({ n: bar.n, x, w })
    x += w
  })

  // chord names: one line close above this line's own highest notes; where two would touch, the
  // one that carries less (shorter, off the beat) gives way, so a crowded line
  // keeps the main harmony
  if (chordSpots.length) {
    ctx.save()
    ctx.setFont(opts.font, chordSize(opts.textScale ?? 1), 'bold')
    const spots = chordSpots.map(s => ({ ...s, w: ctx.measureText(s.name).width }))
    let crowded = true
    while (crowded) {
      crowded = false
      for (let k = 0; k + 1 < spots.length; k++) {
        if (spots[k + 1].x < spots[k].x + spots[k].w + 10) {
          spots.splice(spots[k].weight >= spots[k + 1].weight ? k + 1 : k, 1)
          crowded = true
          break
        }
      }
    }
    ctx.setFillStyle(opts.chordInk)
    spots.forEach((s, k) => { if (k === 0 || s.name !== spots[k - 1].name) ctx.fillText(s.name, s.x, page.chordY) })
    ctx.restore()
  }

  // the sustain pedal, carried on from the line before and over to the next
  if (opts.pedal && allLow.length) {
    const marks: StaveNote[] = []
    const list = allLow.filter(a => a.note instanceof StaveNote)
    const at = (t: number, after: boolean) => {
      const pick = after ? list.find(a => a.ev.time >= t - 0.05) ?? list[list.length - 1] : [...list].reverse().find(a => a.ev.time <= t + 0.05) ?? list[0]
      return pick.note as StaveNote
    }
    let down = opts.pedalIn && list.length ? list[0].note as StaveNote : null
    for (const p of bars.flatMap(b => b.pedal ?? []).sort((a, b) => a.time - b.time)) {
      if (p.down && !down) down = at(p.time, true)
      else if (!p.down && down) { const up = at(p.time, false); if (up !== down) marks.push(down, up); down = null }
    }
    if (down && list.length) { const end = list[list.length - 1].note as StaveNote; if (end !== down) marks.push(down, end) }
    if (marks.length) {
      // "Ped." where it starts, then a line with a notch at each change, the way
      // pianists read frequent pedalling; below the lowest notes, in the notes' colour
      const svgEl = el.querySelector('svg'), before = svgEl?.childElementCount ?? 0
      PedalMarking.createSustain(marks).setType('mixed').setLine(page.pedalLine)
        .setStyle({ fillStyle: opts.ink, strokeStyle: opts.ink }).setContext(ctx).draw()
      if (svgEl) for (const n of [...svgEl.children].slice(before)) {
        if (n.tagName === 'path') (n as SVGElement).style.stroke = opts.ink
        n.querySelectorAll('path').forEach(p => { p.style.stroke = opts.ink })
      }
    }
  }

  // staff lines and bar lines a step quieter than the notes
  const svg = el.querySelector('svg')
  if (svg) { svg.style.overflow = 'visible'; svg.querySelectorAll('.vf-stave path, .vf-stave rect, .vf-stavebarline path, .vf-stavebarline rect').forEach(p => { (p as SVGElement).style.stroke = opts.dim; (p as SVGElement).style.fill = opts.dim }) }
  return layout
}
