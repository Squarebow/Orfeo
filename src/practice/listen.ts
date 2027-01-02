import { create } from 'zustand'
import { useStore } from '../store'
import { useMidiSettings } from '../store/midiSettings'
import { onPlayedKey, rangeOf } from '../hooks/useMidiInput'
import { outputLatencySec } from '../audio/engine'
import { barOf } from '../utils/debugTimestamp'
import { usePractice, practisedHand } from './practiceMode'
import { Matcher, type Expected, type Outcome, type Summary } from './matcher'
import type { TakeEnd } from './take'
import { reviewing } from './reviewState'
import { countsFrom, loopPlayStart } from './leadIn'
import { shownFinger, useFingerHints } from './fingerHints'
import { isHomogeneousHandTrack, practicePartHand } from '../utils/handColors'
import { beyondReach, foldToKeyboard, type Reach } from './keyboardReach'

// ── Orfeo listens (practice stage 2) ─────────────────────────────────────────
// While practice mode plays, every key you press is placed in the song (where
// the music you were hearing had got to) and paired with your part by the
// Matcher: right, missed or extra, per hand and per bar. Nothing of it shows
// to the player yet: the Dev Tools' listening panel reads it, and the waiting
// (stage 3) and the review (stage 5) are built on it.

// How far from its place a note may be played and still count as that note,
// in real time (the song's seconds stretch with the tempo you practise at)
export const MATCH_WINDOW_SEC = 0.25

// ── The song's clock, between the screen's updates ───────────────────────────
let anchorTime = 0, anchorPerf = 0, lastTime = 0
const ratio = () => { const s = useStore.getState(); return s.originalBpm > 0 ? s.bpm / s.originalBpm : 1 }

/** The place in the song you were hearing at `perf` (performance.now()):
 *  the clock, less the time the sound takes to reach you */
export function heardSongTime(perf: number = performance.now()): number {
  const s = useStore.getState()
  const r = ratio()
  const clock = s.playbackState === 'playing' ? anchorTime + Math.max(0, perf - anchorPerf) / 1000 * r : s.currentTime
  return clock - outputLatencySec() * r
}

// ── What you're meant to play right now: your hand(s) of the piano ───────────
export function expectedNotes(song = useStore.getState().midi): Expected[] {
  const s = useStore.getState()
  if (!song) return []
  const hand = practisedHand()
  const shift = s.detectedKey?.transpose ?? 0
  const out: Expected[] = []
  for (const ts of s.tracks) {
    if (!ts.practicePart || !ts.practiceHand) continue
    if (hand !== 'B' && ts.practiceHand !== hand) continue
    const tr = song.tracks.find(t => t.index === ts.index)
    const oneHand = isHomogeneousHandTrack(tr?.notes ?? [])
    for (const n of tr?.notes ?? []) {
      const f = shownFinger(n as { finger?: number; fingerHint?: number })   // your fingering, or a suggestion when they're on (the key lights)
      out.push({ midi: n.midi + shift, time: n.time, hand: ts.practiceHand, bar: barOf(n.time, s.barStarts) ?? 1, dur: n.duration, track: ts.index, noteHand: practicePartHand(ts.practiceHand, n, oneHand), ...(f ? { finger: f.finger } : {}) })
    }
  }
  return out
}

// ── What the Dev Tools' panel reads ──────────────────────────────────────────
interface ListenState {
  listening: boolean
  summary: Summary | null
  recent: Outcome[]          // newest first
  reach: Reach | null        // your part against your keyboard's keys (null: its keys aren't known)
}
export const useListen = create<ListenState>(() => ({ listening: false, summary: null, recent: [], reach: null }))

// The song waiting for your notes (practice/waiting.ts): stopped, but still
// "playing" as far as you're concerned, so keys still count
export const useWaiting = create<{ holding: boolean; at: number | null }>(() => ({ holding: false, at: null }))
const takingKeys = () => !reviewing() && (useStore.getState().playbackState === 'playing' || useWaiting.getState().holding)

let matcher: Matcher | null = null
let lastRange = ''   // the keyboard's reach the listening was built for (see below)

