// ── Keep-awake rules, kept apart from the page so they can be tested ────────

// iPhone and iPad. An iPad's Safari calls itself a Mac; only touch tells them apart.
export function isAppleTouch(ua: string, platform: string, touchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && touchPoints > 1)
}

// Time to send the silent video back to its start: it must never reach its end
export const nearEnd = (now: number, duration: number): boolean => duration > 0 && now > duration - 3

// How many looks in a row (4 s apart) the video may stand still before the page says so.
// Low Power Mode is the one sure cause (iPhone); elsewhere it's often back by itself.
export const missesBeforeNote = (apple: boolean): number => (apple ? 2 : 4)

// The silent video is meant to play and the page is in front, but it stands still:
// the system stopped it (Low Power Mode on an iPhone, battery saving elsewhere).
export function videoStopped(s: { wanted: boolean; visible: boolean; paused: boolean; before: number; now: number }): boolean {
  if (!s.wanted || !s.visible) return false
  return s.paused || s.now === s.before
}
