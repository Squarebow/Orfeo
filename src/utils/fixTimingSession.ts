import { useStore, currentCorrection } from '../store'
import { t } from './i18n'
import { fileGridOf } from './tempoCorrection'
import { cancelTap, keepTap, preview, rebuildSongTempo, setTapPhase } from './tapTempoSession'
import { barsNow, hitsOf, moveOne, notesFor, segmentOf, setDone, tapPlace, type FoundBars } from './fixTiming/bars'
import { followBars, type Found } from './fixTiming/finderClient'
import { match } from './fixTiming/sure'
import type { FixState, PlaybackState } from '../types'

// ── Fix timing: the red FIX button's session. Orfeo finds the bars, the player
// listens, picks another beat or moves the 1, taps only the marked places, and
// keeps the result. It lives in the same store.tapSession as Tap Tempo, so Esc,
// a song change, the metronome and Keep all work the same: phase 'preview' while
// listening, 'armed' / 'tapping' only while one marked place is being tapped.
// Nothing is stored until Keep. ───────────────────────────────────────────────

const SEEK_MS = 60           // the engines need to see the jump before Play (tapTempoSession)
const JUMP_SEC = 1
const SAME_BARS = 0.9

let unfollow: (() => void) | null = null
let seekTimer: ReturnType<typeof setTimeout> | null = null

const fixNow = () => useStore.getState().tapSession?.fix ?? null
function patch(p: Partial<FixState>) {
  const s = useStore.getState(), ses = s.tapSession
  if (ses?.fix) s.setTapSession({ ...ses, fix: { ...ses.fix, ...p } })
}

export function openFixTiming() {
  const s = useStore.getState()
  if (!s.midi || !s.songKey || s.noteEditorActive || s.tapSession) return
  if (!s.tapTempoPadEnabled) s.setTapTempoPadEnabled(true)
  const kept = currentCorrection(s)
  const now = kept?.segments.length ? barsNow(s.midi, kept) : null
  s.setTapSession({
    phase: 'preview', start: 0, taps: [], segment: null, prevMetronome: s.metronomeEnabled, message: null, lastTapAt: 0, editIndex: null, listenMetronome: true,
    fix: { stage: 'finding', choices: now ? [now] : [], cur: 0, kept: !!now, touched: false, tempoOnly: !!kept?.segments.some(x => x.snap), spot: null, note: null },
  })
  if (now) show(); else s.setMetronomeEnabled(false)
  unfollow?.()
  unfollow = followBars(s.midi, s.songKey, take)
}

// New results arriving while the panel is open. What the player has already changed stays.
function take(f: Found) {
  const fix = fixNow()
  if (!fix) { unfollow?.(); unfollow = null; return }
  const own = fix.kept ? 1 : 0
  const choices = [...fix.choices]
  f.choices.forEach((c, i) => {
    const had = choices[own + i]
    if (!had) choices[own + i] = c
    else if (fix.stage === 'first' && i === 0) choices[own] = { ...had, places: c.places }   // same beats, now with the places to check
  })
  const first = !fix.choices.length && choices.length > 0
  patch({ stage: f.stage, choices })
  // never under the player's hands: a place being tapped goes on with the old picture
  if (first || (fix.cur === own && fix.stage === 'first' && useStore.getState().tapSession?.phase === 'preview')) show()
}

/** Showing what's kept for the song, not changed here */
export const asKept = (fix: FixState) => fix.kept && fix.cur === 0 && !fix.touched

/** Put the current choice on the song: bar lines, clicks and tempo */
function show() {
  const s = useStore.getState(), fix = fixNow()
  const cur = fix?.choices[fix.cur]
  if (fix && asKept(fix)) {
    // what's kept is shown as it is, never written anew
    s.reapplyCorrection()
    s.setMetronomeEnabled(s.tapSession?.listenMetronome !== false)
  } else if (s.midi && cur) preview(segmentOf(cur, s.midi.duration))
}

function change(next: FoundBars, p: Partial<FixState> = {}) {
  const fix = fixNow()
  if (!fix) return
  patch({ choices: fix.choices.map((c, i) => (i === fix.cur ? next : c)), touched: fix.touched || (fix.kept && fix.cur === 0), note: null, ...p })
  show()
}

const listening = () => (useStore.getState().tapSession?.phase === 'preview' ? fixNow() : null)

export function hearAnother(dir: 1 | -1) {
  const fix = listening()
  if (!fix || !fix.choices[fix.cur + dir]) return
  patch({ cur: fix.cur + dir, spot: null, note: null })
  show()
}

export function moveTheOne(dir: 1 | -1) {
  const fix = listening(), cur = fix?.choices[fix.cur]
  if (cur && !(asKept(fix!) && fix!.tempoOnly)) change(moveOne(cur, dir))
}

export function keepFix() {
  const fix = listening()
  if (!fix) return
  if (asKept(fix)) cancelTap(); else keepTap()
}

// ── The places to check ──────────────────────────────────────────────────────
function goTo(sec: number, then?: () => void) {
  if (seekTimer) clearTimeout(seekTimer)
  const ses = useStore.getState().tapSession
  useStore.setState({ playbackState: 'paused', currentTime: Math.max(0, sec) })
  seekTimer = setTimeout(() => {
    seekTimer = null
    if (!useStore.getState().tapSession?.fix || !ses) return
    then?.()
    useStore.setState({ playbackState: 'playing' })
  }, SEEK_MS)
}

