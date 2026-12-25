// How long a key stays dark before it is struck again, by the time between the
// two strikes. Quick repeats share the time half lit, half dark; two tracks
// playing one note a hair apart are a single strike, no gap.
export const RESTRIKE_GAP_MS = 80
const SAME_STRIKE_MS = 60

export function restrikeGap(betweenMs: number): number {
  return betweenMs < SAME_STRIKE_MS ? 0 : Math.min(RESTRIKE_GAP_MS, betweenMs / 2)
}
