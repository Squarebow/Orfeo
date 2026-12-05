import type { ParsedTrack } from '../types'
import { cleanName } from './midiParser'
import {
  encodeHandRLE, decodeHandRLE, buildHandExportHint, restoreHandTagsFromHints,
  withHandSuffix, nameHandFromSuffix, HAND_ENGINE_VERSION, RESTORED_CONFIDENCE,
  handsUncheckedIn, setHandsUnchecked, setHandsApproved, handsApprovedIn, stripHandSuffix,
} from './handMetadata'

// ── runHandMetadataTest ────────────────────────────────────────────────────
// Stage 2 self-check for hand-tag export/reimport. Exposed as
// window.__orfeoHandMetadataTest in development mode (see App.tsx).
let failures = 0
function check(ok: unknown, message: string): void {
  if (!ok) { failures++; console.error(`[HandMetadata] FAIL: ${message}`) }
}

export function runHandMetadataTest(): number {
  failures = 0
  console.group('[HandMetadata] Stage 2 export/reimport self-check')

  testRleRoundTrip()
  testHomogeneousTrackUsesNameSuffix()
  testMixedTrackUsesTextMeta()
  testReimportWithNameHint()
  testReimportWithTextMetaHint()
  testReimportWithNoHint()
  testStaleHintIsIgnored()
  testUnversionedHintIsIgnored()
  testOlderVersionKeepsManualCorrections()
  testHandTrackKeepsConfirmations()
  testUncheckedMark()
  testApprovedMarkAndNames()
  testCleanTrackNames()

  console.groupEnd()
  return failures
}

/** Score exports pad names with an invisible character (5. 12.: 14 of 30 new songs) */
function testCleanTrackNames(): void {
  check(cleanName('Piano' + String.fromCharCode(0)) === 'Piano', 'a name padded with an invisible character: shown without it')
  check(cleanName(' Left' + String.fromCharCode(9) + 'Hand ') === 'Left Hand', 'control characters inside a name: one space')
  check(cleanName(undefined) === '', 'no name: empty')
}

function testRleRoundTrip(): void {
  const hands = ['L', 'L', 'L', 'R', 'R', 'L'] as const
  const rle = encodeHandRLE([...hands])
  const back = decodeHandRLE(rle)
  check(rle === 'L3R2L1', `unexpected RLE: ${rle}`)
  check(JSON.stringify(back) === JSON.stringify(hands), 'RLE did not round-trip')
  console.log('RLE round-trip:', rle)
}

// ── Case: split-into-two-tracks output — every note in the track is the same
// hand → cheap name-suffix hint, no meta-event spent. ────────────────────────
function testHomogeneousTrackUsesNameSuffix(): void {
  const notes = [{ hand: 'R' as const }, { hand: 'R' as const }, { hand: 'R' as const }]
  const hint = buildHandExportHint(0, 'Piano', notes)
  check(hint.name === 'Piano Right Hand', `expected name suffix, got ${hint.name}`)
  check(hint.meta === null, 'homogeneous track should not need a text meta event')
}

// ── Case: keep-one-track/hand-colored output — mixed hands → RLE text meta,
// track name left untouched. ─────────────────────────────────────────────────
function testMixedTrackUsesTextMeta(): void {
  const notes = [{ hand: 'L' as const }, { hand: 'R' as const }, { hand: 'R' as const }]
  const hint = buildHandExportHint(2, 'Piano', notes)
  check(hint.name === 'Piano', 'mixed track name should be untouched')
  check(hint.meta?.text === `ORFEO_HAND_MAP:${HAND_ENGINE_VERSION}:2:L1R2`, `unexpected meta: ${hint.meta?.text}`)
}

function makeTrack(overrides: Partial<ParsedTrack>): ParsedTrack {
  return {
    index: 0, name: 'Piano', gmName: 'Acoustic Grand Piano', program: 0,
    group: 'piano', isDrum: false, color: '#fff', channel: 0,
    notes: [], ...overrides,
  } as ParsedTrack
}

// ── Reimport scenario 1: file has valid hand tags via the track-name hint
// (split-into-two-tracks round trip). Restore succeeds, no algorithm needed. ─
function testReimportWithNameHint(): void {
  const track = makeTrack({
    name: withHandSuffix('Piano', 'L'),
    notes: [{ midi: 48, time: 0, duration: 0.5, velocity: 0.8, trackIndex: 0 }],
  })
  const restored = restoreHandTagsFromHints([track], [])
  check(restored, 'expected name-hint restore to succeed')
  check(track.notes[0].hand === 'L', 'name-hint did not tag the note')
  check(track.notes[0].handConfidence === RESTORED_CONFIDENCE, 'name-hint restore should use the restored-confidence sentinel, not a fabricated real score')
}

