// ── The tablet's side of the link ───────────────────────────────────────────
// Listens to the computer (server-sent events), fetches the song when it changes,
// writes what arrives into this page's own copies of Orfeo's stores, and moves
// the song's time every frame on its own clock (remote/clock.ts), so a Wi-Fi
// hiccup never makes the notes stutter. Presses go back as small POSTs.
import { create } from 'zustand'
import { useStore } from '../../store'
import { pushRemoteHit } from '../../utils/hitEffectQueue'
import { applyLanguage } from '../../utils/i18n'
import { decode } from '../mirror'
import { clockOffset, songTimeAt, retarget, nextCorrection, type ClockMsg, type ClockSample } from '../clock'
import { MIRRORED } from '../stores'
import { lockMirrored, applyMirrored, SongVersions } from './viewerStores'
import { cleanName } from '../deviceName'
import type { ToTablet, RemoteAction } from '../protocol'

export type LinkPhase = 'connecting' | 'live' | 'reconnecting' | 'badKey'

export const useTabletLink = create<{ phase: LinkPhase; offsetMs: number; songVersion: number; lastMsgAt: number; name: string }>(() => ({
  phase: 'connecting', offsetMs: 0, songVersion: 0, lastMsgAt: 0, name: '',
}))

const KEY_STORE = 'orfeo-remote-key'
const ID_STORE = 'orfeo-remote-id'
const NAME_STORE = 'orfeo-remote-name'

/** The key from the code (kept, so the home-screen icon still works without it in the address). */
export function remoteKey(): string {
  const fromUrl = new URLSearchParams(location.search).get('k')
  if (fromUrl) { try { localStorage.setItem(KEY_STORE, fromUrl) } catch {} ; return fromUrl }
  try { return localStorage.getItem(KEY_STORE) ?? '' } catch { return '' }
}
// one name per open page (kept through a reload or reconnect, so Orfeo never counts it
// twice); per page, not per device, so two pages on one tablet don't knock each other off
function deviceId(): string {
  try {
    let id = sessionStorage.getItem(ID_STORE)
    if (!id) { id = Math.random().toString(36).slice(2, 10); sessionStorage.setItem(ID_STORE, id) }
    return id
  } catch { return Math.random().toString(36).slice(2, 10) }
}

const pageId = deviceId()

/** The name typed on this device, kept for next time. */
function typedName(): string { try { return cleanName(localStorage.getItem(NAME_STORE) ?? '') } catch { return '' } }
export async function nameDevice(typed: string): Promise<void> {
  const name = cleanName(typed)
  if (name === useTabletLink.getState().name) return
  try { if (name) localStorage.setItem(NAME_STORE, name); else localStorage.removeItem(NAME_STORE) } catch {}
  if (name) useTabletLink.setState({ name })
  // Orfeo out of reach: it hears the new name when this page connects again
  try { await fetchWithin(q(`/name?id=${pageId}&name=${encodeURIComponent(name)}`), 5000, { method: 'POST' }) } catch {}
}

const key = remoteKey()
const q = (path: string) => `${path}${path.includes('?') ? '&' : '?'}k=${encodeURIComponent(key)}`

/** a request that gives up after `ms` (a half-dead Wi-Fi never answers at all) */
function fetchWithin(url: string, ms: number, init: RequestInit = {}): Promise<Response> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  return fetch(url, { ...init, signal: ctl.signal }).finally(() => clearTimeout(t))
}

/** The six numbers typed instead of scanning: the key comes back, and the page starts over with it. */
export async function pairWith(pin: string): Promise<'ok' | 'wrong' | 'wait' | 'offline'> {
  try {
    const r = await fetchWithin(`/pair?pin=${encodeURIComponent(pin)}`, 5000, { cache: 'no-store' })
    if (r.status === 429) return 'wait'
    if (!r.ok) return 'wrong'
    const { key: k } = await r.json() as { key: string }
    try { localStorage.setItem(KEY_STORE, k) } catch {}
    location.replace(`/?k=${encodeURIComponent(k)}`)
    return 'ok'
  } catch { return 'offline' }
}

export function press(a: RemoteAction): void {
  void fetch(q('/act'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a), keepalive: true }).catch(() => {})
}

// ── The clock ───────────────────────────────────────────────────────────────
let clock: ClockMsg | null = null
let offset = 0
let corr = 0
let lastFrame = 0
let samples: ClockSample[] = []

async function measureOffset(rounds = 6): Promise<void> {
  const got: ClockSample[] = []
  for (let i = 0; i < rounds; i++) {
    const sent = Date.now()
    try {
      const r = await fetchWithin(q('/time'), 2000, { cache: 'no-store' })
      if (r.status === 403) { useTabletLink.setState({ phase: 'badKey' }); return }
      const { at } = await r.json()
      got.push({ sent, serverAt: at, received: Date.now() })
    } catch { /* next round */ }
  }
  if (!got.length) return
  samples = [...samples, ...got].slice(-24)
  offset = clockOffset(samples)
  useTabletLink.setState({ offsetMs: Math.round(offset) })
}

