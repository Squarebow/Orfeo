// ── Keep the tablet's screen on while practising ────────────────────────────
// The Screen Wake Lock is the proper way, but browsers allow it only on secure
// (https) pages, and Orfeo's page comes over plain http on the home network.
// The fallback: a tiny video with a silent sound track, started by a tap. Phones
// only stay awake for a video that counts as being watched, so it must be:
//  - NOT muted (Safari and Chrome both ignore a muted one this small);
//  - NOT `loop` (Safari never keeps the screen on for a looping video), and it
//    must never end: it's sent back to its start shortly before the end.
// Low Power Mode (iPhone) and battery saving can stop that video: the page then
// says so (`useAwake.stopped`), and the next tap starts it again.
import { create } from 'zustand'
import { nearEnd, videoStopped, missesBeforeNote, isAppleTouch } from './awakeRules'

export const useAwake = create<{ stopped: boolean }>(() => ({ stopped: false }))

let lock: { release: () => Promise<void> } | null = null
let video: HTMLVideoElement | null = null
let videoWanted = false
let watch: ReturnType<typeof setInterval> | null = null
let lastTime = -1
let misses = 0
const WATCH_MS = 4000
const APPLE = isAppleTouch(navigator.userAgent, navigator.platform, navigator.maxTouchPoints ?? 0)

const replay = () => { if (videoWanted && video?.paused) void video.play().catch(() => {}) }
// a hidden page stops the video: start it again when it's back (allowed once a tap has started it)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') replay() })
// a tap may start what the system wouldn't start by itself. The finger lifting, not
// landing: only that counts as a tap that may start sound on a touch screen
for (const e of ['touchend', 'click']) document.addEventListener(e, replay, { capture: true })

function check() {
  if (!video) return
  const now = video.currentTime
  const stopped = videoStopped({ wanted: videoWanted, visible: document.visibilityState === 'visible', paused: video.paused, before: lastTime, now })
  lastTime = now
  if (!stopped) { misses = 0; if (useAwake.getState().stopped) useAwake.setState({ stopped: false }); return }
  misses++
  replay()
  // a miss or two can be the moment the page came back, or another sound on the phone
  if (misses >= missesBeforeNote(APPLE) && !useAwake.getState().stopped) useAwake.setState({ stopped: true })
}

export async function keepAwake(): Promise<'lock' | 'video' | 'none'> {
  try {
    const wl = (navigator as any).wakeLock
    if (wl && window.isSecureContext) {
      lock = await wl.request('screen')
      // the lock goes when the page is hidden: ask again when it's back
      document.addEventListener('visibilitychange', async () => {
        if (document.visibilityState === 'visible') { try { lock = await wl.request('screen') } catch {} }
      })
      return 'lock'
    }
  } catch { /* the video below */ }
  try {
    if (!video) {
      const v = video = Object.assign(document.createElement('video'), { src: '/remote-awake.mp4', playsInline: true })
      v.setAttribute('playsinline', '')
      v.addEventListener('timeupdate', () => { if (nearEnd(v.currentTime, v.duration)) v.currentTime = 0 })
      v.addEventListener('ended', () => { v.currentTime = 0; replay() })
    }
    Object.assign(video.style, { position: 'fixed', width: '1px', height: '1px', opacity: '0.01', pointerEvents: 'none', left: '0', top: '0' })
    if (!video.isConnected) document.body.appendChild(video)
    videoWanted = true
    watch ??= setInterval(check, WATCH_MS)
    await video.play()
    return 'video'
  } catch {
    // an iPhone says no at once in Low Power Mode; elsewhere one refusal means little: check() keeps looking
    if (APPLE) useAwake.setState({ stopped: true })
    return 'none'
  }
}

export function letSleep(): void {
  void lock?.release(); lock = null
  videoWanted = false
  video?.pause()
  if (watch) { clearInterval(watch); watch = null }
  misses = 0
  useAwake.setState({ stopped: false })
}
