import { useStore } from '../store'
import type { ParsedMidi } from '../types'
import {
  armTapSession, registerTap, finishTapping, finishFromPad, nudgePreview, shiftPreviewDownbeat, keepTap, tapAgain,
  cancelTap, resetSongTempo, isTapCapturing, setTapLatencyProvider, tappingInterrupted, interruptTapping, noteClockTick,
  editKeptTempo, toggleListenMetronome, setUseFileGrid, keepOriginal, rebuildSongTempo,
  setBarPattern, changeBarsFromHere, repeatHintsNow, tryRepeatHint,
} from './tapTempoSession'

function fakeMidi(): ParsedMidi {
  const beats = Array.from({ length: 45 }, (_, i) => i)
  return {
    fileName: 't.mid', duration: 40, bpm: 60, timeSignatureNumerator: 4, timeSignatureDenominator: 4,
    tracks: [], noteCount: 0,
    _beatTimes: beats, _barTimes: beats.filter(b => b % 4 === 0), _tempoMap: [{ bpm: 60, time: 0 }],
    ...({ _barStarts: beats.filter(b => b % 4 === 0), _timeSigMap: [{ num: 4, den: 4, time: 0 }], _raw: new Uint8Array([4, 5, 6]).buffer, _filePath: 'C:/x/song.mid' } as any),
  } as ParsedMidi
}

