// ── The tablet's clock: where the song is, without waiting for every message ──
// The computer sends where its picture is (`songTime`, output delay already in)
// whenever play, pause, a seek or the tempo changes, plus once a second. The
// tablet works out how far apart the two clocks are, then each frame computes
// where the song is on its own clock, so a Wi-Fi hiccup never stalls the notes.
// Small disagreements are eased in over a few frames; a real jump (a seek) snaps.

/** What the computer sends about time. `at` is the computer's Date.now() (ms). */
export interface ClockMsg { playing: boolean; songTime: number; rate: number; at: number }

/** One round trip: tablet clock when sent and received, computer clock in between (all ms). */
export interface ClockSample { sent: number; serverAt: number; received: number }

/** Bigger jumps than this are a seek, not drift: show them at once. */
const SNAP_SEC = 0.5
/** How quickly a small correction fades (ms): about 95 % gone after 3×. */
const EASE_MS = 70

/** computerNow ≈ tabletNow + offset. The fastest round trip is the most honest one. */
export function clockOffset(samples: ClockSample[]): number {
  if (!samples.length) return 0
  let best = samples[0]
  for (const s of samples) if (s.received - s.sent < best.received - best.sent) best = s
  return best.serverAt - (best.sent + best.received) / 2
}

/** Where the song is (s) at tablet time `tabletNow` (ms). Never before the message's own place. */
export function songTimeAt(clock: ClockMsg, tabletNow: number, offset: number): number {
  if (!clock.playing) return clock.songTime
  const elapsed = Math.max(0, tabletNow + offset - clock.at) / 1000
  return clock.songTime + elapsed * clock.rate
}

/** A new target arrived: the correction that keeps the shown place where it was (0 = snap). */
export function retarget(shownNow: number, newTargetNow: number): number {
  const corr = shownNow - newTargetNow
  return Math.abs(corr) > SNAP_SEC ? 0 : corr
}

/** The correction one frame later. While playing, a tablet that is ahead slows down
 *  instead of stepping back: the shown place still moves forward at least at half speed. */
export function nextCorrection(corr: number, dtMs: number, rate: number, playing: boolean): number {
  if (!playing) return 0
  let next = corr * Math.exp(-dtMs / EASE_MS)
  if (corr > 0) {
    const maxDrop = (dtMs / 1000) * rate * 0.5
    next = Math.max(next, corr - maxDrop)
  }
  return next
}

/** Off course by more than this (s): the computer tells the tablet at once. */
const DRIFT_SEC = 0.04
/** Said again at least this often (ms), so a lost message never lasts. */
const HEARTBEAT_MS = 1000

/** Should the computer send its clock now? `last` = what it sent last (null = nothing yet). */
export function clockNeedsSend(last: ClockMsg | null, now: ClockMsg): boolean {
  if (!last) return true
  if (last.playing !== now.playing || last.rate !== now.rate) return true
  if (now.at - last.at >= HEARTBEAT_MS) return true
  const predicted = songTimeAt(last, now.at, 0)
  return Math.abs(now.songTime - predicted) > DRIFT_SEC
}
