// ── Keep the tablet's screen on while practising ────────────────────────────
// The Screen Wake Lock is the proper way, but browsers allow it only on secure
// (https) pages, and Orfeo's page comes over plain http on the home network.
// The usual fallback: a tiny silent video playing in a loop, started by a tap.
let lock: { release: () => Promise<void> } | null = null
let video: HTMLVideoElement | null = null
let videoWanted = false
// a hidden page stops the video: start it again when it's back (a muted video may play without a tap)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && videoWanted && video?.paused) void video.play().catch(() => {})
})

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
    video ??= Object.assign(document.createElement('video'), { src: '/remote-awake.mp4', loop: true, muted: true, playsInline: true })
    video.setAttribute('playsinline', ''); video.setAttribute('muted', '')
    Object.assign(video.style, { position: 'fixed', width: '1px', height: '1px', opacity: '0.01', pointerEvents: 'none', left: '0', top: '0' })
    if (!video.isConnected) document.body.appendChild(video)
    await video.play()
    videoWanted = true
    return 'video'
  } catch { return 'none' }
}

export function letSleep(): void {
  void lock?.release(); lock = null
  videoWanted = false
  video?.pause()
}
