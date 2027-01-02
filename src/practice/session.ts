import { create } from 'zustand'
import { useStore } from '../store'
import { barOf } from '../utils/debugTimestamp'
import { usePractice, practisedHand, metronomeAllowed, speedPercent, setSpeedPercent, setTrialCard } from './practiceMode'
import { onTake, freshTake, currentMatcher, useWaiting, heardSongTime } from './listen'
import { onPlayedKey } from '../hooks/useMidiInput'
import { useReview } from './reviewState'
import { waitingOn } from './waiting'
import { loopPlayStart } from './leadIn'
import { buildTake, worthKeeping, cleanTake, rampAfterRound, RAMP_START, type TakeRecord, type TakeEnd, type Hold, type PlayedLog } from './take'
import { howItWent, type HowItWent } from './words'
import { t, currentLanguage } from '../utils/i18n'
import { loadHistory, saveSession, cachedHistory, allTakes, type SessionRecord } from './history'
import { sameSongSwap } from './handsApart'

// ── A practice session (practice stage 4) ────────────────────────────────────
// From going into practice mode on a song until leaving it or opening another:
// every take's numbers kept for the song (practice/history.ts). When you stop,
// a few words on how it went (practice/words.ts), unless switched off in
// Settings › Practice mode. Speed up gradually raises the tempo after clean
// rounds of the loop.

export interface Card extends HowItWent { take: TakeRecord; when?: string }   // when: an earlier day's, not this session's
export type SessionTab = 'overview' | 'review' | 'progress'
interface SessionUi {
  card: Card | null
  cardOpen: boolean        // Overview is showing (opened from SESSION in the header, or with Stop)
  cardNew: boolean         // words not read yet: SESSION pulses
  ramp: { streak: number } // clean rounds in a row at this speed (Speed up gradually)
  hasLog: boolean          // the song has takes kept (earlier days, or this session): SESSION opens
  lastTab: SessionTab      // the page you last looked at: the panel opens there again
  returnToLog: boolean     // Review or Progress was opened from the card: closing it brings the card back
}
export const useSession = create<SessionUi>(() => ({ card: null, cardOpen: false, cardNew: false, ramp: { streak: 0 }, hasLog: false, lastTab: 'overview', returnToLog: false }))
/** Overview: open or close the card (read: no more pulsing).
 *  With nothing played yet this session, it opens on the last take kept. */
export function toggleCard(open = !useSession.getState().cardOpen): void {
  if (open && !useSession.getState().card) lastTimeCard()
  useSession.setState({ cardOpen: open && !!useSession.getState().card, cardNew: false })
}
/** The card for the last take kept for this song (an earlier day) */
function lastTimeCard(): void {
  const all = song ? allTakes(cachedHistory(song)) : []
  if (!all.length) return
  const sorted = [...all].sort((a, b) => b.at - a.at)
  const last = sorted[0]
  const words = howItWent(last, { earlier: sorted.slice(1), session: [last], metronome: metronomeAllowed() })
  const when = new Date(last.at).toLocaleDateString(currentLanguage, { day: 'numeric', month: 'long' })
  useSession.setState({ card: { ...words, take: last, when: t`Last time you played it, ${when}` } })
}
/** Review or Progress takes the card's place: remember to come back to it */
export function leaveLogFor(): void {
  const s = useSession.getState()
  useSession.setState({ cardOpen: false, returnToLog: s.cardOpen || s.returnToLog })
}
/** Review or Progress closed: the card again, if that's where they came from */
export function backToLog(): void {
  if (!useSession.getState().returnToLog) return
  useSession.setState({ returnToLog: false })
  if (usePractice.getState().active) toggleCard(true)
}

interface Open {
  from: number; maxTo: number
  activeMs: number; activeSince: number | null
  holds: Hold[]; holdStart: { perf: number; bar: number } | null
  played: PlayedLog
  countFrom: number        // what you play before it isn't counted (the loop's lead-in bar); else -Infinity
  leadIn: boolean          // still in the lead-in bar
}

let song: string | null = null
let session: SessionRecord | null = null
let open: Open | null = null
let stretchFrom = 0            // the first take since Play
let stretchOpen = false
let rampedTo: number | null = null
let speedBeforeRamp: number | null = null   // the speed before Speed up gradually took over

const ratio = () => { const s = useStore.getState(); return s.originalBpm > 0 ? s.bpm / s.originalBpm : 1 }
const bar = (t: number) => barOf(t, useStore.getState().barStarts) ?? 1
const isActive = () => useStore.getState().playbackState === 'playing' || useWaiting.getState().holding
const r3 = (x: number) => Math.round(x * 1000) / 1000

