// ── Playing a MusicXML score the way it's written ────────────────────────────
// Three things the import library (1.9.0) gets wrong for playback, corrected on
// its importer and its score before the MIDI is made (foreignFormatImport.ts):
// - notes printed small are skipped, and what follows them slides forward;
// - a bar with more in it than its time signature is cut to the signature, and
//   the next bar starts on top of it;
// - a loudness mark over a rest waits for the next note of that staff, so the
//   other hand plays on at the old level; hairpins change nothing; and after one
//   sf or fp every note stays that loud until the next mark.
// The importer isn't public: it's caught as it starts, like the other fixes.

const QUARTER = 960
const DEFAULT_LEVEL = 5   // f, what the library plays before any mark
const STEP = 16           // velocity between two neighbouring marks (p to mp)
const PLAIN = 7           // up to fff; above it the library numbers sf, fp and their like
const AFTER: Record<number, number> = { 15: 2, 16: 1, 17: 2, 24: 5, 25: 2 }   // sfp, sfpp, fp, pf, sfzp: the level they leave behind
interface Mark { bar: number; pos: number; staff: number; level: number }
interface Hairpin { bar: number; pos: number; endBar: number; endPos: number; up: boolean }
interface Loudness { marks: Mark[]; hairpins: Hairpin[]; open: Map<string, Hairpin> }

export function fixPlayback(at: any, isKeyboard: (program: number) => boolean): void {
  const base = at.importer?.ScoreImporter?.prototype
  if (!base?.init || base._orfeoPlayback) return
  base._orfeoPlayback = true
  const init = base.init
  base.init = function (this: any, ...args: unknown[]) {
    const proto = Object.getPrototypeOf(this)
    const parseNote = proto?._parseNote, parseDirection = proto?._parseDirection, parseMeasure = proto?._parsePartMeasure
    if (typeof parseMeasure === 'function' && !parseMeasure.orfeo) {
      const fixed: any = function (this: any, element: any, masterBar: any, ...rest: unknown[]) {
        parseMeasure.call(this, element, masterBar, ...rest)
        masterBar._orfeoLength = Math.max(masterBar._orfeoLength ?? 0, this._musicXmlDivisionsToAlphaTabTicks(measureLength(element)))
      }
      fixed.orfeo = true
      proto._parsePartMeasure = fixed
    }
    if (typeof parseNote === 'function' && !parseNote.orfeo) {
      // MuseScore saves small notes (a run, an ossia, an upbeat) as cue notes. In a
      // keyboard part they're the player's own; elsewhere a cue is another
      // instrument's line, there to read along, and stays silent.
      const fixed: any = function (this: any, element: any, masterBar: any, track: any) {
        const nodes: any[] = element.childNodes ?? [], cue = nodes.findIndex(c => c.localName === 'cue')
        if (cue >= 0 && isKeyboard(track?.playbackInfo?.program ?? -1)) nodes.splice(cue, 1)
        return parseNote.call(this, element, masterBar, track)
      }
      fixed.orfeo = true
      proto._parseNote = fixed
    }
    if (typeof parseDirection === 'function' && !parseDirection.orfeo) {
      const fixed: any = function (this: any, element: any, masterBar: any, track: any) {
        try { readLoudness(this, element, masterBar, track) } catch (e) { console.warn('[import] a loudness mark could not be read', e) }
        return parseDirection.call(this, element, masterBar, track)
      }
      fixed.orfeo = true
      proto._parseDirection = fixed
    }
    return init.apply(this, args)
  }
}

/** How far a bar's notes reach, in the file's own units: its voices are written one after another, with steps back between them */
function measureLength(measure: any): number {
  let at = 0, end = 0
  for (const c of measure.childElements()) {
    if (c.localName !== 'note' && c.localName !== 'backup' && c.localName !== 'forward') continue
    const kids = c.childElements(), has = (name: string) => kids.some((k: any) => k.localName === name)
    if (c.localName === 'note' && (has('chord') || has('grace'))) continue
    const d = Number.parseFloat(kids.find((k: any) => k.localName === 'duration')?.innerText ?? '0') || 0
    at = c.localName === 'backup' ? Math.max(0, at - d) : at + d
    if (c.localName === 'note' && !has('rest')) end = Math.max(end, at)
  }
  return end
}

function readLoudness(importer: any, element: any, masterBar: any, track: any): void {
  const kids = element.childElements()
  const text = (name: string) => kids.find((c: any) => c.localName === name)?.innerText
  const divisions = Number.parseFloat(text('offset') ?? '0') || 0
  const pos = Math.max(0, importer._musicalPosition + importer._musicXmlDivisionsToAlphaTabTicks(divisions)), bar = masterBar.index
  const staff = text('staff') ? Number.parseInt(text('staff'), 10) - 1 : importer._lastBeat?.voice.bar.staff.index ?? 0
  const l: Loudness = track._orfeoLoudness ??= { marks: [], hairpins: [], open: new Map() }
  for (const type of kids) if (type.localName === 'direction-type') for (const c of type.childElements()) {
    if (c.localName === 'dynamics') {
      const level = importer._parseDynamics(c)
      // the eight plain levels, ppp to fff; sf, fp and the like stay on their own note
      if (typeof level === 'number' && level >= 0 && level <= PLAIN) l.marks.push({ bar, pos, staff, level })
    } else if (c.localName === 'wedge') {
      const key = `${staff}:${c.getAttribute('number', '1')}`, kind = c.getAttribute('type', ''), open = l.open.get(key)
      if (kind === 'crescendo' || kind === 'diminuendo') l.open.set(key, { bar, pos, endBar: bar, endPos: pos, up: kind === 'crescendo' })
      else if (kind === 'stop' && open) { l.open.delete(key); l.hairpins.push({ ...open, endBar: bar, endPos: pos }) }
    }
  }
}

