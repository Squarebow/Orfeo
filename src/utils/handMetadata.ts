import type { Hand, ParsedTrack } from '../types'
import { handReaderTag } from './handAssignment'

// ── Hand-tag persistence: internal sidecar + portable export hint ────────────
//
// Two separate mechanisms, not one:
//
// 1. Internal sidecar — `hand`/`handConfidence` live directly on ParsedNote
//    (see types/index.ts). That's the authoritative source of truth for as
//    long as the file stays open in Orfeo. Nothing in this module touches it
//    beyond restoring it from a hint on load.
//
// 2. Portable export hint — for when a file leaves Orfeo. Plain SMF has no
//    clef meta-event (clef is a notation concept; MIDI has no slot for it),
//    so there is no "real" way to write hand/clef into a standard MIDI file.
//    What follows are two breadcrumbs any other tool safely ignores:
//
//    a. Track name suffix " RH" / " LH" — for a track that is
//       homogeneously one hand (the "split into two tracks" output). Matches
//       the convention notation software already uses.
//    b. `ORFEO_HAND_MAP:<trackIndex>:<RLE>` type-0x01 text meta-event, ticks
//       0 — for a track that mixes both hands note-by-note (the "keep one
//       track, hand-colored" output). Same convention as the existing
//       `ORFEO_TRACK_NAME:N:name` hint in electron/main.ts — a harmless
//       header text event other DAWs skip, that Orfeo recognises on reimport.
//
// IMPORTANT: neither of these is real MIDI clef data per spec, and must never
// be called "clef metadata" in UI copy or docs. Clef and hand aren't perfectly
// equivalent either (cross-staff notation exists in real scores) — treating
// clef ≈ f(hand) here is a deliberate, acknowledged simplification for
// Orfeo's purposes, not a claim of notational accuracy.
//
// Confidence is never exported: it's a re-derivable diagnostic about how
// forced the engine's decision was, not authoritative once a human has
// accepted a split, and standard MIDI has no honest slot for it anyway.
//
// That said, a restored note's confidence must never be reported as a real
// number — RESTORED_CONFIDENCE marks "trusted from a prior accept, not
// re-scored this session" so the UI can say that honestly instead of
// silently showing "0 low-confidence passages," which reads as "the engine
// was certain everywhere" when it was never asked the question at all. This
// was a real bug: the same split-preview panel showed real confidence flags
// on a fresh file and zero flags on that same file reopened after one save
// — not flaky, just two different (and differently labeled) code paths.

// ── Track-name hint (whole-track hand) ────────────────────────────────────────
// Written in full since 5. 12. ("Piano Left Hand"); files saved before then
// say "Piano LH" / "Piano RH" and are still read
const HAND_SUFFIX: Record<Hand, string> = { L: ' Left Hand', R: ' Right Hand' }
const HAND_SUFFIX_RE = /(^|\s+)(LH|RH|Left Hand|Right Hand)\s*$/i

export function stripHandSuffix(name: string): string {
  return name.replace(HAND_SUFFIX_RE, '').trim()
}

export function nameHandFromSuffix(name: string): Hand | null {
  const m = name.match(HAND_SUFFIX_RE)
  if (!m) return null
  return m[2].toUpperCase().startsWith('L') ? 'L' : 'R'
}

/** "Piano" + L → "Piano Left Hand"; a name that was only a hand ("Left Hand", "") becomes "Piano Left Hand" */
export function withHandSuffix(baseName: string, hand: Hand): string {
  return `${stripHandSuffix(baseName) || 'Piano'}${HAND_SUFFIX[hand]}`
}