// ── Reimport scenario 2: file has valid hand tags only via the exported
// ORFEO_HAND_MAP text hint (keep-one-track/hand-colored round trip). ────────
function testReimportWithTextMetaHint(): void {
  const track = makeTrack({
    index: 3,
    notes: [
      { midi: 60, time: 0, duration: 0.5, velocity: 0.8, trackIndex: 3 },
      { midi: 64, time: 0.5, duration: 0.5, velocity: 0.8, trackIndex: 3 },
      { midi: 40, time: 1.0, duration: 0.5, velocity: 0.8, trackIndex: 3 },
    ],
  })
  const meta = [{ text: `ORFEO_HAND_MAP:${HAND_ENGINE_VERSION}:3:R2L1` }]
  const restored = restoreHandTagsFromHints([track], meta)
  check(restored, 'expected text-meta restore to succeed')
  check(
    track.notes.map(n => n.hand).join(',') === 'R,R,L',
    `text-meta hint mis-tagged notes: ${track.notes.map(n => n.hand).join(',')}`,
  )
}

// ── Reimport scenario 3: neither hint present → nothing restored, notes stay
// untagged, and Stage 1's cheap-check + full algorithm is what runs next
// (outside this module's scope — it's the caller's job to notice `hand` is
// undefined and invoke assignHands()). ──────────────────────────────────────
function testReimportWithNoHint(): void {
  const track = makeTrack({
    name: 'Piano',
    notes: [{ midi: 60, time: 0, duration: 0.5, velocity: 0.8, trackIndex: 0 }],
  })
  const restored = restoreHandTagsFromHints([track], [])
  check(!restored, 'expected no restore when neither hint is present')
  check(track.notes[0].hand === undefined, 'note should stay untagged with no hint')
}

// ── A text-meta hint whose note count no longer matches the track (file
// edited elsewhere since export) must be treated as stale, not misapplied. ──
function testStaleHintIsIgnored(): void {
  const track = makeTrack({
    index: 5,
    notes: [
      { midi: 60, time: 0, duration: 0.5, velocity: 0.8, trackIndex: 5 },
      { midi: 64, time: 0.5, duration: 0.5, velocity: 0.8, trackIndex: 5 },
    ],
  })
  // Hint describes 3 notes; track only has 2 — a note was added/removed since export.
  const meta = [{ text: `ORFEO_HAND_MAP:${HAND_ENGINE_VERSION}:5:L1R1L1` }]
  const restored = restoreHandTagsFromHints([track], meta)
  check(!restored, 'stale (length-mismatched) hint should be skipped, not applied')
  check(track.notes.every(n => n.hand === undefined), 'stale hint must not tag notes')
}

// ── A hint written before HAND_ENGINE_VERSION existed (no version field at
// all) must be treated as stale too — otherwise a file saved by an older,
// buggier engine keeps its wrong tags forever, since the hint's whole point
// is to skip recomputing. This is the exact bug that made an algorithm fix
// look like it "did nothing" on a previously-saved file. ────────────────────
function testUnversionedHintIsIgnored(): void {
  const track = makeTrack({
    index: 6,
    notes: [
      { midi: 60, time: 0, duration: 0.5, velocity: 0.8, trackIndex: 6 },
      { midi: 64, time: 0.5, duration: 0.5, velocity: 0.8, trackIndex: 6 },
    ],
  })
  const meta = [{ text: 'ORFEO_HAND_MAP:6:L1R1' }] // pre-versioning format, lengths would otherwise match
  const restored = restoreHandTagsFromHints([track], meta)
  check(!restored, 'unversioned hint should be treated as stale, not applied')
  check(track.notes.every(n => n.hand === undefined), 'unversioned hint must not tag notes')
}

// ── A hint written by an older engine version: its computed tags are worked
// out again (left untagged here), but notes the user moved by hand keep
// their hand — a version bump must never throw away someone's corrections. ─
function testOlderVersionKeepsManualCorrections(): void {
  const track = makeTrack({
    index: 7,
    notes: [
      { midi: 60, time: 0, duration: 0.5, velocity: 0.8, trackIndex: 7 },
      { midi: 64, time: 0.5, duration: 0.5, velocity: 0.8, trackIndex: 7 },
      { midi: 67, time: 1, duration: 0.5, velocity: 0.8, trackIndex: 7 },
    ],
  })
  const meta = [{ text: `ORFEO_HAND_MAP:${HAND_ENGINE_VERSION - 1}:7:L1R2:C1M1C1` }]
  const restored = restoreHandTagsFromHints([track], meta)
  check(restored, 'an older hint with a manual correction should restore that correction')
  check(track.notes[1].hand === 'R' && track.notes[1].handSource === 'manual', 'manual correction lost on a version change')
  check(track.notes[0].hand === undefined && track.notes[2].hand === undefined, 'stale computed tags must be worked out again, not restored')

  const plain = makeTrack({ index: 8, notes: [{ midi: 60, time: 0, duration: 0.5, velocity: 0.8, trackIndex: 8 }] })
  check(!restoreHandTagsFromHints([plain], [{ text: `ORFEO_HAND_MAP:${HAND_ENGINE_VERSION - 1}:8:L1` }]), 'an older hint with no corrections restores nothing')
}

