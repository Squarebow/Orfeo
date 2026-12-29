import { Renderer, Stave, StaveNote, GhostNote, Voice, Formatter, Accidental, StaveConnector, Beam, StaveTie, Dot, Tuplet, Stem, Annotation, Articulation, GraceNote, GraceNoteGroup, type Note } from 'vexflow/bravura'
import type { Score, ScoreBar, ScoreEvent } from './score'
import { keyAlters } from './spelling'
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
export interface PageLayout { upperTop: number; lowerTop: number; height: number; pedalY: number; chordY: number }

// 48ths of a whole note → [VexFlow duration, dots]; in a triplet the written value
const DUR: Record<number, [string, number]> = { 48: ['w', 0], 36: ['h', 1], 24: ['h', 0], 18: ['q', 1], 12: ['q', 0], 9: ['8', 1], 6: ['8', 0], 4.5: ['16', 1], 3: ['16', 0], 2.25: ['32', 1], 1.5: ['32', 0], 0.75: ['64', 0] }
const TRIPLET_DUR: Record<number, string> = { 8: 'q', 4: '8', 2: '16' }
// what the file marks on a note (written.ts) → VexFlow's sign
const SIGN: Record<string, string> = { staccato: 'a.', tenuto: 'a-', accent: 'a>', strongAccent: 'a^', fermata: 'a@a' }
const voicesOf = (b: ScoreBar, hand: 'L' | 'R') => hand === 'R' ? [b.R, b.R2, b.R3] : [b.L, b.L2, b.L3]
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
const keysOf = (bars: ScoreBar[], hand: 'L' | 'R') => bars.flatMap(b => voicesOf(b, hand).flatMap(v => v ?? []).flatMap(e => e.keys ?? []))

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
    for (const [events, voice] of [[bar[hand], 1], [second ?? [], 2], [(hand === 'R' ? bar.R3 : bar.L3) ?? [], 1]] as const) for (const ev of events) {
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
      // signs the file puts on it: on the head's side, a fermata always above
      if (ev.marks?.length) { const k = ev.marks.length * 11; if (stemUp && !beamed) b = Math.max(b, 0) + k; else a = Math.max(a, 0) + k; if (ev.marks.includes('fermata')) a = Math.max(a, 0) + 18 }
      if (ev.graces) { const g = ev.graces.flatMap(x => x.keys).map(x => (dia(x) - (l.top + l.bottom) / 2) * STEP); a = Math.max(a, Math.max(...g) + 26 - STAFF / 2); b = Math.max(b, -Math.min(...g) + 5 - STAFF / 2) }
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
  const pedalRoom = opts.pedal ? 28 : 0
  return { upperTop, lowerTop, height: lowerTop + STAFF + under + pedalRoom, pedalY: lowerTop + STAFF + under + pedalRoom - 6, chordY: upperTop - over }
}

// ── Bars all the same width (29. 12., the user: a bar's width follows the beat,
// not how many notes it holds). Every line keeps the same room for its clef and
// key, so the bar lines stand under each other down the page; how many bars a
// line takes is one number for the whole song, set by its fullest bars ────────
const LEFT = 8, RIGHT = 4
const startRoom = (fifths: number) => 58 + Math.abs(fifths) * 10
/** The room for clef and key at the start of every line: the most any line needs */
export const lineHead = (score: Score, lines: [number, number][]) => Math.max(startRoom(0), ...lines.map(([a]) => startRoom(score.bars[a]?.fifths ?? score.keyFifths)))
/** One bar's width when a line takes `perLine` of them */
export const barWidth = (width: number, head: number, perLine: number) => (width - LEFT - RIGHT - head) / perLine
/** About how much width a bar's notes need to be read easily, in page pixels */
export function barNeed(score: Score, i: number): number {
  const bar = score.bars[i], prev = score.bars[i - 1], next = score.bars[i + 1]
  const fifths = bar.fifths ?? score.keyFifths
  const at = new Map<number, number>()
  for (const hand of ['R', 'L'] as const) for (const v of voicesOf(bar, hand)) for (const e of v ?? []) {
    if (e.ghost) continue
    const signs = e.keys && (e.names ?? []).some(n => signFor(n, fifths)) ? 10 : 0
    at.set(e.pos, Math.max(at.get(e.pos) ?? 0, 17 + signs + (e.graces?.length ?? 0) * 12))
  }
  let need = 24
  for (const w of at.values()) need += w
  if (prev && (prev.fifths ?? score.keyFifths) !== fifths) need += 14 + Math.max(Math.abs(fifths), Math.abs(prev.fifths ?? score.keyFifths)) * 10
  if (prev && (prev.num !== bar.num || prev.den !== bar.den)) need += 26
  if (next?.clef && bar.clef && (next.clef.R !== bar.clef.R || next.clef.L !== bar.clef.L)) need += 24
  return need
}
/** Do the song's bars fit this width? Nine in ten with ease, the fullest one squeezed a little */
export function barsFit(needs: number[], width: number): boolean {
  if (!needs.length) return true
  const sorted = [...needs].sort((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) * 0.9)] <= width && sorted[sorted.length - 1] * 0.65 <= width
}