// ── Run-length encoding for a mixed-hand track's per-note hand sequence ──────
// Order must match the track's note order as parseMidiBuffer() emits it
// (file/tick order) on both the encode and decode side, or the map is
// meaningless — restoreHandTagsFromHints() guards this with a length check.
export function encodeHandRLE(hands: Hand[]): string {
  if (hands.length === 0) return ''
  let out = ''
  let run = 1
  for (let i = 1; i <= hands.length; i++) {
    if (i < hands.length && hands[i] === hands[i - 1]) { run++; continue }
    out += `${hands[i - 1]}${run}`
    run = 1
  }
  return out
}

export function decodeHandRLE(rle: string): Hand[] {
  const hands: Hand[] = []
  const re = /([LR])(\d+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(rle))) {
    const hand = m[1] as Hand
    const count = parseInt(m[2], 10)
    for (let i = 0; i < count; i++) hands.push(hand)
  }
  return hands
}

// ── Run-length encoding for the parallel handSource channel — same scheme
// as encodeHandRLE ('C'/'M' instead of 'L'/'R'), same order requirement.
// A note absent from a decoded source list (older export, no source data)
// is treated as 'computed' by every caller — 'manual' is only ever explicit. ──
export function encodeSourceRLE(sources: ('computed' | 'manual')[]): string {
  if (sources.length === 0) return ''
  let out = ''
  let run = 1
  for (let i = 1; i <= sources.length; i++) {
    if (i < sources.length && sources[i] === sources[i - 1]) { run++; continue }
    out += `${sources[i - 1] === 'manual' ? 'M' : 'C'}${run}`
    run = 1
  }
  return out
}

export function decodeSourceRLE(rle: string): ('computed' | 'manual')[] {
  const sources: ('computed' | 'manual')[] = []
  const re = /([CM])(\d+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(rle))) {
    const source = m[1] === 'M' ? 'manual' : 'computed'
    const count = parseInt(m[2], 10)
    for (let i = 0; i < count; i++) sources.push(source)
  }
  return sources
}

// Sentinel `handConfidence` for a hint-restored note — deliberately outside
// the real 0..1 range so it can never be mistaken for an actual score.
// isLowConfidence() (handPreview.ts) and any other confidence consumer must
// treat this as "unknown," not "high."
export const RESTORED_CONFIDENCE = -1

const HAND_MAP_PREFIX = 'ORFEO_HAND_MAP:'

// Bump whenever handAssignment.ts's cost function changes meaningfully, OR
// whenever which tracks feed it changes (e.g. the HAND_ASSIGN_GROUPS fix in
// keyboardGroups.ts — same guard, the actual algorithm call is untouched but
// its input note-pool changed). A hint written by an older (or version-less,
// pre-this-field) engine gets treated as absent on reimport and recomputed
// fresh — otherwise a file saved before a fix would carry the old, wrong
// tags forever, since the whole point of the hint is to *skip* recomputing.
// Cheap to recompute (same single track, no merge), so there's no reason not to.
export const HAND_ENGINE_VERSION = 14
// …followed by the trained hand model's name when it reads too ("13mrun2"):
// hands the model saved are read again without it, and the other way round.
// An older Orfeo reads the number and ignores the rest.
export const handVersion = (): string => `${HAND_ENGINE_VERSION}${handReaderTag()}`

export interface TextMeta {
  type: 'text'
  text: string
  ticks: number
}

// sourceRle is optional — appended as a 4th colon-separated segment only
// when at least one note is 'manual' (omitting it for an all-'computed'
// track keeps the common case's hint exactly as short as before this field
// existed). Absent on decode means "treat every note as computed", same as
// an older pre-handSource export. ───────────────────────────────────────────
export function encodeHandMapMeta(trackIndex: number, hands: Hand[], sources?: ('computed' | 'manual')[]): TextMeta {
  const sourceSeg = sources && sources.some(s => s === 'manual') ? `:${encodeSourceRLE(sources)}` : ''
  return { type: 'text', text: `${HAND_MAP_PREFIX}${handVersion()}:${trackIndex}:${encodeHandRLE(hands)}${sourceSeg}`, ticks: 0 }
}

