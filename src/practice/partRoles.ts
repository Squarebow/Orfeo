// ── The arranger, stage A1: what each part of a song does ───────────────────
// Read from what a part plays, never from its name or its sound: a karaoke
// file puts every part on a piano sound with no names (Fairytale of New York:
// eleven piano tracks that are a bass, a guitar strum, an accordion, two
// singers, a whistle, a fiddle and the piano itself). The arranger (build plan,
// update 5. 12.) builds the lesson in the order of these jobs: the melody on
// top of the right hand, the bass at the bottom of the left, chords between,
// strums thinned to the chord changes, lines and colour only where there's room.
//
// Jobs:
//   melody  the tune (the singer's line): one note at a time, singing range,
//           long phrases; with lyrics in the file, the part that sings them.
//           One per song. A line that plays while the melody rests (a whistle
//           in the instrumental break, the other singer of a duet) says so in
//           `rests`: the arranger takes the tune from it there, passage by
//           passage (5. 12.: Fairytale of New York's whistle plays 86 % of its
//           time while the singer is silent; the second voice and the choir sing
//           over him, 11 % and 5 %).
//   bass    single low notes (or low octaves)
//   chords  harmony: chords that change
//   strum   the same chord struck over and over (guitar, accordion rhythm)
//   line    a tune that isn't the melody: counter-melody, fills, a solo
//   colour  a few notes now and then
//   drums   the drum channel
// Pure: no store, no files.

export type PartRole = 'melody' | 'bass' | 'chords' | 'strum' | 'line' | 'colour' | 'drums'

export interface RoleNote { midi: number; time: number; duration: number }
export interface RoleTrack { index: number; isDrum?: boolean; program?: number; notes: RoleNote[] }

export interface PartStats {
  notes: number
  /** share of moments with one note */
  single: number
  /** notes per moment */
  size: number
  /** median and 10th / 90th percentile key */
  median: number; low: number; high: number
  /** share of the song's 2-second windows the part plays in */
  active: number
  /** share of chord moments striking the same keys as the chord moment before */
  repeat: number
  /** notes per second while playing */
  rate: number
  /** share of steps of at most a major third, between one note and the next (single lines) */
  stepwise: number
  /** how long notes are held against the time to the next one (median; 1 = legato) */
  hold: number
  /** how uneven the rhythm is: spread of the time between notes against its median */
  uneven: number
  /** share of notes repeating the key 4 or 8 notes earlier (an arpeggio or riff going round) */
  loop: number
  /** share of the 2-second windows between its first and last note it rests in (breathing) */
  breathes: number
  /** share of the file's sung syllables that start with one of this part's notes (null: no lyrics) */
  sings: number | null
  /** share of this part's moments that start on a sung syllable (null: no lyrics).
   *  Both are needed: a busy strum lands on most syllables by chance, but most
   *  of its strokes fall between them */
  onWords: number | null
}

export interface PartReading {
  track: number; role: PartRole; why: string; stats: PartStats
  /** lines only: share of its 2-second windows where the melody is silent */
  rests?: number
}

// ── Limits (first reading, 5. 12.; to be measured on the whole library) ──
/** notes starting this close together are one moment (struck together) */
const TOGETHER = 0.03
const WINDOW = 2
/** fewer notes than this, or playing in less of the song than COLOUR_ACTIVE: colour */
export const COLOUR_NOTES = 50
export const COLOUR_ACTIVE = 0.12
/** a single line: this share of its moments one note */
export const SINGLE_LINE = 0.85
/** a bass sits below this key (C3 = 48) at its median, its top below C4 */
export const BASS_MEDIAN = 48
/** the range a sung melody's median sits in (G3 … G5) */
export const SING_LOW = 55, SING_HIGH = 79
/** a strum repeats the chord before on this share of its chords */
export const STRUM_REPEAT = 0.5
/** a part sings the lyrics when this share of the syllables starts on its notes */
export const SINGS_MIN = 0.45
/** … and this share of its own notes starts on a syllable */
export const ON_WORDS_MIN = 0.5
/** a line that plays this share of its time while the melody rests leads there */
export const LEADS_IN_RESTS = 0.5
const SYLLABLE_NEAR = 0.08

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))]