// ── A hand track saved halfway through checking keeps what you confirmed ──
function testHandTrackKeepsConfirmations(): void {
  const notes = [
    { midi: 60, time: 0, duration: 0.5, velocity: 0.8, trackIndex: 3, hand: 'R' as const, handSource: 'manual' as const },
    { midi: 64, time: 0.5, duration: 0.5, velocity: 0.8, trackIndex: 3, hand: 'R' as const, handSource: 'computed' as const },
  ]
  const hint = buildHandExportHint(3, 'Piano', notes)
  check(hint.name === 'Piano Right Hand', 'a one-hand track still gets its hand in the name')
  check(hint.meta !== null, 'a one-hand track with a confirmed note also carries the map')
  const track = makeTrack({ index: 3, name: hint.name, notes: notes.map(({ hand: _h, handSource: _s, ...n }) => n) })
  restoreHandTagsFromHints([track], hint.meta ? [hint.meta] : [])
  check(track.notes[0].hand === 'R' && track.notes[0].handSource === 'manual', 'the confirmed note comes back as yours')
  check(track.notes[1].handSource !== 'manual', 'the rest stay as Orfeo read them')
}

// ── Orfeo's split, not approved yet: the song's mark goes in and out ──
function testUncheckedMark(): void {
  const meta = [{ text: 'ORFEO_TRACK_NAME:0:Piano' }]
  const on = setHandsUnchecked(meta, true)
  check(handsUncheckedIn(on), 'the mark is found after putting it in')
  check(setHandsUnchecked(on, true).filter(m => handsUncheckedIn([m])).length === 1, 'putting it in twice leaves one')
  const off = setHandsUnchecked(on, false)
  check(!handsUncheckedIn(off) && off.length === 1, 'approving takes only the mark out')
}

// ── The approval mark and the hand names (5. 12.) ──
function testApprovedMarkAndNames(): void {
  const meta: { type?: string; text?: string; ticks?: number }[] = [{ type: 'text', text: 'something', ticks: 0 }]
  const on = setHandsApproved(meta, true)
  check(handsApprovedIn(on, 'D:/x/song.mid', ['Piano', 'Piano']), 'the mark: approved, whatever the names or the file')
  check(!handsApprovedIn(setHandsApproved(on, false), 'D:/x/song.mid', ['Piano', 'Piano']), 'mark taken out: not approved')
  check(!handsApprovedIn(meta, 'D:/x/song.mid', ['Left Hand', 'Right Hand']), 'a downloaded file named for the hands: not approved')
  check(handsApprovedIn(meta, 'D:/x/Orfeo/song_ORFEO_v2.mid', ['Piano LH', 'Piano RH']), "Orfeo's lesson copy from before the mark: approved")
  check(!handsApprovedIn(setHandsUnchecked(meta, true), 'D:/x/Orfeo/song_ORFEO_v2.mid', ['Piano LH', 'Piano RH']), "Orfeo's copy still marked not checked: not approved")
  check(!handsApprovedIn(meta, 'D:/x/Orfeo/song_ORFEO_v2.mid', ['Piano', 'Piano']), "Orfeo's copy without hand tracks: not approved")
  check(withHandSuffix('Piano', 'L') === 'Piano Left Hand' && withHandSuffix('Electric Piano RH', 'R') === 'Electric Piano Right Hand', 'names written in full, old suffix replaced')
  check(withHandSuffix('Left Hand', 'L') === 'Piano Left Hand' && withHandSuffix('', 'R') === 'Piano Right Hand', 'a name that was only a hand becomes Piano …')
  check(stripHandSuffix('Piano Left Hand') === 'Piano' && stripHandSuffix('Piano LH') === 'Piano', 'both forms stripped')
  check(nameHandFromSuffix('Piano LH') === 'L' && nameHandFromSuffix('Piano Right Hand') === 'R' && nameHandFromSuffix('Piano') === null, 'both forms read')
}