// `current` is false for a hint written by an older engine version: its
// computed tags are stale and must be worked out again, but its manual ones
// (handSource 'manual') are the user's own corrections and stay — see
// handsToRestore(). A hint with no version field at all predates handSource
// too, so nothing in it is kept (null).
export function parseHandMapMeta(text: string): { trackIndex: number; hands: Hand[]; sources?: ('computed' | 'manual')[]; current: boolean } | null {
  if (!text.startsWith(HAND_MAP_PREFIX)) return null
  const rest = text.slice(HAND_MAP_PREFIX.length)
  const parts = rest.split(':')
  if (parts.length !== 3 && parts.length !== 4) return null // no version field → pre-versioning hint, treat as stale
  const [versionStr, trackIndexStr, rle, sourceRle] = parts
  const version = parseInt(versionStr, 10)
  const trackIndex = parseInt(trackIndexStr, 10)
  if (isNaN(version) || isNaN(trackIndex)) return null
  return { trackIndex, hands: decodeHandRLE(rle), sources: sourceRle ? decodeSourceRLE(sourceRle) : undefined, current: versionStr === handVersion() }
}

// Which notes of a parsed hint to apply: all of them from a current hint,
// only the manual corrections from a stale one (the rest are left untagged,
// so the engine works them out fresh).
export function handsToRestore(parsed: NonNullable<ReturnType<typeof parseHandMapMeta>>): boolean[] {
  return parsed.hands.map((_, i) => parsed.current || parsed.sources?.[i] === 'manual')
}

// ── Export: decide which hint a track needs from its notes' hand tags ───────
// Homogeneous track (every note the same hand, e.g. split-into-two-tracks
// output) → cheap, human-readable name suffix, no meta-event needed at all.
// NOTE: the name suffix has no room for per-note handSource — a fully
// manual-tagged track that exports this way loses its 'manual' flag on
// reimport (falls back to 'computed'/no source). Known, accepted gap: rare
// (requires every note in the track to be manually tagged the same hand),
// and the mixed-track RLE path below — the common case for a
// still-in-progress correction — carries it correctly.
// Mixed track (hand-colored, single-track output) → RLE text meta, now with
// a parallel handSource RLE channel when any note is manual.
// Untagged track (no note carries `hand`) → no hint, nothing to restore later.
export function buildHandExportHint(
  trackIndex: number,
  trackName: string,
  notes: { hand?: Hand; handSource?: 'computed' | 'manual' }[],
): { name: string; meta: TextMeta | null } {
  const tagged = notes.filter((n): n is { hand: Hand; handSource?: 'computed' | 'manual' } => n.hand !== undefined)
  if (tagged.length === 0) return { name: trackName, meta: null }
  const hands = tagged.map(n => n.hand)

  const allSame = hands.every(h => h === hands[0])
  if (allSame && hands.length === notes.length) {
    // the hands you set or confirmed ride along in the map, so a hand track
    // saved halfway through checking keeps them (3. 12.: the name alone lost them)
    const mine = notes.some(n => n.handSource === 'manual')
    return { name: withHandSuffix(trackName, hands[0]), meta: mine ? encodeHandMapMeta(trackIndex, hands, tagged.map(n => n.handSource ?? 'computed')) : null }
  }
  const sources = tagged.map(n => n.handSource ?? 'computed')
  return { name: trackName, meta: encodeHandMapMeta(trackIndex, hands, sources) }
}