export function partStats(notes: RoleNote[], duration: number, lyricTimes?: number[]): PartStats {
  const ns = [...notes].sort((a, b) => a.time - b.time || a.midi - b.midi)
  const keys = ns.map(n => n.midi).sort((a, b) => a - b)
  const moments: RoleNote[][] = []
  for (let i = 0; i < ns.length;) {
    let j = i; while (j < ns.length && ns[j].time - ns[i].time <= TOGETHER) j++
    moments.push(ns.slice(i, j)); i = j
  }
  const windows = Math.max(1, Math.ceil(duration / WINDOW))
  const busy = new Set(ns.map(n => Math.floor(n.time / WINDOW)))
  let chords = 0, same = 0, prev = ''
  for (const m of moments) {
    if (m.length < 2) continue
    const set = [...new Set(m.map(n => n.midi))].sort((a, b) => a - b).join(',')
    chords++; if (set === prev) same++; prev = set
  }
  let steps = 0, near = 0
  for (let i = 1; i < moments.length; i++) {
    if (moments[i].length !== 1 || moments[i - 1].length !== 1) continue
    steps++; if (Math.abs(moments[i][0].midi - moments[i - 1][0].midi) <= 4) near++
  }
  const starts1 = moments.map(m => m[0].time)
  const iois = starts1.slice(1).map((t, i) => t - starts1[i]).filter(d => d > 0).sort((a, b) => a - b)
  const ioiMed = iois.length ? quantile(iois, 0.5) : 0
  const holds = moments.slice(0, -1).map((m, i) => { const gap = starts1[i + 1] - starts1[i]; return gap > 0 ? Math.min(2, Math.max(...m.map(n => n.duration)) / gap) : 1 }).sort((a, b) => a - b)
  const tops = moments.map(m => Math.max(...m.map(n => n.midi)))
  let loops = 0
  for (let i = 8; i < tops.length; i++) if (tops[i] === tops[i - 4] || tops[i] === tops[i - 8]) loops++
  const first = ns.length ? Math.floor(ns[0].time / WINDOW) : 0, last = ns.length ? Math.floor(ns[ns.length - 1].time / WINDOW) : 0
  let sings: number | null = null, onWords: number | null = null
  if (lyricTimes && lyricTimes.length >= 20) {
    const starts = moments.map(m => m[0].time)
    let k = 0, hit = 0
    for (const t of lyricTimes) {
      while (k < starts.length && starts[k] < t - SYLLABLE_NEAR) k++
      if (k < starts.length && Math.abs(starts[k] - t) <= SYLLABLE_NEAR) hit++
    }
    sings = hit / lyricTimes.length
    let w = 0, on = 0
    for (const t of starts) {
      while (w < lyricTimes.length && lyricTimes[w] < t - SYLLABLE_NEAR) w++
      if (w < lyricTimes.length && Math.abs(lyricTimes[w] - t) <= SYLLABLE_NEAR) on++
    }
    onWords = starts.length ? on / starts.length : 0
  }
  return {
    notes: ns.length,
    single: moments.length ? moments.filter(m => m.length === 1).length / moments.length : 0,
    size: moments.length ? ns.length / moments.length : 0,
    median: keys.length ? quantile(keys, 0.5) : 0, low: keys.length ? quantile(keys, 0.1) : 0, high: keys.length ? quantile(keys, 0.9) : 0,
    active: busy.size / windows,
    repeat: chords ? same / chords : 0,
    rate: busy.size ? ns.length / (busy.size * WINDOW) : 0,
    stepwise: steps ? near / steps : 0,
    sings, onWords,
    hold: holds.length ? quantile(holds, 0.5) : 0,
    uneven: ioiMed > 0 ? (quantile(iois, 0.9) - quantile(iois, 0.1)) / ioiMed : 0,
    loop: tops.length > 8 ? loops / (tops.length - 8) : 0,
    breathes: last > first ? 1 - busy.size / (last - first + 1) : 0,
  }
}

/** Each part's job. `duration`: the song's length in seconds; `lyricTimes`:
 *  when the file's sung syllables start (seconds), if it has lyrics. */