function shownTime(now: number): number {
  return clock ? songTimeAt(clock, now, offset) + corr : useStore.getState().currentTime
}

function tick(now: number): void {
  const dt = lastFrame ? now - lastFrame : 16
  lastFrame = now
  if (clock) {
    corr = nextCorrection(corr, dt, clock.rate, clock.playing)
    const t = Math.max(0, songTimeAt(clock, Date.now(), offset) + corr)
    const s = useStore.getState()
    if (Math.abs(s.currentTime - t) > 1e-4) useStore.setState({ currentTime: t })
  }
  requestAnimationFrame(tick)
}

function onClock(next: ClockMsg): void {
  const now = Date.now()
  const before = shownTime(now)
  const prev = clock
  clock = next
  const target = songTimeAt(next, now, offset)
  // keep a playing picture smooth; a pause or a seek shows at once
  corr = prev && prev.playing && next.playing ? retarget(before, target) : 0
}

// ── Messages ────────────────────────────────────────────────────────────────
const songs = new SongVersions()
let songRetry: ReturnType<typeof setTimeout> | null = null

async function loadSong(v: number, attempt = 0): Promise<void> {
  if (songRetry) { clearTimeout(songRetry); songRetry = null }
  try {
    const r = await fetchWithin(q('/song'), 15_000, { cache: 'no-store' })
    if (r.status === 403) { useTabletLink.setState({ phase: 'badKey' }); return }
    if (!r.ok) throw new Error(String(r.status))
    const body = await r.json() as { v: number; song: unknown }
    if (!songs.accept(body.v)) return   // an older one, late
    useStore.setState({ midi: decode(body.song) as any })
    useTabletLink.setState({ songVersion: songs.current })
  } catch {
    // a busy Wi-Fi: try again shortly, until this song (or a newer one) is here
    if (es && songs.wanted(v)) songRetry = setTimeout(() => { if (songs.wanted(v)) void loadSong(v, attempt + 1) }, Math.min(5000, 500 * 2 ** attempt))
  }
}

function onMessage(raw: string): void {
  let msg: ToTablet
  try { msg = JSON.parse(raw) } catch { return }
  useTabletLink.setState({ lastMsgAt: Date.now() })
  switch (msg.t) {
    case 'hello':
      // a new link: Orfeo may have restarted, and its song count with it
      songs.hello()
      if (msg.words || msg.lang) applyLanguage(msg.lang, msg.words)
      return
    case 'song': if (songs.wanted(msg.v)) void loadSong(msg.v); return
    case 'state': {
      const store = MIRRORED[msg.store]
      if (!store) return
      applyMirrored(msg.store, decode(msg.patch) as Record<string, unknown>)
      return
    }
    case 'clock': onClock(msg.clock); return
    case 'you': useTabletLink.setState({ name: msg.name }); return
    case 'hit': pushRemoteHit({ midi: msg.midi, color: msg.color }); return
  }
}

// ── Connecting, and reconnecting by itself ─────────────────────────────────
let es: EventSource | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
let connecting = false

/** One connection at a time: a second call while one is on its way does nothing
 *  (two would share this page's name, and the computer would keep swapping them). */
async function connect(): Promise<void> {
  if (connecting) return
  if (!key) { useTabletLink.setState({ phase: 'badKey' }); return }
  connecting = true
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
  es?.close()
  es = null
  try { await measureOffset() } finally { connecting = false }
  if (useTabletLink.getState().phase === 'badKey') return
  const src = new EventSource(q(`/events?id=${pageId}&name=${encodeURIComponent(typedName())}&touch=${navigator.maxTouchPoints > 1 ? 1 : 0}`))
  es = src
  src.onopen = () => useTabletLink.setState({ phase: 'live', lastMsgAt: Date.now() })
  src.onmessage = (e) => onMessage(e.data)
  src.onerror = () => {
    src.close()   // never let the browser bring an old one back by itself
    if (es !== src) return
    lost()
  }
}

/** The link is gone: stop the notes where they are, try again shortly. */
function lost(): void {
  es?.close()
  es = null
  if (clock) clock = { ...clock, songTime: shownTime(Date.now()), at: Date.now() + offset, playing: false }
  corr = 0
  useTabletLink.setState((s) => ({ phase: s.phase === 'badKey' ? 'badKey' : 'reconnecting' }))
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = setTimeout(() => void connect(), 1500)
}

// The computer sends the time at least once a second; four seconds of nothing
// means the Wi-Fi dropped without saying so
const SILENT_MS = 4000

export function startTabletLink(): void {
  lockMirrored()   // what the computer sends is only shown here, never changed (viewerStores.ts)
  requestAnimationFrame(tick)
  setInterval(() => {
    const s = useTabletLink.getState()
    if (s.phase === 'live' && Date.now() - s.lastMsgAt > SILENT_MS) lost()
  }, 1000)
  void connect()
  // the clocks drift apart slowly: measure again now and then
  setInterval(() => { if (useTabletLink.getState().phase === 'live') void measureOffset(3) }, 10_000)
  // back from sleep or another app: reconnect at once rather than waiting
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && useTabletLink.getState().phase !== 'live') void connect()
  })
}