function startSession() {
  const s = useStore.getState()
  song = ((s.midi as any)?._filePath as string | undefined) ?? null
  session = { id: Date.now(), notes: currentMatcher()?.expected.length ?? 0, takes: [] }
  stretchFrom = 0; stretchOpen = false; rampedTo = null
  useSession.setState({ card: null, cardOpen: false, cardNew: false, ramp: { streak: 0 }, hasLog: false, lastTab: 'overview', returnToLog: false })
  const forSong = song
  if (forSong) void loadHistory(forSong).then(h => { if (song === forSong && allTakes(h).length) useSession.setState({ hasLog: true }) })
}

function openTake(at: number, countFrom: number | null) {
  sounding.clear()
  // from the loop's lead-in bar: the take is the bars you chose, and its clock starts with them
  const from = countFrom ?? at
  open = { from, maxTo: from, countFrom: countFrom ?? -Infinity, leadIn: countFrom !== null, activeMs: 0, activeSince: isActive() ? performance.now() : null, holds: [], holdStart: null, played: [] }
}

function closeTake(why: TakeEnd) {
  const o = open
  open = null
  const m = currentMatcher()
  if (!o || !m || !session) return
  const now = performance.now()
  if (o.activeSince !== null) o.activeMs += now - o.activeSince
  if (o.holdStart) o.holds.push({ bar: o.holdStart.bar, sec: (now - o.holdStart.perf) / 1000 })
  const s = useStore.getState()
  const p = usePractice.getState()
  const to = why === 'end' && s.midi ? s.midi.duration : o.maxTo
  const k = buildTake({
    summary: m.summary(), ratio: ratio(), from: o.from, to, barOf: bar, realSec: o.activeMs / 1000,
    holds: o.holds, played: o.played, end: why, at: Date.now(),
    meta: { way: p.way, hand: practisedHand(), level: p.level, wait: waitingOn(), ramp: p.way === 'practise' && p.ramp },
  })
  if (!worthKeeping(k)) return
  // trying a song as it is: nothing is kept (the hands are only Orfeo's guess)
  if (usePractice.getState().trial) return
  session.takes.push(k)
  useSession.setState({ hasLog: true })
  if (song) void saveSession(song, { ...session, takes: [...session.takes] })
  // Speed up gradually: a round of the loop, or the song played to its end
  if (k.ramp && (why === 'loop' || why === 'end')) {
    const next = rampAfterRound({ speed: speedPercent(), streak: useSession.getState().ramp.streak }, cleanTake(k))
    useSession.setState({ ramp: { streak: next.streak } })
    if (next.raised) {
      rampedTo = next.speed
      // after this change of the store has gone round
      setTimeout(() => setSpeedPercent(next.speed), 0)
    }
  }
}

/** Stopped (not waiting for you): the takes since Play, in words */
function stretchEnded() {
  stretchOpen = false
  if (useReview.getState().open) return
  // trying a song as it is: the card says what's missing instead of how it went
  if (usePractice.getState().trial) { setTrialCard(true); return }
  if (!session || !useStore.getState().practiceSummaryEnabled) return
  const takes = session.takes.slice(stretchFrom)
  const subject = [...takes].reverse().find(k => k.end === 'loop') ?? takes[takes.length - 1]
  if (!subject) return
  const earlier = [...allTakes(song ? cachedHistory(song) : null, session.id), ...session.takes.slice(0, stretchFrom)]
  const words = howItWent(subject, { earlier, session: session.takes.slice(stretchFrom), rampedTo, metronome: metronomeAllowed() })
  useSession.setState({ card: { ...words, take: subject }, cardNew: true })
}

// ── Wiring ───────────────────────────────────────────────────────────────────
onTake(e => {
  // the review plays passages over: none of that is practice
  if (useReview.getState().open) { open = null; return }
  if (e.type === 'start') { if (open) closeTake('jump'); openTake(e.at, e.countFrom); return }
  if (e.type === 'end') { closeTake(e.why); return }
  if (!open) return
  const o = e.o
  if ((o.kind === 'extra' ? o.played.time : o.exp.time) < open.countFrom - 1e-6) return   // the lead-in bar
  if (o.kind === 'hit') open.played.push([r3(o.played.time), o.played.midi, o.played.vel ?? 0, 0, Math.round(o.offset / ratio() * 1000)])
  else if (o.kind === 'extra') open.played.push([r3(o.played.time), o.played.midi, o.played.vel ?? 0, 1, 0])
  else open.played.push([r3(o.exp.time), o.exp.midi, 0, 2, 0, r3(o.exp.dur ?? 0.25)])
  if (o.kind !== 'missed') sounding.set(o.played.midi, open.played.length - 1)
})
// how long each played note was held, for hearing it again in the review
const sounding = new Map<number, number>()   // key → its entry in open.played
onPlayedKey(k => {
  if (k.on || !open) return
  const i = sounding.get(k.note)
  if (i === undefined) return
  sounding.delete(k.note)
  const e = open.played[i]
  if (e) e[5] = r3(Math.max(0.05, heardSongTime(k.at) - e[0]))
})