export function readParts(tracks: RoleTrack[], o: { duration: number; lyricTimes?: number[] }): PartReading[] {
  const out: PartReading[] = []
  const lines: PartReading[] = []
  for (const t of tracks) {
    // only the piano's 88 keys count: karaoke files mark cue points with notes on key 0
    const notes = t.isDrum ? t.notes : t.notes.filter(n => n.midi >= 21 && n.midi <= 108)
    if (!notes.length) continue
    const stats = partStats(notes, o.duration, o.lyricTimes)
    const r = (role: PartRole, why: string): PartReading => ({ track: t.index, role, why, stats })
    if (t.isDrum) { out.push(r('drums', 'the drum channel')); continue }
    if (stats.notes < COLOUR_NOTES || stats.active < COLOUR_ACTIVE) { out.push(r('colour', `${stats.notes} notes, playing in ${Math.round(stats.active * 100)} % of the song`)); continue }
    const low = stats.median < BASS_MEDIAN && stats.high < 60
    if (stats.single >= SINGLE_LINE) {
      if (low) { out.push(r('bass', 'single low notes')); continue }
      const line = r('line', 'a single line')
      out.push(line); lines.push(line); continue
    }
    // low octaves (a bass doubled an octave up) are still the bass
    if (low && stats.size <= 1.6) { out.push(r('bass', 'low notes, now and then in octaves')); continue }
    if (stats.repeat >= STRUM_REPEAT) { out.push(r('strum', `the same chord struck again ${Math.round(stats.repeat * 100)} % of the time`)); continue }
    out.push(r('chords', 'chords that change'))
  }
  const melody = pickMelody(lines, o.lyricTimes)
  if (melody) {
    const tune = windowsOf(tracks.find(t => t.index === melody.track)!.notes)
    for (const l of lines) {
      if (l === melody) continue
      const w = windowsOf(tracks.find(t => t.index === l.track)!.notes)
      l.rests = [...w].filter(x => !tune.has(x)).length / Math.max(1, w.size)
      l.why = l.rests >= LEADS_IN_RESTS
        ? `a tune of its own, ${Math.round(l.rests * 100)} % of it while the melody rests`
        : `a line beside the melody (${Math.round(l.rests * 100)} % of it alone)`
    }
  }
  return out
}

const windowsOf = (notes: RoleNote[]) => new Set(notes.map(n => Math.floor(n.time / WINDOW)))

/** How much a line sounds like the tune: plays through most of the song, moves
 *  by step, one note at a time, sits higher, isn't busy, doesn't go round the
 *  same few keys (a riff or an arpeggio) and doesn't keep stopping. Weighed on
 *  the library's songs with lyrics, where the part that sings them is known
 *  (scripts/arranger-audit/fit.ts, 5. 12.: weighed on half of 4,562 songs, it
 *  finds the sung part blind in 91.8 % of the other half; playing the most of
 *  the song alone found 87.5 %). */
export function tuneScore(s: PartStats): number {
  return 6.4 * s.active + 10.1 * s.stepwise + 22.9 * s.single + 0.055 * s.median
    - 0.35 * s.rate - 2.5 * s.loop - 3.2 * s.breathes - 0.09 * s.hold - 0.02 * s.uneven
}

/** Of the single lines, the melody: with lyrics, the line that sings them;
 *  without, the line in singing range that sounds most like a tune (tuneScore) */
function pickMelody(lines: PartReading[], lyricTimes?: number[]): PartReading | null {
  if (!lines.length) return null
  const mark = (l: PartReading, why: string) => { l.role = 'melody'; l.why = why; return l }
  if (lyricTimes && lyricTimes.length >= 20) {
    const both = (l: PartReading) => (l.stats.sings ?? 0) * (l.stats.onWords ?? 0)
    const singer = [...lines].sort((a, b) => both(b) - both(a))[0]
    if ((singer.stats.sings ?? 0) >= SINGS_MIN && (singer.stats.onWords ?? 0) >= ON_WORDS_MIN) return mark(singer, `sings ${Math.round((singer.stats.sings ?? 0) * 100)} % of the lyrics`)
  }
  const singable = lines.filter(l => l.stats.median >= SING_LOW && l.stats.median <= SING_HIGH)
  if (!singable.length) return null
  return mark(singable.sort((a, b) => tuneScore(b.stats) - tuneScore(a.stats))[0], 'the single line in singing range that sounds most like a tune')
}