// Someone else following the song (the virtual pianist) hears of every jump
// and fresh start here
const _jumpListeners = new Set<(t: number) => void>()
export function onSongJump(fn: (t: number) => void): () => void { _jumpListeners.add(fn); return () => { _jumpListeners.delete(fn) } }
const jumpTo = (t: number) => { for (const fn of _jumpListeners) fn(t) }
const RECENT = 14

// ── Takes (practice stage 4): each fresh start begins one, each jump, the loop
// going round, the song's end or leaving ends it; practice/session.ts keeps them ──
export type TakeEvent = { type: 'start'; at: number; countFrom: number | null }   // countFrom: you start in the loop's lead-in bar, and count from here
   | { type: 'outcome'; o: Outcome } | { type: 'end'; why: TakeEnd }
const _takeListeners = new Set<(e: TakeEvent) => void>()
export function onTake(fn: (e: TakeEvent) => void): () => void { _takeListeners.add(fn); return () => { _takeListeners.delete(fn) } }
const emit = (e: TakeEvent) => { for (const fn of _takeListeners) fn(e) }
let win = MATCH_WINDOW_SEC

function publish(outs: Outcome[]) {
  if (!matcher) return
  for (const o of outs) emit({ type: 'outcome', o })
  const recent = outs.length ? [...outs.reverse(), ...useListen.getState().recent].slice(0, RECENT) : useListen.getState().recent
  useListen.setState({ summary: matcher.summary(), recent })
}

/** A fresh start on your part: what lies before the playhead isn't counted */
export function rebuildListening(): void {
  const s = useStore.getState()
  if (matcher) emit({ type: 'end', why: usePractice.getState().active ? 'change' : 'leave' })
  lastRange = rangeKey()
  if (!usePractice.getState().active || !s.midi) { matcher = null; useListen.setState({ listening: false, summary: null, recent: [], reach: null }); return }
  win = MATCH_WINDOW_SEC * ratio()
  const range = rangeOf(useMidiSettings.getState().activeDevice)
  let exp = expectedNotes()
  // what lies beyond your keys is counted on the notes as written, before Octave in moved them
  const reach = range ? beyondReach(s.midi._unmoved ? expectedNotes(s.midi._unmoved) : exp, range) : null
  if (range && s.octaveIn) exp = foldToKeyboard(exp, range)
  matcher = new Matcher(exp, win, t => barOf(t, useStore.getState().barStarts) ?? 1)
  const now = s.currentTime
  matcher.skip(e => e.time < now - 1e-6)
  if (range) matcher.skip(e => e.midi < range.low || e.midi > range.high, true)
  const from = countsFrom(now)
  matcher.countFrom = from ?? -Infinity
  useListen.setState({ reach })
  anchorTime = lastTime = now; anchorPerf = performance.now()
  useListen.setState({ listening: true, recent: [], summary: matcher.summary() })
  jumpTo(now)
  emit({ type: 'start', at: now, countFrom: from })
}

/** Play after a pause: a fresh take from where the song is */
export function freshTake(): void {
  if (!matcher) return
  const t = useStore.getState().currentTime
  const from = countsFrom(t)
  matcher.restartAt(t, from)
  useListen.setState({ summary: matcher.summary(), recent: [] })
  emit({ type: 'start', at: t, countFrom: from })
}

// ── Wiring ───────────────────────────────────────────────────────────────────
onPlayedKey(k => {
  if (!k.on || !matcher || !takingKeys()) return
  publish([matcher.play({ midi: k.note, time: heardSongTime(k.at), vel: k.vel })])
})