/** Bars holding more than their time signature get the time they need. Call before anything reads bar starts. */
export function keepLongBars(score: any): void {
  let start = 0
  for (const mb of score.masterBars) {
    const written = mb.calculateDuration()
    const need = mb._orfeoLength ?? 0
    // whole 16ths only: less than that is rounding in the file
    const length = need - written >= QUARTER / 4 - 1 ? Math.round(need / (QUARTER / 4)) * (QUARTER / 4) : written
    if (length !== written) mb.calculateDuration = () => length
    mb.start = start
    start += length
  }
}

// Grace notes are all written at one place, their main note's. A long run of them (a
// cadenza) takes real time from that note, so a hairpin over it grows through the run.
const LONG_RUN = 4
function into(beats: any[], b: any): number {
  let first = b.index
  while (first > 0 && beats[first - 1].graceType) first--
  let main = b.index
  while (main < beats.length && beats[main].graceType) main++
  const run = main - first
  if (run < LONG_RUN || !beats[main]) return 0
  return beats[main].displayDuration * (b.graceType ? (b.index - first) / run : 1) * 0.75
}

/** The written marks and hairpins on every note of their part, both hands. Call before staves are split. */
export function applyLoudness(score: any): void {
  for (const track of score.tracks) {
    const l: Loudness = track._orfeoLoudness ?? { marks: [], hairpins: [], open: new Map() }
    const special = track.staves.some((s: any) => s.bars.some((b: any) => b.voices.some((v: any) => v.beats.some((x: any) => x.dynamics > PLAIN))))
    if (!special && !l.marks.length && !l.hairpins.length) continue
    const time = (bar: number, pos: number) => (score.masterBars[bar]?.start ?? 0) + pos
    for (const staff of track.staves) {
      // marks over the notes themselves count too, and of two at one place the staff's own
      const marks = l.marks.map(m => ({ t: time(m.bar, m.pos), v: m.level * STEP, own: m.staff === staff.index }))
      for (const s of track.staves) for (const bar of s.bars) for (const voice of bar.voices) for (const b of voice.beats) {
        const t = time(bar.index, b.displayStart), v = b.dynamics * STEP
        if (!b.showDynamics) continue
        if (b.dynamics > PLAIN) {
          if (AFTER[b.dynamics] !== undefined) marks.push({ t: t + b.displayDuration, v: AFTER[b.dynamics] * STEP, own: s === staff })
          continue
        }
        const before = l.marks.filter(m => m.staff === s.index && time(m.bar, m.pos) <= t).at(-1)
        if (before?.level !== b.dynamics) marks.push({ t, v, own: s === staff })
      }
      marks.sort((a, b) => a.t - b.t || +a.own - +b.own)
      // points the level goes through: `from` just before t, `to` at t
      const steps: { t: number; v: number; ramp?: { end: number; to: number } }[] = marks.map(m => ({ t: m.t, v: m.v }))
      const levelAt = (t: number) => {
        let v = DEFAULT_LEVEL * STEP
        for (const s of steps) {
          if (s.t > t) break
          v = s.ramp && t < s.ramp.end ? s.v + (s.ramp.to - s.v) * (t - s.t) / (s.ramp.end - s.t) : s.ramp ? s.ramp.to : s.v
        }
        return v
      }
      const pins = l.hairpins.map(h => ({ t: time(h.bar, h.pos), end: time(h.endBar, h.endPos), up: h.up })).filter(h => h.end > h.t).sort((a, b) => a.t - b.t)
      for (const h of pins) {
        const from = levelAt(h.t), inside = marks.find(m => m.t > h.t && m.t <= h.end + QUARTER)
        const end = Math.min(h.end, inside?.t ?? h.end)
        // to the mark it leads to; with none (or one the other way) one step louder or softer
        const to = inside && (h.up ? inside.v > from : inside.v < from) ? inside.v : Math.max(0, Math.min(7 * STEP, from + (h.up ? STEP : -STEP)))
        steps.push({ t: h.t, v: from, ramp: { end, to } })
        steps.sort((a, b) => a.t - b.t || +!!a.ramp - +!!b.ramp)
      }
      for (const bar of staff.bars) for (const voice of bar.voices) for (const b of voice.beats) {
        if (b.dynamics > PLAIN && b.showDynamics) continue   // the sf itself
        if (b.dynamics > PLAIN) { b.dynamics = DEFAULT_LEVEL; for (const n of b.notes) n.dynamics = DEFAULT_LEVEL }
        const level = levelAt(time(bar.index, b.displayStart) + into(voice.beats, b))
        for (const n of b.notes) n._orfeoLevel = level - b.dynamics * STEP
      }
    }
  }
}

/** The generator's loudness for a note, moved to the level `applyLoudness` gave it (accents kept). */
export function useLoudness(at: any): void {
  const g = at.midi?.MidiFileGenerator
  if (typeof g?._getNoteVelocity !== 'function' || g._getNoteVelocity.orfeo) return
  const own = g._getNoteVelocity
  const fixed: any = (note: any) => {
    const v = own.call(g, note)
    return note._orfeoLevel === undefined ? v : Math.max(1, Math.min(127, Math.round(v + note._orfeoLevel)))
  }
  fixed.orfeo = true
  g._getNoteVelocity = fixed
}