let stopTimer: ReturnType<typeof setTimeout> | null = null
function activity() {
  if (open) {
    const now = performance.now()
    if (isActive() && open.activeSince === null) open.activeSince = now
    if (!isActive() && open.activeSince !== null) { open.activeMs += now - open.activeSince; open.activeSince = null }
  }
  if (!usePractice.getState().active || useReview.getState().open) return
  if (isActive()) {
    if (stopTimer) { clearTimeout(stopTimer); stopTimer = null }
    if (!stretchOpen) {
      stretchOpen = true
      rampedTo = null
      // playing again: the card closes (the last words stay under SESSION)
      if (useSession.getState().cardOpen) useSession.setState({ cardOpen: false })
      if (!open) freshTake()
      stretchFrom = session?.takes.length ?? 0
    }
    return
  }
  if (!stretchOpen || stopTimer) return
  // a moment's grace: the loop going round pauses for an instant
  stopTimer = setTimeout(() => {
    stopTimer = null
    if (isActive() || !usePractice.getState().active) return
    const s = useStore.getState()
    if (open) closeTake(s.playbackState === 'stopped' && !!s.midi && s.currentTime >= s.midi.duration - 0.01 ? 'end' : 'pause')
    stretchEnded()
  }, 150)
}

useStore.subscribe((s, prev) => {
  // Hands apart moving the notes is the same song: the session goes on
  if (s.midi !== prev.midi && usePractice.getState().active && s.midi && !sameSongSwap(s.midi, prev.midi)) startSession()
  if (open && s.currentTime !== prev.currentTime && s.playbackState === 'playing') {
    if (open.leadIn && s.currentTime >= open.from) { open.leadIn = false; open.activeMs = 0; open.activeSince = performance.now() }
    open.maxTo = Math.max(open.maxTo, s.currentTime)
  }
  if (s.playbackState !== prev.playbackState) activity()
})
useWaiting.subscribe((w, prev) => {
  if (w.holding === prev.holding) return
  if (open) {
    // a wait in the lead-in bar isn't counted
    if (w.holding && (w.at ?? useStore.getState().currentTime) < open.countFrom - 1e-6) open.holdStart = null
    else if (w.holding) open.holdStart = { perf: performance.now(), bar: bar(w.at ?? useStore.getState().currentTime) }
    else if (open.holdStart) { open.holds.push({ bar: open.holdStart.bar, sec: (performance.now() - open.holdStart.perf) / 1000 }); open.holdStart = null }
  }
  activity()
})
usePractice.subscribe((p, prev) => {
  if (p.active && !prev.active) startSession()
  if (!p.active && prev.active) { session = null; song = null; useSession.setState({ card: null, cardOpen: false, cardNew: false }) }
  // Speed up gradually switched on: start at 60 % (or slower, if you already are);
  // switched off (or another way of playing): back to the speed you had before
  const rampOn = (q: typeof p) => q.active && q.ramp && q.way === 'practise'
  if (rampOn(p) && !rampOn(prev)) {
    useSession.setState({ ramp: { streak: 0 } })
    speedBeforeRamp = speedPercent()
    if (speedPercent() > RAMP_START) setSpeedPercent(RAMP_START)
  } else if (!rampOn(p) && rampOn(prev) && p.active) {
    useSession.setState({ ramp: { streak: 0 } })
    setSpeedPercent(speedBeforeRamp ?? 100)
    speedBeforeRamp = null
  }
  if (!p.active) speedBeforeRamp = null
})

/** Practise the bars worth another go: loop them in Practise. Gives back where to start playing. */
export function practiseBars(from: number, to: number): number | null {
  const s = useStore.getState()
  if (!s.midi || !s.barStarts.length) return null
  const start = s.barStarts[Math.max(0, from - 1)]
  const end = to < s.barStarts.length ? s.barStarts[to] : s.midi.duration
  if (!s.loopRegionEnabled) s.setLoopRegionEnabled(true)
  s.setLoopRegion(start, end)
  s.setLoopRegionActive(true)
  const p = usePractice.getState()
  if (p.way !== 'practise') usePractice.setState({ way: 'practise', hand: 'B', waitOn: p.way === 'wait' })
  // the card goes out of the way for the playing, and stays in the log
  useSession.setState({ cardOpen: false, cardNew: false })
  return loopPlayStart() ?? start
}

/** Dev Tools: the session so far, and the song it's for */
export const currentSession = () => ({ song, session })
/** Dev Tools: show the words for a made-up take */
export function showCardFor(take: TakeRecord, opts: Parameters<typeof howItWent>[1] = {}) {
  useSession.setState({ card: { ...howItWent(take, opts), take }, cardOpen: true, cardNew: false })
}