useStore.subscribe((s, prev) => {
  let jumpedNow = false
  if (s.currentTime !== prev.currentTime || s.playbackState !== prev.playbackState) {
    const t = s.currentTime
    const expectedNow = lastTime + (performance.now() - anchorPerf) / 1000 * ratio()
    // a jump: a seek, or the loop going round
    const jumped = s.playbackState === 'playing' && prev.playbackState === 'playing'
      ? t < lastTime - 0.05 || t > expectedNow + 0.5
      : t !== lastTime   // paused or stopped: any move is a seek
    const before = lastTime
    anchorTime = lastTime = t; anchorPerf = performance.now()
    jumpedNow = jumped
    if (jumped) jumpTo(t)
    if (matcher && jumped) {
      // why the take ends: the song's end, the loop going round, or a jump
      const loopAt = s.loopRegionActive ? (loopPlayStart() ?? 0) : null
      const why: TakeEnd = s.playbackState === 'stopped' && !!s.midi && t >= s.midi.duration - 0.01 ? 'end'
        : loopAt !== null && Math.abs(t - loopAt) < 0.05 && before > t ? 'loop' : 'jump'
      // played to the end (of the song or the loop): what's behind it is missed
      if (why !== 'jump') { const missed = matcher.advance(why === 'end' ? t + win : before + win); if (missed.length) publish(missed) }
      emit({ type: 'end', why })
      const from = countsFrom(t)
      matcher.restartAt(t, from); useListen.setState({ summary: matcher.summary(), recent: [] })
      emit({ type: 'start', at: t, countFrom: from })
    }
    if (matcher && s.playbackState === 'playing') { const missed = matcher.advance(heardSongTime()); if (missed.length) publish(missed) }
  }
  // the loop or its lead-in changed while stopped: where you stand may count from
  // another place now (while playing, the next round takes it up)
  if (matcher && !jumpedNow && s.playbackState !== 'playing' && !useWaiting.getState().holding && !reviewing()
    && (s.loopStart !== prev.loopStart || s.loopEnd !== prev.loopEnd || s.loopRegionActive !== prev.loopRegionActive || s.loopLeadIn !== prev.loopLeadIn)
    && (countsFrom(s.currentTime) ?? -Infinity) !== matcher.countFrom) freshTake()
  // another tempo (you, or Speed up gradually): the same take goes on, with the
  // window stretched to the new tempo
  if (s.bpm !== prev.bpm && matcher) { win = MATCH_WINDOW_SEC * ratio(); matcher.setWindow(win) }
  if (s.midi !== prev.midi || s.barStarts !== prev.barStarts
    || (s.detectedKey?.transpose ?? 0) !== (prev.detectedKey?.transpose ?? 0)
    || s.tracks.some((t, i) => t.practiceHand !== prev.tracks[i]?.practiceHand)) {
    if (usePractice.getState().active) rebuildListening()
  }
})

// suggested fingering worked out again (switched on, another hand size, a finger
// you set): the notes you're asked for take the new numbers in place, so a
// keyboard that lights per finger shows them at once, without a fresh take
useFingerHints.subscribe(() => {
  if (!matcher) return
  const fresh = new Map(expectedNotes().map(e => [`${e.midi}|${e.time}|${e.hand}`, e.finger]))
  for (const e of matcher.expected as Expected[]) {
    const f = fresh.get(`${e.midi}|${e.time}|${e.hand}`)
    if (f) e.finger = f; else delete e.finger
  }
})

usePractice.subscribe((p, prev) => {
  if (p.active !== prev.active || p.way !== prev.way || p.hand !== prev.hand || p.onlyHand !== prev.onlyHand) rebuildListening()
})

// The keyboard you play on: plugged in, another one chosen, or its keys measured
// while practising. Its reach is looked at again at once, so the song never
// waits for a key it doesn't have. Octave in switched: the same.
function rangeKey(): string {
  const r = rangeOf(useMidiSettings.getState().activeDevice)
  return r ? `${r.low}-${r.high}` : ''
}
// While the song plays (two keyboards, the other one played) it waits for the
// next stop, so a run isn't cut short; the song waiting on you counts as stopped.
let rangeChanged = false
useMidiSettings.subscribe(() => {
  if (rangeKey() === lastRange) return
  if (!usePractice.getState().active) { lastRange = rangeKey(); return }
  if (useStore.getState().playbackState === 'playing') { rangeChanged = true; return }
  rebuildListening()
})
useStore.subscribe((s, prev) => {
  if (rangeChanged && prev.playbackState === 'playing' && s.playbackState !== 'playing') {
    rangeChanged = false
    if (usePractice.getState().active && rangeKey() !== lastRange) rebuildListening()
  }
})
useStore.subscribe((s, prev) => { if (s.octaveIn !== prev.octaveIn && usePractice.getState().active) rebuildListening() })


/** For tests and the Dev Tools: the matcher in use */
export const currentMatcher = () => matcher
