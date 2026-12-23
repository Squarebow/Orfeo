// ── The computer's side of the tablet link (runs in Orfeo's own window) ─────
// While "Tablet or phone" is on: start the server, and send what the practice
// screen draws from — the song once, changed store fields (at most 20 times a
// second; lit keys at once), the clock when it changes course, and hit effects.
// Button presses from a tablet or phone come back through remote/actions.ts.
import { useStore } from '../store'
import { useWaiting } from '../practice/listen'
import { onHitEffect } from '../utils/hitEffectQueue'
import { setKeepTicking } from '../utils/frameClock'
import { languageNow } from '../utils/i18n'
import { encode, stateDiff, plainFields, songPayload, SongTracker } from './mirror'
import { clockNeedsSend, type ClockMsg } from './clock'
import { MIRRORED, EXCLUDE, LIVE_FIELDS, STORE_NAMES } from './stores'
import { runRemoteAction } from './actions'
import type { StoreName, ToTablet, RemoteDevice, RemoteStatus } from './protocol'
import { create } from 'zustand'

const BATCH_MS = 50

/** What the Settings card and the footer popup show. */
export const useRemoteLink = create<{ status: RemoteStatus | null; devices: RemoteDevice[]; busy: boolean }>(() => ({ status: null, devices: [], busy: false }))

const api = () => (typeof window !== 'undefined' ? window.electronAPI : undefined)

let running = false
let unsubs: (() => void)[] = []
let sentState: Partial<Record<StoreName, object>> = {}
let pending: Partial<Record<StoreName, Record<string, unknown>>> = {}
let batchTimer: ReturnType<typeof setTimeout> | null = null
let heartbeat: ReturnType<typeof setInterval> | null = null
let lastClock: ClockMsg | null = null
const song = new SongTracker()
/** Dev Tools: a pretend Wi-Fi delay (ms) on everything sent */
let fakeDelayMs = 0
export function setFakeDelay(ms: number): void { fakeDelayMs = Math.max(0, ms) }
export const sentCounts = { state: 0, clock: 0, hit: 0, song: 0 }
/** Dev Tools: a pretend Wi-Fi dropout — everything waits, then arrives in order */
let stallUntil = 0
export function stallFor(ms: number): void { stallUntil = Date.now() + ms }

function send(msg: ToTablet): void {
  const json = JSON.stringify(msg)
  const wait = Math.max(fakeDelayMs, stallUntil - Date.now())
  if (wait > 0) setTimeout(() => api()?.remoteBroadcast(json), wait)
  else api()?.remoteBroadcast(json)
}

function clockNow(): ClockMsg {
  const s = useStore.getState()
  const playing = s.playbackState === 'playing' && !useWaiting.getState().holding
  const rate = s.originalBpm > 0 ? s.bpm / s.originalBpm : 1
  return { playing, songTime: s.currentTime, rate, at: Date.now() }
}

function maybeSendClock(force = false): void {
  const now = clockNow()
  if (!force && !clockNeedsSend(lastClock, now)) return
  lastClock = now
  sentCounts.clock++
  send({ t: 'clock', clock: now })
}

function sendSong(): void {
  const midi = useStore.getState().midi
  if (!song.changed(midi)) return
  api()?.remoteSong(JSON.stringify({ v: song.version, song: songPayload(midi) }))
  sentCounts.song++
  send({ t: 'song', v: song.version, song: null })
}

function flush(): void {
  if (batchTimer) { clearTimeout(batchTimer); batchTimer = null }
  for (const name of STORE_NAMES) {
    const patch = pending[name]
    if (!patch) continue
    sentCounts.state++
    send({ t: 'state', store: name, patch: encode(patch) as Record<string, unknown> })
  }
  pending = {}
}

function onStoreChange(name: StoreName, next: object): void {
  const prev = sentState[name] ?? {}
  const d = stateDiff(prev, next, EXCLUDE[name])
  sentState[name] = next
  if (!d) return
  pending[name] = { ...pending[name], ...d }
  const live = name === 'main' && Object.keys(d).some((k) => LIVE_FIELDS.has(k))
  if (live) flush()
  else if (!batchTimer) batchTimer = setTimeout(flush, BATCH_MS)
}

/** A device joined: everything, from scratch. */
function sendEverything(): void {
  const { code, words } = languageNow()
  send({ t: 'hello', theme: String(useStore.getState().appTheme ?? ''), lang: code, words, at: Date.now() })
  song.reset()
  sendSong()
  pending = {}
  for (const name of STORE_NAMES) {
    const st = MIRRORED[name].getState()
    sentState[name] = st
    send({ t: 'state', store: name, patch: encode(plainFields(st, EXCLUDE[name])) as Record<string, unknown>, full: true })
  }
  maybeSendClock(true)
}

async function startLink(): Promise<void> {
  if (running) return
  running = true
  const a = api()
  if (!a?.remoteStart) return
  useRemoteLink.setState({ busy: true })
  const status = await a.remoteStart()
  useRemoteLink.setState({ status, devices: status.devices, busy: false })
  setKeepTicking(status.devices.length > 0)
  a.onRemoteDevices((devices) => {
    useRemoteLink.setState({ devices })
    // the clock keeps ticking with Orfeo's window minimised while anything follows it
    setKeepTicking(devices.length > 0)
  })
  a.onRemoteJoin(() => sendEverything())
  a.onRemoteAction((action) => runRemoteAction(action))
  for (const name of STORE_NAMES) {
    sentState[name] = MIRRORED[name].getState()
    unsubs.push(MIRRORED[name].subscribe((st: object) => {
      if (!useRemoteLink.getState().devices.length) { sentState[name] = st; return }
      onStoreChange(name, st)
      if (name === 'main') { sendSong(); maybeSendClock() }
      if (name === 'waiting') maybeSendClock()
    }))
  }
  onHitEffect((e) => {
    if (!useRemoteLink.getState().devices.length) return
    sentCounts.hit++
    send({ t: 'hit', midi: e.midi, color: e.color })
  })
  heartbeat = setInterval(() => { if (useRemoteLink.getState().devices.length) maybeSendClock() }, 500)
}

async function stopLink(): Promise<void> {
  if (!running) return
  running = false
  unsubs.forEach((u) => u()); unsubs = []
  onHitEffect(null)
  setKeepTicking(false)
  if (heartbeat) clearInterval(heartbeat)
  heartbeat = null
  if (batchTimer) clearTimeout(batchTimer)
  batchTimer = null
  pending = {}; sentState = {}; lastClock = null; song.reset()
  const status = await api()?.remoteStop?.()
  useRemoteLink.setState({ status: status ?? null, devices: [] })
}

/** Reconnect: every device drops and picks up again. */
export async function restartLink(): Promise<void> {
  const status = await api()?.remoteRestart?.()
  if (status) useRemoteLink.setState({ status, devices: status.devices })
}

/** Forget connected devices: a new code; the old one stops working. */
export async function forgetDevices(): Promise<void> {
  const status = await api()?.remoteForget?.()
  if (status) useRemoteLink.setState({ status, devices: [] })
}

export async function refreshStatus(): Promise<void> {
  const status = await api()?.remoteStatus?.()
  if (status) useRemoteLink.setState({ status })
}

// Follow the setting: on → start, off → stop (also at start-up, once prefs are in)
if (typeof window !== 'undefined' && typeof window.electronAPI?.remoteStart === 'function') {
  let was = false
  useStore.subscribe((s) => {
    if (s.tabletScreen === was) return
    was = s.tabletScreen
    void (was ? startLink() : stopLink())
  })
}