// ── The sustain pedal ────────────────────────────────────────────────────────
export interface PedalSpan { from: number; to: number; open: boolean; goesOn: boolean }
/** Where the pedal is down along a line, from its presses and releases. `spots`: where
 *  each moment of the line is drawn. A press or release close to a note belongs to that
 *  note; one between two notes stands between them. `open`: down since the line before;
 *  `goesOn`: still down when the line ends */
export function pedalSpans(events: { time: number; down: boolean }[], spots: { time: number; x: number }[], pedalIn: boolean): PedalSpan[] {
  if (!spots.length) return []
  const s: { time: number; x: number }[] = []
  for (const p of [...spots].sort((a, b) => a.time - b.time || a.x - b.x)) if (!s.length || (p.time > s[s.length - 1].time + 1e-6 && p.x > s[s.length - 1].x)) s.push(p)
  const first = s[0], end = s[s.length - 1]
  const xAt = (t: number) => {
    if (t <= first.time) return first.x
    if (t >= end.time) return end.x
    let i = 0
    while (s[i + 1].time <= t) i++
    const a = s[i], b = s[i + 1], near = Math.min(0.12, (b.time - a.time) / 3)
    if (t - a.time <= near) return a.x
    if (b.time - t <= near) return b.x
    return a.x + (b.x - a.x) * (t - a.time) / (b.time - a.time)
  }
  const out: PedalSpan[] = []
  let from: number | null = pedalIn ? first.x : null, open = pedalIn
  for (const e of [...events].sort((a, b) => a.time - b.time)) {
    if (e.down && from === null) { from = xAt(e.time); open = false }
    else if (!e.down && from !== null) { const to = xAt(e.time); if (to - from > 1) out.push({ from, to, open, goesOn: false }); from = null }
  }
  if (from !== null && end.x - from > 1) out.push({ from, to: end.x, open, goesOn: true })
  return out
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

interface Made { hand: 'L' | 'R'; voice: 1 | 2 | 3; ev: ScoreEvent; note: Note }

/** A tie joins only the notes both chords have (a note let go or added in
 *  between isn't tied) */
function tie(ties: StaveTie[], a: { ev: ScoreEvent; note: Note }, b: { ev: ScoreEvent; note: Note }) {
  const ak = a.ev.keys ?? [], bk = b.ev.keys ?? []
  const first: number[] = [], lastIdx: number[] = []
  ak.forEach((k, i) => { if (a.ev.tied && !a.ev.tied.includes(k)) return; const j = bk.indexOf(k); if (j >= 0) { first.push(i); lastIdx.push(j) } })
  if (first.length) ties.push(new StaveTie({ firstNote: a.note, lastNote: b.note, firstIndexes: first, lastIndexes: lastIdx }))
}

/** The sign a named note needs in this key ("f#/4" in C: #), or none */
function signFor(name: string, fifths: number): string | null {
  const head = name.split('/')[0], letter = 'cdefgab'.indexOf(head[0]), acc = head.slice(1)
  const alter = acc.startsWith('#') ? acc.length : -acc.length
  return alter === keyAlters(fifths)[letter] ? null : acc || 'n'
}

export function drawSystem(el: HTMLDivElement, bars: ScoreBar[], opts: {
  width: number; fifths: number; showTime: (bar: ScoreBar, i: number) => boolean
  tieIn: { R: number[]; L: number[] };   // the keys tied over from the line before
  pedalIn: boolean; page: PageLayout
  chords: 'off' | 'main' | 'all'; pedal: boolean; fingering?: boolean
  barNumbers?: 'line' | 'every' | 'off'   // above the treble staff: at the start of each line (not bar 1), every bar, or none
  ink: string; dim: string; chordInk: string; font: string
  head: number; barWidth: number   // the room for clef and key, and every bar's width (lineHead, barWidth)
  textScale?: number   // how much smaller the page is shown: chord names stay readable
}): SystemLayout {
  el.innerHTML = ''
  const { page } = opts
  const renderer = new Renderer(el, Renderer.Backends.SVG)
  renderer.resize(opts.width, page.height)
  const ctx = renderer.getContext()
  ctx.setFillStyle(opts.ink); ctx.setStrokeStyle(opts.ink)
  const lineClefs = { R: clefFor(bars, 'R'), L: clefFor(bars, 'L') }
  // each bar's clef (score.ts clefPlan); a change inside the line is drawn small, before the bar line
  const clefOf = (i: number, h: 'R' | 'L') => bars[i].clef?.[h] ?? lineClefs[h]
  const clefChange = (i: number, h: 'R' | 'L') => i > 0 && i < bars.length && clefOf(i, h) !== clefOf(i - 1, h)
  const hands = ['R', 'L'] as const

  const fifthsAt = (i: number) => bars[i].fifths ?? opts.fifths
  const keyChange = (i: number) => i > 0 && i < bars.length && fifthsAt(i) !== fifthsAt(i - 1)
  const layout: SystemLayout = { height: page.height, bars: [], notes: [] }
  const last: Record<'R' | 'L', { note: Note; ev: ScoreEvent }[]> = { R: [], L: [] }   // each voice's last note, for ties over the bar line
  const spots: { time: number; x: number }[] = []   // where each moment of the line stands, for the pedal
  const chordSpots: { x: number; name: string; weight: number }[] = []

  let x = LEFT
  bars.forEach((bar, i) => {
    const w = opts.barWidth + (i === 0 ? opts.head : 0)
    const staves = { R: new Stave(x, page.upperTop - ABOVE_STAFF, w), L: new Stave(x, page.lowerTop - ABOVE_STAFF, w) }
    for (const h of hands) {
      if (i === 0) staves[h].addClef(clefOf(0, h)).addKeySignature(keySpecOf(fifthsAt(0)))
      else if (keyChange(i)) staves[h].addKeySignature(keySpecOf(fifthsAt(i)), keySpecOf(fifthsAt(i - 1)))
      // a change inside the line goes at the end of the bar before, as printed music has it
      if (clefChange(i + 1, h)) staves[h].addEndClef(clefOf(i + 1, h), 'small')
      if (opts.showTime(bar, i)) { const ts = shownTime(bar); staves[h].addTimeSignature(`${ts.num}/${ts.den}`) }
    }
    // the bar number, small, above the start of the bar
    const numbered = opts.barNumbers === 'every' ? bar.n > 1 : (opts.barNumbers ?? 'line') === 'line' ? i === 0 && bar.n > 1 : false
    const startX = Math.max(...hands.map(h => staves[h].getNoteStartX()))
    for (const h of hands) { staves[h].setNoteStartX(startX); staves[h].setContext(ctx).draw() }
    if (numbered) {   // by hand: the library's own bar number throws a clef change in the same bar off its place
      ctx.save()
      ctx.setFont(opts.font, Math.min(14, Math.max(8, 6.5 / (opts.textScale ?? 1))), 'normal', 'italic')
      const n = String(bar.n)
      ctx.fillText(n, x - ctx.measureText(n).width / 2, staves.R.getYForTopText(0) + 3)
      ctx.restore()
    }
    if (i === 0) {
      new StaveConnector(staves.R, staves.L).setType('brace').setContext(ctx).draw()
    }

    const voices: Voice[] = [], beams: Beam[] = [], ties: StaveTie[] = [], tuplets: { t: Tuplet; notes: Note[]; own: boolean }[] = []
    const made: Made[] = []
    const byStave: Record<'R' | 'L', Voice[]> = { R: [], L: [] }
    for (const hand of hands) {
      const clef = clefOf(i, hand)
      const second = bar[hand === 'R' ? 'R2' : 'L2']
      const third = hand === 'R' ? bar.R3 : bar.L3
      const layers: [ScoreEvent[], 1 | 2 | 3][] = second ? [[bar[hand], 1], [second, 2]] : [[bar[hand], 1]]
      if (third) layers.push([third, 3])
      const ending: { note: Note; ev: ScoreEvent }[] = []
      for (const [events, v] of layers) {
        const stem = second ? (v === 2 ? Stem.DOWN : Stem.UP) : undefined
        const signs: { sign: Articulation; note: StaveNote }[] = []
        const notes: Note[] = events.map(ev => {
          // nothing in the whole bar: a whole rest, whatever the time
          const emptyBar = !ev.keys && !ev.ghost && ev.len === bar.units
          const [d, dots] = emptyBar ? ['w', 0] as [string, number] : ev.value ? [ev.value.d, ev.value.dots] : ev.triplet !== undefined ? [TRIPLET_DUR[ev.len] ?? '8', 0] : DUR[ev.len] ?? ['16', 0]
          let note: Note
          if (ev.ghost) note = new GhostNote({ duration: d, dots })
          else if (ev.keys) note = new StaveNote({ keys: ev.names ?? ev.keys.map(k => spell(k, fifthsAt(i))), duration: d, dots, clef, ...(stem !== undefined ? { stemDirection: stem } : { autoStem: true }) })
          else note = new StaveNote({ keys: [emptyBar && !second ? (clef === 'treble' ? 'd/5' : 'f/3') : clef === 'treble' ? (v === 2 ? 'e/4' : 'b/4') : (v === 2 ? 'f/2' : 'd/3')], duration: d + 'r', dots, clef, alignCenter: emptyBar && !ev.graces })
          if (!ev.ghost) for (let k = 0; k < dots; k++) Dot.buildAndAttach([note as StaveNote], { all: true })
          if (ev.graces && !ev.ghost) {
            const graces = ev.graces.map(g => new GraceNote({ keys: g.names ?? g.keys.map(k => spell(k, fifthsAt(i))), duration: g.value, clef, slash: g.slash && ev.graces!.length === 1, stemDirection: v === 2 ? Stem.DOWN : Stem.UP }))
            const group = new GraceNoteGroup(graces)
            // the grace notes' own sharps and flats, where the key hasn't them (or the bar changed them)
            graces.forEach((g, k) => (ev.graces![k].names ?? []).forEach((name, j) => { const sign = signFor(name, fifthsAt(i)); if (sign) g.addModifier(new Accidental(sign), j) }))
            if (graces.length > 1) group.beamNotes()
            ;(note as StaveNote).addModifier(group, 0)
          }
          if (ev.marks && ev.keys) for (const m of ev.marks) {
            const sign = new Articulation(SIGN[m]).setPosition(3)
            ;(note as StaveNote).addModifier(sign, 0)
            if (m !== 'fermata') signs.push({ sign, note: note as StaveNote })
          }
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
        for (const [id, g] of groups) {
          const own = events.find(ev => ev.triplet === id)!.tuplet
          tuplets.push({ t: new Tuplet(g, { numNotes: own?.n ?? 3, notesOccupied: own?.m ?? 2, bracketed: true, ratioed: false }), notes: g, own: !!own })
        }
        const voice = new Voice({ numBeats: bar.num, beatValue: bar.den }).setMode(Voice.Mode.SOFT).addTickables(notes)
        voices.push(voice); byStave[hand].push(voice)
        // rests and gaps too: a beam never runs over them, and each beat's notes stay together
        beams.push(...Beam.generateBeams(notes as StaveNote[], { groups: Beam.getDefaultBeamGroups(`${bar.num}/${bar.den}`), ...(stem !== undefined ? { stemDirection: stem, maintainStemDirections: true } : {}) }))
        // staccato, accents: on the head's side, now the beams have settled the stems (two voices: outside)
        for (const { sign, note } of signs) sign.setPosition((stem !== undefined ? stem === Stem.UP : note.getStemDirection() === Stem.DOWN) ? 3 : 4)

        // ties, from the last bar (or line) and inside this one; the second voice keeps its own
        const mine = made.filter(m => m.hand === hand && m.voice === v)
        mine.forEach((m, k) => {
          const idx = (m.ev.keys ?? []).map((_, j) => j)
          if (k === 0 && m.ev.keys) {
            for (const l of last[hand]) if (l.ev.tie) tie(ties, l, m)
            const from = i === 0 ? idx.filter(j => opts.tieIn[hand].includes(m.ev.keys![j])) : []
            if (from.length) ties.push(new StaveTie({ lastNote: m.note, firstIndexes: from, lastIndexes: from }))   // from the line before
          }
          const next = mine[k + 1]
          if (m.ev.tie && next?.ev.keys) tie(ties, m, next)
        })
        {
          const lastEv = mine[mine.length - 1]
          if (lastEv?.ev.keys) ending.push({ note: lastEv.note, ev: lastEv.ev })
          if (i === bars.length - 1 && lastEv?.ev.tie && lastEv.ev.keys) { const idx = lastEv.ev.keys.map((_, j) => j).filter(j => !lastEv.ev.tied || lastEv.ev.tied.includes(lastEv.ev.keys![j])); ties.push(new StaveTie({ firstNote: lastEv.note, firstIndexes: idx, lastIndexes: idx })) }   // on to the next line
        }
      }
      last[hand] = ending
      Accidental.applyAccidentals(byStave[hand], keySpecOf(fifthsAt(i)))
    }
    const f = new Formatter()
    for (const h of hands) f.joinVoices(byStave[h])
    // up to the bar line, or a clef change standing before it
    f.format(voices, Math.max(20, Math.min(x + w, ...hands.map(h => staves[h].getNoteEndX())) - startX - 12))
    for (const h of hands) for (const v of byStave[h]) v.draw(ctx, staves[h])
    for (const b of beams) b.setContext(ctx).draw()
    // as printed: a beamed group from the file shows only its number
    for (const { t, notes, own } of tuplets) { if (own) t.setBracketed(notes.some(n => !n.hasBeam())); t.setContext(ctx).draw() }
    for (const t of ties) t.setContext(ctx).draw()
    // where each chord name goes: at the note (either hand) where it starts
    if (opts.chords !== 'off') for (const c of bar.chords ?? []) {
      if (opts.chords === 'main' && c.weight < 14) continue   // passing chords left out
      const at = [...made].filter(m => !m.ev.ghost && m.ev.pos <= c.pos).sort((a, b) => b.ev.pos - a.ev.pos)[0] ?? made[0]
      if (at) chordSpots.push({ x: c.pos === 0 ? Math.min(at.note.getAbsoluteX(), startX + 2) : at.note.getAbsoluteX(), name: c.name, weight: c.weight })
    }
    for (const m of made) if (m.ev.keys && !m.ev.ghost) layout.notes.push({ time: m.ev.time, x: m.note.getAbsoluteX() + 6, hand: m.hand, el: m.note.getSVGElement() ?? null })
    // (a whole bar's rest is drawn in its middle, not where it sounds)
    const placed = made.filter(m => m.ev.keys || m.ev.len !== bar.units).map(m => ({ time: m.ev.time, x: m.note.getAbsoluteX() }))
    if (!placed.some(p => p.time <= bar.start + 0.01)) placed.push({ time: bar.start, x: startX + 4 })
    spots.push(...placed)
    if (i === bars.length - 1) spots.push({ time: bar.end, x: x + w - 6 })
    layout.bars.push({ n: bar.n, x, w })
    x += w
  })

  // staff lines and bar lines, a step quieter than the notes: each drawn once and
  // on whole pixels of the screen, so all are equally thin and grey (29. 12., the
  // user: lines lighter and darker, thicker and thinner from row to row)
  const svg = el.querySelector('svg')
  if (svg) {
    svg.style.overflow = 'visible'
    svg.querySelectorAll('.vf-stave > path, .vf-stavebarline').forEach(n => n.remove())
    const box = el.getBoundingClientRect(), k = opts.textScale ?? 1, dpr = window.devicePixelRatio || 1
    const thick = Math.max(1, Math.round(dpr)) / dpr / k
    const snap = (v: number, origin: number) => (Math.round((origin + (v - thick / 2) * k) * dpr) / dpr - origin) / k
    const line = (lx: number, ly: number, w: number, h: number) => {
      const n = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
      for (const [name, v] of Object.entries({ x: lx, y: ly, width: w, height: h })) n.setAttribute(name, String(v))
      n.setAttribute('fill', opts.dim); n.setAttribute('stroke', 'none')
      svg.prepend(n)
    }
    const x0 = snap(LEFT, box.left), x1 = snap(x, box.left) + thick
    const top = snap(page.upperTop, box.top), bottom = snap(page.lowerTop + STAFF, box.top) + thick
    for (const staff of [page.upperTop, page.lowerTop]) for (let n = 0; n < 5; n++) line(x0, snap(staff + n * 10, box.top), x1 - x0, thick)
    for (const at of [LEFT, ...layout.bars.map(b => b.x + b.w)]) line(snap(at, box.left), top, thick, bottom - top)
  }

  // chord names: one line close above this line's own highest notes; where two would touch, the
  // one that carries less (shorter, off the beat) gives way, so a crowded line
  // keeps the main harmony
  if (chordSpots.length) {
    ctx.save()
    ctx.setFont(opts.font, chordSize(opts.textScale ?? 1), 'bold')
    const names = chordSpots.map(s => ({ ...s, w: ctx.measureText(s.name).width }))
    let crowded = true
    while (crowded) {
      crowded = false
      for (let k = 0; k + 1 < names.length; k++) {
        if (names[k + 1].x < names[k].x + names[k].w + 10) {
          names.splice(names[k].weight >= names[k + 1].weight ? k + 1 : k, 1)
          crowded = true
          break
        }
      }
    }
    ctx.setFillStyle(opts.chordInk)
    names.forEach((s, k) => { if (k === 0 || s.name !== names[k - 1].name) ctx.fillText(s.name, s.x, page.chordY) })
    ctx.restore()
  }

  // the sustain pedal, carried on from the line before and over to the next: "Ped."
  // where it starts, then a line with a notch at each change, the way pianists read
  // frequent pedalling; below the lowest notes, in the notes' colour
  const pedals = opts.pedal ? pedalSpans(bars.flatMap(b => b.pedal ?? []), spots, opts.pedalIn) : []
  if (pedals.length) {
    const y = page.pedalY, up = 10
    ctx.save()
    ctx.setLineWidth(1.2)
    ctx.setFont('Bravura', 22)
    const PED = '\uE650', pedW = ctx.measureText(PED).width + 5
    const path = (...pts: [number, number][]) => { ctx.beginPath(); pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke() }
    let textEnd = -Infinity, lastEnd = -Infinity
    for (const [k, p] of pedals.entries()) {
      const next = pedals[k + 1]
      const changed = p.from - lastEnd < 12                    // lifted and pressed again at once: a notch
      const changes = !!next && next.from - p.to < 12
      let x0 = changed ? lastEnd + 5 : p.from
      if (!changed && !p.open) {
        if (p.from >= textEnd) { ctx.fillText(PED, p.from, y); x0 = textEnd = p.from + pedW }
        else path([x0, y - up], [x0, y])                       // no room for the word: a hook
      }
      const end = changes ? next.from : p.to
      if (changed) path([lastEnd, y - up], [x0, y])
      if (end - 5 > x0) path([x0, y], [changes ? end - 5 : end, y])
      if (changes) path([Math.max(x0, end - 5), y], [end, y - up])
      else if (!p.goesOn && end > x0) path([end, y], [end, y - up])
      lastEnd = end
    }
    ctx.restore()
  }
  return layout
}