/** One bar before the place, so it's heard coming */
function leadIn(cur: FoundBars, spot: number): number {
  const i = cur.beats.findIndex(b => b >= cur.places[spot].from - 1e-6)
  return i <= 0 ? 0 : cur.beats[Math.max(0, i - cur.perBar)]
}

export function goToPlace(spot: number) {
  const fix = listening(), cur = fix?.choices[fix.cur]
  if (!cur?.places[spot]) return
  patch({ spot, note: null })
  goTo(leadIn(cur, spot))
}

/** The unsure part after (or before) this one, round the ends. With none
 *  chosen: counted from the playhead */
export function stepPlace(dir: 1 | -1) {
  const fix = listening(), cur = fix?.choices[fix.cur]
  if (!cur) return
  const open = cur.places.map((_, i) => i).filter(i => !cur.places[i].done)
  if (!open.length) return
  const now = useStore.getState().currentTime
  const past = (i: number) => (fix!.spot !== null ? (i - fix!.spot) * dir > 0 : (cur.places[i].from - now) * dir > 0)
  const next = dir > 0 ? open.find(past) ?? open[0] : [...open].reverse().find(past) ?? open[open.length - 1]
  goToPlace(next)
}

/** Playing into an unsure part asks about it, without anything pressed */
export function followPlace(now: number) {
  const fix = listening(), cur = fix?.choices[fix.cur]
  if (!cur) return
  const at = cur.places.findIndex(p => !p.done && now >= p.from && now <= p.to)
  // the bar before a part you jumped to may lie in the part before it: that isn't playing into it
  if (at < 0 || at === fix!.spot || (fix!.spot !== null && at < fix!.spot && now >= leadIn(cur, fix!.spot) - 0.5)) return
  patch({ spot: at, note: null })
}

export function playFromStart() { if (listening()) { patch({ spot: null, note: null }); goTo(0) } }

export function seekInSong(sec: number) {
  const fix = listening(), cur = fix?.choices[fix.cur]
  if (!cur) return
  const spot = cur.places.findIndex(p => sec >= p.from && sec <= p.to)
  if (spot >= 0) { goToPlace(spot); return }
  patch({ spot: null, note: null })
  if (useStore.getState().playbackState === 'playing') goTo(sec)
  else useStore.setState({ currentTime: Math.max(0, sec) })
}

export function placeIsRight() {
  const fix = listening(), cur = fix?.choices[fix.cur]
  if (cur && fix!.spot !== null) change(setDone(cur, fix!.spot), { spot: null })
}

export function tapHere() {
  const fix = listening(), cur = fix?.choices[fix.cur]
  if (!cur || fix!.spot === null) return
  patch({ note: null })
  // the clicks would only pull the taps towards the beat being replaced
  useStore.getState().setMetronomeEnabled(false)
  goTo(leadIn(cur, fix!.spot), () => setTapPhase('armed'))
}

export function finishPlace() {
  const s = useStore.getState(), ses = s.tapSession, fix = ses?.fix
  if (!s.midi || !ses || !fix || ses.phase === 'preview' || fix.spot === null) return
  const cur = fix.choices[fix.cur], spot = fix.spot
  const next = tapPlace(cur, spot, ses.taps, hitsOf(notesFor(s.midi)), s.tapTempoMode === 'bar')
  setTapPhase('preview')
  // back to where the place begins, so Play lets the player hear the new beats
  useStore.setState({ playbackState: 'paused', currentTime: leadIn(cur, spot) })
  if (next) change(next, { spot: null, note: 'tapped' })
  else { patch({ note: 'few' }); show() }
}

/** Every step of the song while a place is tapped: past its end, or a jump, ends the tapping */
export function watchPlace(st: { currentTime: number; playbackState: PlaybackState | string }, prev: { currentTime: number; playbackState: PlaybackState | string }) {
  const ses = useStore.getState().tapSession, fix = ses?.fix
  if (!ses || !fix || ses.phase === 'preview' || fix.spot === null) return
  const cur = fix.choices[fix.cur], p = cur?.places[fix.spot]
  if (!p) return
  const ratio = (() => { const s = useStore.getState(); return s.originalBpm > 0 ? s.bpm / s.originalBpm : 1 })()
  const over = st.currentTime > p.to + 0.8 * ratio
  const ended = st.playbackState === 'stopped' && prev.playbackState === 'playing'
  if (over || ended || Math.abs(st.currentTime - prev.currentTime) > JUMP_SEC) finishPlace()
}

/** No beat found: tap one tempo for the whole song, the way that always works */
export function tapInstead() {
  if (!fixNow()) return
  cancelTap()
  rebuildSongTempo()
}

// ── What the panel says ──────────────────────────────────────────────────────
export function matchesFile(cur: FoundBars): boolean {
  const s = useStore.getState()
  if (!s.midi) return false
  const file = fileGridOf(s.midi)
  return match(cur.beats, file.beats) >= SAME_BARS && match(cur.ones.map(i => cur.beats[i]), file.bars) >= SAME_BARS
}

/** Most of the song still unchecked: free playing, where tapping is the way */
export function mostlyUnsure(cur: FoundBars): boolean {
  const all = cur.beats[cur.beats.length - 1] - cur.beats[0]
  return cur.places.filter(p => !p.done).reduce((a, p) => a + p.to - p.from, 0) > 0.6 * all
}

export const readBars = (cur: FoundBars, bpm: number, kept: boolean) => (kept
  ? t`Kept: ${cur.perBar}/${cur.den ?? 4} at ${bpm} bpm`
  : t`Orfeo hears ${cur.perBar}/${cur.den ?? 4} at ${bpm} bpm`)