// ── Reimport: restore sidecar tags from whichever hint is present ───────────
// Mutates ParsedTrack.notes in place. Returns true if at least one track was
// restored from a hint (meaning Stage 3's assignment call can be skipped for
// that track entirely — no re-run of the algorithm needed).
//
// A hint that doesn't line up with the file's actual current notes (RLE
// length mismatch — the file was edited by another tool since export) is
// treated as stale and silently skipped for that track: falls through to
// running assignHands() fresh, same as a file with no hint at all.
export function restoreHandTagsFromHints(
  tracks: ParsedTrack[],
  headerMeta: { text?: string }[],
): boolean {
  let restoredAny = false

  for (const track of tracks) {
    const hand = nameHandFromSuffix(track.name)
    if (!hand) continue
    for (const note of track.notes) { note.hand = hand; note.handConfidence = RESTORED_CONFIDENCE }
    restoredAny = true
  }

  for (const meta of headerMeta) {
    if (typeof meta.text !== 'string') continue
    const parsed = parseHandMapMeta(meta.text)
    if (!parsed) continue
    const track = tracks.find(t => t.index === parsed.trackIndex)
    if (!track || parsed.hands.length !== track.notes.length) continue
    const apply = handsToRestore(parsed)
    if (!apply.some(Boolean)) continue
    track.notes.forEach((note, i) => {
      if (!apply[i]) return
      note.hand = parsed.hands[i]
      note.handConfidence = RESTORED_CONFIDENCE
      // Only set when the hint actually carried source data — an older
      // pre-handSource hint (parsed.sources undefined) leaves it untouched
      // rather than stamping every note 'computed', so a length/shape
      // mismatch is visibly "no data" rather than a false claim.
      if (parsed.sources) note.handSource = parsed.sources[i]
    })
    restoredAny = true
  }

  return restoredAny
}

// ── Hands Orfeo split but nobody has approved yet ──────────────────────────
// Orfeo's own split names its tracks Left / Right like an arranger's would, so
// the names alone can't say who made the hands. This header text event says
// Orfeo did and nobody has approved them: until you check the unsure places
// and approve, the song isn't ready to practise (3. 12., the user: a split
// was a lesson at once, with wrong notes nobody had looked at). Approving
// takes it out. One mark for the song, not per track: saves renumber tracks.
export const HANDS_UNCHECKED = 'ORFEO_HANDS_UNCHECKED'

export function handsUncheckedIn(meta: { text?: string }[]): boolean {
  return meta.some(m => typeof m.text === 'string' && m.text.startsWith(HANDS_UNCHECKED))
}

/** Put the mark in (true) or take it out (false), on a header meta list */
export function setHandsUnchecked<T extends { text?: string }>(meta: T[], on: boolean): (T | TextMeta)[] {
  return setMark(meta, HANDS_UNCHECKED, on)
}

// ── Hands someone listened to and approved ─────────────────────────────────
// What makes a song ready to practise is inside the file, not its track names
// (5. 12., the user): every note on its hand's track, the two playing like
// hands, and this mark, written by Approve. A file whose hands were mixed up
// elsewhere afterwards stops playing like hands and asks again by itself.
export const HANDS_APPROVED = 'ORFEO_HANDS_APPROVED'

export function setHandsApproved<T extends { text?: string }>(meta: T[], on: boolean): (T | TextMeta)[] {
  return setMark(meta, HANDS_APPROVED, on)
}

/** Approved: the mark, or a lesson copy Orfeo saved before the mark existed
 *  (an _ORFEO_vN file with a Left and a Right track named by its save, and no
 *  "not checked yet" mark): those were approved the old way, nothing to redo */
export function handsApprovedIn(meta: { text?: string }[], path: string, trackNames: string[]): boolean {
  if (meta.some(m => typeof m.text === 'string' && m.text.startsWith(HANDS_APPROVED))) return true
  if (handsUncheckedIn(meta) || !/_ORFEO_v\d+/i.test(path)) return false
  const hands = trackNames.map(nameHandFromSuffix)
  return hands.includes('L') && hands.includes('R')
}

function setMark<T extends { text?: string }>(meta: T[], mark: string, on: boolean): (T | TextMeta)[] {
  const rest = meta.filter(m => !(typeof m.text === 'string' && m.text.startsWith(mark)))
  return on ? [...rest, { type: 'text', text: mark, ticks: 0 }] : rest
}
