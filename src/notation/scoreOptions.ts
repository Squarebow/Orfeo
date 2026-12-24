// ── How the practice score is written and looks (Settings › Score) ──────────
// One set of choices, kept with the other settings (store: scoreOptions).

export type ScoreWriting = 'auto' | 'full' | 'simple'   // auto: Orfeo picks as written or simplified
export type ScoreChords = 'off' | 'main' | 'all'        // chord names above the treble staff
export type ScoreAccidentals = 'harmony' | 'sharps' | 'flats'   // notes outside the key (spelling.ts)
export type ScoreSyncopation = 'common' | 'beats'      // common syncopations as one note, or every beat shown
export type ScoreBarNumbers = 'line' | 'every' | 'off'

export type ScoreSource = 'file' | 'orfeo'              // a song that brings its own notation: as the file has it, or by these settings

export interface ScoreOptions {
  source: ScoreSource
  writing: ScoreWriting
  chords: ScoreChords
  triplets: boolean       // a beat in three written as a triplet
  swing: boolean          // a swung song written in straight eighths, with a note
  voices: boolean         // a held note under moving ones gets its own voice
  pedal: boolean          // sustain pedal marks under the bass staff
  fingering: boolean      // the player's finger numbers on the notes
  accidentals: ScoreAccidentals
  syncopation: ScoreSyncopation
  clefChanges: boolean    // a clef change where a hand moves high or low for a while
  barNumbers: ScoreBarNumbers
}

export const DEFAULT_SCORE_OPTIONS: ScoreOptions = { source: 'file', writing: 'auto', chords: 'main', triplets: true, swing: true, voices: true, pedal: true, fingering: false, accidentals: 'harmony', syncopation: 'common', clefChanges: true, barNumbers: 'line' }

/** Saved choices on top of the defaults, anything unknown dropped */
export function readScoreOptions(raw: unknown): ScoreOptions {
  const o = { ...DEFAULT_SCORE_OPTIONS }
  if (!raw || typeof raw !== 'object') return o
  const r = raw as Record<string, unknown>
  if (r.source === 'file' || r.source === 'orfeo') o.source = r.source
  if (r.writing === 'auto' || r.writing === 'full' || r.writing === 'simple') o.writing = r.writing
  if (r.chords === 'off' || r.chords === 'main' || r.chords === 'all') o.chords = r.chords
  if (r.accidentals === 'harmony' || r.accidentals === 'sharps' || r.accidentals === 'flats') o.accidentals = r.accidentals
  if (r.syncopation === 'common' || r.syncopation === 'beats') o.syncopation = r.syncopation
  if (r.barNumbers === 'line' || r.barNumbers === 'every' || r.barNumbers === 'off') o.barNumbers = r.barNumbers
  for (const k of ['triplets', 'swing', 'voices', 'pedal', 'fingering', 'clefChanges'] as const) if (typeof r[k] === 'boolean') o[k] = r[k] as boolean
  return o
}