export function runTapTempoSessionTest(): number {
  console.group('[tapTempo session] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol
  const S = () => useStore.getState() as any
  const tapAt = (t: number) => { useStore.setState({ currentTime: t } as any); registerTap() }

  setTapLatencyProvider(() => 0)
  const logged: string[] = []
  ;(globalThis as any).window.electronAPI = { logFileEvent: (_p: string, _t: string, s: string) => { logged.push(s); return Promise.resolve() } }
  S().setTapTempoMode('beat')
  S().setMidi(fakeMidi())
  S().setMetronomeEnabled(false)

  // arm while stopped at 13 s: plays from exactly where the playhead is
  useStore.setState({ currentTime: 13, playbackState: 'stopped' } as any)
  armTapSession()
  check(S().tapSession?.phase === 'armed' && S().tapSession.start === 13, 'armed with start = playhead')
  check(S().playbackState === 'playing' && S().currentTime === 13, `plays from the playhead, got ${S().currentTime}`)
  check(isTapCapturing(), 'capturing while armed')

  // too few taps -> message, still armed
  tapAt(14); tapAt(14.65); finishTapping()
  check(S().tapSession.phase === 'armed' && !!S().tapSession.message && S().tapSession.taps.length === 2, 'need 4 taps keeps taps')

  // 8 steady taps at 92.3 bpm -> preview, metronome forced on, grid live
  tapAgain()
  for (let i = 0; i < 8; i++) tapAt(14 + i * 0.65)
  check(S().tapSession.phase === 'tapping', 'tapping phase')
  finishTapping()
  const ses = S().tapSession
  check(ses.phase === 'preview' && near(ses.segment.period, 0.65) && near(ses.segment.start, 13), 'preview segment from start')
  check(S().metronomeEnabled === true, 'metronome forced on in preview')
  check(S().midi._barTimes.some((b: number) => near(b, 14)), 'live grid has a bar on the first tap')
  check(S().midi._beatTimes.includes(12) && !S().midi._beatTimes.includes(13), 'file grid kept before the start point')
  check(!isTapCapturing(), 'not capturing in preview')

  // shift the 1 later by a beat
  shiftPreviewDownbeat(1)
  check(S().midi._barTimes.some((b: number) => near(b, 14.65)) && !S().midi._barTimes.some((b: number) => near(b, 14)), 'shift moves bars')

  // cancel restores file grid + metronome
  cancelTap()
  check(S().tapSession === null && S().midi._beatTimes.includes(13) && S().metronomeEnabled === false, 'cancel restores')

  // clicking the pad while tapping finishes AND pauses, showing the result
  useStore.setState({ currentTime: 14, playbackState: 'playing' } as any)
  armTapSession()
  for (let i = 0; i < 6; i++) tapAt(14 + i * 0.65)
  finishFromPad()
  check(S().tapSession?.phase === 'preview' && S().playbackState === 'paused', 'pad click: preview + paused')
  // fine-tune nudges the whole grid by 10 ms steps
  const a0 = S().tapSession.segment.anchor
  nudgePreview(0.01); nudgePreview(0.01)
  check(near(S().tapSession.segment.anchor, a0 + 0.02), 'nudge +20 ms')
  check(S().midi._barTimes.some((b: number) => near(b, 14.02)), 'nudged grid is live')
  cancelTap()

  // "only the 1" mode: each tap is a bar -> beat = tap gap / beats per bar
  S().setTapTempoMode('bar')
  useStore.setState({ currentTime: 14, playbackState: 'playing' } as any)
  armTapSession()
  for (let i = 0; i < 5; i++) tapAt(14 + i * 2.6)
  finishTapping()
  check(S().tapSession?.phase === 'preview' && near(S().tapSession.segment.period, 0.65), `bar mode beat = 0.65, got ${S().tapSession?.segment?.period}`)
  check(S().midi._barTimes.some((b: number) => near(b, 14)) && S().midi._barTimes.some((b: number) => near(b, 16.6)), 'bar mode bars on the taps')
  cancelTap()
  S().setTapTempoMode('beat')

  // full run + keep -> persisted, metronome restored
  useStore.setState({ currentTime: 20, playbackState: 'playing' } as any)
  armTapSession()
  for (let i = 0; i < 6; i++) tapAt(20 + i * 0.65)
  finishTapping(); keepTap()
  check(S().tapSession === null && !!S().tempoCorrections[S().songKey], 'keep stores correction')
  check(S().metronomeEnabled === false, 'keep restores metronome')
  check(S().midi._barTimes.some((b: number) => near(b, 20)), 'kept grid live')
  check(logged.some(l => /92\.3 bpm/.test(l) && /0:20/.test(l)), `keep logged to file history, got ${JSON.stringify(logged)}`)

  // reset
  resetSongTempo()
  check(!S().tempoCorrections[S().songKey] && S().midi._beatTimes.includes(20), 'reset restores file grid')
  check(logged.some(l => /reset/i.test(l)), 'reset logged to file history')

  // heard-time latency: playhead minus device delay × speed
  setTapLatencyProvider(() => 0.1)
  armTapSession(); tapAt(30)
  check(near(S().tapSession.taps[0], 29.9), `latency compensated, got ${S().tapSession.taps[0]}`)
  cancelTap()
  setTapLatencyProvider(() => 0)

  // interruption rule (loop wrap / seek / stop)
  const st = (currentTime: number, playbackState = 'playing') => ({ currentTime, playbackState })
  check(tappingInterrupted(st(10), st(10.016)) === false, 'normal frame advance')
  check(tappingInterrupted(st(10), st(4)) === true, 'loop wrap / seek back')
  check(tappingInterrupted(st(10), st(15)) === true, 'seek forward')
  // a pause blip (wheel scrub) or the audio clock settling at the start of a
  // song is NOT an interruption — only a real jump of more than a second
  check(tappingInterrupted(st(10), st(10, 'paused')) === false, 'pause blip is not an interruption')
  check(tappingInterrupted(st(10), st(9.6)) === false, 'small clock settle back is not an interruption')

  // scrolling to a new place while getting ready keeps the panel open and
  // moves the start point there (never closes the session)
  useStore.setState({ currentTime: 30, playbackState: 'playing' } as any)
  armTapSession()
  tapAt(30); tapAt(30.6)
  useStore.setState({ currentTime: 50 } as any)
  interruptTapping()
  check(S().tapSession?.phase === 'armed' && S().tapSession.start === 50 && S().tapSession.taps.length === 0, `seek re-arms at the new place, got ${JSON.stringify(S().tapSession && { p: S().tapSession.phase, s: S().tapSession.start, n: S().tapSession.taps.length })}`)
  cancelTap()

  // interruption with >=4 taps that don't fit -> stays armed at the new place
  useStore.setState({ currentTime: 30, playbackState: 'playing' } as any)
  armTapSession()
  ;[30, 30.2, 31.9, 32.0, 34.5].forEach(tapAt)
  useStore.setState({ currentTime: 60 } as any)
  interruptTapping()
  check(S().tapSession?.phase === 'armed' && S().tapSession.start === 60, `failed fit on interrupt re-arms, got ${JSON.stringify(S().tapSession?.phase)}`)
  cancelTap()
  // interruption with a good fit -> preview
  armTapSession(); for (let i = 0; i < 5; i++) tapAt(30 + i * 0.6)
  interruptTapping()
  check(S().tapSession?.phase === 'preview', 'good fit on interrupt previews')
  // Tap again puts the metronome back the way the user had it while re-tapping
  tapAgain()
  check(S().metronomeEnabled === false && S().tapSession?.phase === 'armed', 'tap again restores metronome')
  cancelTap()

  // taps between animation frames are extrapolated from the last playhead tick
  useStore.setState({ currentTime: 50, playbackState: 'playing' } as any)
  armTapSession()
  noteClockTick(performance.now() - 12)
  registerTap()
  const tt = S().tapSession.taps[0]
  check(tt > 50.008 && tt < 50.03, `extrapolated tap time, got ${tt}`)
  noteClockTick(performance.now() - 500) // stale tick: extrapolation capped
  registerTap()
  check(S().tapSession.taps[1] <= 50.051, `extrapolation capped, got ${S().tapSession.taps[1]}`)
  cancelTap()

  // metronome is silent while tapping, on while listening back, switchable
  S().setMetronomeEnabled(true)
  useStore.setState({ currentTime: 14, playbackState: 'playing' } as any)
  armTapSession()
  check(S().metronomeEnabled === false, 'metronome silent while tapping')
  for (let i = 0; i < 6; i++) tapAt(14 + i * 0.65)
  finishFromPad()
  check(S().metronomeEnabled === true && S().tapSession.listenMetronome === true, 'metronome on for listening back')
  toggleListenMetronome()
  check(S().metronomeEnabled === false && S().tapSession.listenMetronome === false, 'listen-metronome switch off')
  cancelTap()
  check(S().metronomeEnabled === true, 'metronome back to the user setting after')
  S().setMetronomeEnabled(false)

  // adjust a KEPT tempo later without losing the ones after it
  const segA = { start: 0, anchor: 0.5, period: 1.0, beatsPerBar: 4, den: 4 }
  const segB = { start: 20, anchor: 20, period: 0.65, beatsPerBar: 4, den: 4 }
  S().setSongCorrection(S().songKey, { segments: [segA, segB] })
  editKeptTempo(0)
  check(S().tapSession?.phase === 'preview' && S().tapSession.segment.start === 0 && S().tapSession.editIndex === 0, 'edit opens the kept tempo')
  check(S().midi._barTimes.some((b: number) => near(b, 20)), 'later kept tempo still live while editing')
  nudgePreview(0.01)
  keepTap()
  const kept = S().tempoCorrections[S().songKey].segments
  check(kept.length === 2 && near(kept[0].anchor, 0.51) && kept[1].start === 20, `edit replaces in place, got ${JSON.stringify(kept.map((x: any) => [x.start, x.anchor]))}`)
  editKeptTempo(1); cancelTap()
  check(S().tempoCorrections[S().songKey].segments.length === 2, 'cancel edit keeps everything')
  resetSongTempo()

  // taps landing exactly on every 2nd file beat -> offer the file's own bar
  // lines (default), only the tempo number changes; switchable to taps' grid
  useStore.setState({ currentTime: 16, playbackState: 'playing' } as any)
  armTapSession()
  for (let i = 0; i < 6; i++) tapAt(16 + i * 2)
  finishFromPad()
  const fs = S().tapSession
  check(fs?.fileMatch === 2 && fs.segment?.snap?.ratio === 2, `file-beat match offered, got ${JSON.stringify(fs?.fileMatch)}`)
  check(S().midi._beatTimes.includes(17) && near(S().midi._tempoMap[S().midi._tempoMap.length - 1].bpm, 30), 'file beats kept, tempo number halved')
  setUseFileGrid(false)
  check(!S().tapSession.segment.snap && !S().midi._beatTimes.includes(17), 'switch to the tapped grid')
  setUseFileGrid(true)
  check(S().tapSession.segment.snap?.ratio === 2, 'switch back to the file grid')
  cancelTap()

  // tapped tempo matches the file's own -> "Original is fine": no correction
  // kept, and the song's tempo warning is dismissed for good
  useStore.setState({ currentTime: 8, playbackState: 'playing' } as any)
  armTapSession()
  for (let i = 0; i < 6; i++) tapAt(8 + i * 1.005)
  finishFromPad()
  check(S().tapSession?.nearOriginal === true, `near the file's tempo, got ${S().tapSession?.nearOriginal}`)
  keepOriginal()
  check(S().tapSession === null && !S().tempoCorrections[S().songKey] && S().tempoWarningDismissed[S().songKey] === true, 'original kept, warning dismissed')
  check(logged.some(l => /file's own tempo/i.test(l)), 'logged to file history')
  S().clearTempoWarningDismissals()
  // a clearly different tempo is not "near the original"
  armTapSession(); for (let i = 0; i < 6; i++) tapAt(20 + i * 0.65); finishFromPad()
  check(S().tapSession?.nearOriginal === false, 'different tempo -> no original option')
  cancelTap()

  // ── Rebuild tempo (File Info): the whole song from the top ─────────────────
  cancelTap()
  S().setMidi(fakeMidi())
  resetSongTempo()
  const keepAt = (from: number) => {
    useStore.setState({ currentTime: from, playbackState: 'stopped' } as any)
    armTapSession()
    for (let i = 0; i < 8; i++) tapAt(from + 1 + i * 0.65)
    finishTapping()
    setUseFileGrid(false)
    keepTap()
  }
  keepAt(5); keepAt(20)
  const keptNow = () => S().tempoCorrections[S().songKey]?.segments ?? []
  check(keptNow().length === 2, `two kept tempos to start from, got ${keptNow().length}`)

  // from anywhere in the song it starts at the top, with the TAP pad on
  S().setTapTempoPadEnabled(false)
  useStore.setState({ currentTime: 13, playbackState: 'stopped' } as any)
  rebuildSongTempo()
  check(S().tapSession?.phase === 'armed' && S().tapSession.start === 0, 'rebuild arms from the start of the song')
  check(S().playbackState === 'playing' && S().currentTime === 0, `rebuild plays from the top, got ${S().currentTime}`)
  check(S().tapTempoPadEnabled === true, 'rebuild turns the TAP pad on')

  // cancel loses nothing
  cancelTap()
  check(keptNow().length === 2, 'cancelled rebuild leaves the kept tempos')

  // a playing song stops first, then starts again from the top
  const realTimeout = globalThis.setTimeout
  let later: (() => void) | null = null
  ;(globalThis as any).setTimeout = (fn: () => void) => { later = fn; return 0 }
  useStore.setState({ currentTime: 13, playbackState: 'playing' } as any)
  rebuildSongTempo()
  ;(globalThis as any).setTimeout = realTimeout
  check(S().playbackState === 'paused' && S().currentTime === 0 && !S().tapSession, 'playing song stops at the top first')
  later!()
  check(S().tapSession?.start === 0 && S().playbackState === 'playing', 'then plays from the top')

  // Keep replaces every kept tempo with the new one
  for (let i = 0; i < 8; i++) tapAt(1 + i * 0.65)
  finishTapping()
  setUseFileGrid(false)
  keepTap()
  check(keptNow().length === 1 && near(keptNow()[0].start, 0), `rebuild leaves one tempo from the start, got ${keptNow().length}`)

  // not while the Note Editor is open
  useStore.setState({ noteEditorActive: true, currentTime: 13, playbackState: 'stopped' } as any)
  rebuildSongTempo()
  check(!S().tapSession && S().currentTime === 13, 'no rebuild in the Note Editor')
  useStore.setState({ noteEditorActive: false } as any)

  // ── Bar pattern: 3 3 3 4 from the taps ─────────────────────────────────────
  S().setMidi(fakeMidi())
  resetSongTempo()
  useStore.setState({ currentTime: 0, playbackState: 'stopped' } as any)
  // no clock tick left over from above: a tap would be moved on by the real time
  // since it (up to 50 ms), and on a busy machine the taps then land late
  noteClockTick(0)
  armTapSession()
  for (let i = 0; i < 8; i++) tapAt(1 + i * 0.5)
  finishTapping()
  setUseFileGrid(false)
  check(setBarPattern('3 3 3 4'), 'pattern accepted')
  check(!setBarPattern('3 x 4') && !setBarPattern('') && !setBarPattern('0'), 'not a pattern')
  const anchor = S().tapSession.segment.anchor
  const gaps = S().midi._barTimes.filter((b: number) => b >= anchor - 1e-6).slice(0, 8).map((b: number, i: number, all: number[]) => all[i + 1] - b).slice(0, 7)
  check(gaps.map((g: number) => Math.round(g / 0.5)).join(' ') === '3 3 3 4 3 3 3', `bars follow the pattern, got ${gaps.map((g: number) => Math.round(g / 0.5))}`)
  const nums = S().midi._timeSigMap.map((e: any) => e.num).slice(0, 4)
  // the two beats before the tapped 1 belong to the 4-beat bar before it
  check(nums.join() === '4,3,4,3', `the time panel follows, got ${nums}`)
  keepTap()
  check(keptNow()[0].pattern?.join(' ') === '3 3 3 4', 'pattern is kept')
  S().reapplyCorrection()
  check(S().midi._timeSigMap.map((e: any) => e.num).slice(0, 2).join() === '4,3', 'pattern survives reopening')

  // back to one number
  editKeptTempo(0)
  check(setBarPattern('4'), 'plain bar length')
  check(S().tapSession.segment.pattern === undefined && S().tapSession.segment.beatsPerBar === 4, 'pattern cleared')
  cancelTap()

  // ── Change bars from here: same tempo, later sections stay ─────────────────
  S().setMidi(fakeMidi())
  resetSongTempo()
  keepAt(0)
  S().setMidi(fakeMidi())
  useStore.setState({ currentTime: 20.2, playbackState: 'playing' } as any)
  const before = keptNow().length
  changeBarsFromHere()
  const here = S().tapSession
  check(here?.phase === 'preview' && here.insert === true && S().playbackState === 'paused', 'opens the result, paused')
  check(S().midi._beatTimes.includes(here.segment.start), 'starts on a beat')
  setBarPattern('3')
  keepTap()
  check(keptNow().length === before + 1, `adds a section, ${keptNow().length}`)
  check(S().midi._timeSigMap.at(-1).num === 3, 'new bars from there on')

  // adding one before it leaves the later section alone
  useStore.setState({ currentTime: 10, playbackState: 'paused' } as any)
  changeBarsFromHere()
  setBarPattern('5')
  keepTap()
  check(keptNow().length === before + 2 && S().midi._timeSigMap.at(-1).num === 3, 'later section stays')

  // ── Repeat hint: suggested from the tapped beat, tried with one click ───────
  const round = [36, 40, 43, 38, 41, 45, 40, 43, 47, 41, 45, 48, 50]
  const looping = fakeMidi()
  looping.duration = 120
  looping.tracks = [{ index: 0, isDrum: false, notes: Array.from({ length: 230 }, (_, i) => ({ time: i * 0.5, duration: 0.4, midi: round[i % 13] })) }] as any
  S().setMidi(looping)
  resetSongTempo()
  useStore.setState({ currentTime: 0, playbackState: 'stopped' } as any)
  armTapSession()
  for (let i = 0; i < 8; i++) tapAt(i * 0.5)
  finishTapping()
  const hints = repeatHintsNow()
  check(hints[0]?.beats === 13, `13 beats found, got ${JSON.stringify(hints)}`)
  if (hints[0]) tryRepeatHint(hints[0])
  check(!S().tapSession.segment.snap && S().tapSession.segment.pattern?.reduce((a: number, b: number) => a + b, 0) === 13, 'one click sets the bars')
  check(repeatHintsNow().length === 0, 'the hint goes once the bars fit')
  cancelTap()

  console.log(`tapTempo session: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
