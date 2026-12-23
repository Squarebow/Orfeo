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
import type { ToTablet, RemoteAction } from '../protocol'

export type LinkPhase = 'connecting' | 'live' | 'reconnecting' | 'badKey'

export const useTabletLink = create<{ phase: LinkPhase; offsetMs: number; songVersion: number; lastMsgAt: number }>(() => ({
  phase: 'connecting', offsetMs: 0, songVersion: 0, lastMsgAt: 0,
}))

const KEY_STORE = 'orfeo-remote-key'
const ID_STORE = 'orfeo-remote-id'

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

const key = remoteKey()
const q = (path: string) => `${path}${path.includes('?') ? '&' : '?'}k=${encodeURIComponent(key)}`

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
      const r = await fetch(q('/time'), { cache: 'no-store' })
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
async function loadSong(v: number): Promise<void> {
  try {
    const r = await fetch(q('/song'), { cache: 'no-store' })
    if (r.status === 403) { useTabletLink.setState({ phase: 'badKey' }); return }
    const body = await r.json() as { v: number; song: unknown }
    if (body.v < useTabletLink.getState().songVersion) return   // an older one, late
    useStore.setState({ midi: decode(body.song) as any })
    useTabletLink.setState({ songVersion: Math.max(v, body.v) })
  } catch { /* the next song notice or reconnect tries again */ }
}

/** Fields written by the computer that this page must never take over */
const LOCAL_ONLY = new Set(['currentTime', 'keyboardTopY'])

function onMessage(raw: string): void {
  let msg: ToTablet
  try { msg = JSON.parse(raw) } catch { return }
  useTabletLink.setState({ lastMsgAt: Date.now() })
  switch (msg.t) {
    case 'hello':
      if (msg.words || msg.lang) applyLanguage(msg.lang, msg.words)
      return
    case 'song': void loadSong(msg.v); return
    case 'state': {
      const store = MIRRORED[msg.store]
      if (!store) return
      const patch = decode(msg.patch) as Record<string, unknown>
      for (const k of LOCAL_ONLY) delete patch[k]
      store.setState(patch)
      return
    }
    case 'clock': onClock(msg.clock); return
    case 'hit': pushRemoteHit({ midi: msg.midi, color: msg.color }); return
  }
}

// ── Connecting, and reconnecting by itself ─────────────────────────────────
let es: EventSource | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null

async function connect(): Promise<void> {
  if (!key) { useTabletLink.setState({ phase: 'badKey' }); return }
  es?.close()
  await measureOffset()
  if (useTabletLink.getState().phase === 'badKey') return
  const src = new EventSource(q(`/events?id=${deviceId()}`))
  es = src
  src.onopen = () => useTabletLink.setState({ phase: 'live' })
  src.onmessage = (e) => onMessage(e.data)
  src.onerror = () => {
    if (es !== src) return
    src.close()
    es = null
    // a closed stream: stop the notes where they are, try again shortly
    if (clock) clock = { ...clock, songTime: shownTime(Date.now()), at: Date.now() + offset, playing: false }
    corr = 0
    useTabletLink.setState((s) => ({ phase: s.phase === 'badKey' ? 'badKey' : 'reconnecting' }))
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = setTimeout(() => void connect(), 1500)
  }
}

export function startTabletLink(): void {
  requestAnimationFrame(tick)
  void connect()
  // the clocks drift apart slowly: measure again now and then
  setInterval(() => { if (useTabletLink.getState().phase === 'live') void measureOffset(3) }, 10_000)
  // back from sleep or another app: reconnect at once rather than waiting
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && useTabletLink.getState().phase !== 'live') void connect()
  })
}
