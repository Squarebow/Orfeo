// ── Loop by bar numbers, for practice mode's Loop pop-up (5. 12. review: a
// loop could only be made with Alt+drag). Bars count from 1, as on the score
// and the bar readout; bar n starts at barStarts[n - 1]. ────────────────────

/** The bar a moment falls in */
export function barAt(time: number, barStarts: number[]): number {
  let bar = 1
  for (let i = 0; i < barStarts.length; i++) { if (barStarts[i] <= time + 1e-6) bar = i + 1; else break }
  return bar
}

/** The bars a loop covers, first to last (a loop ending right on a bar line doesn't take that bar) */
export function barsOfLoop(start: number, end: number, barStarts: number[]): { from: number; to: number } {
  const from = barAt(start, barStarts)
  const to = barAt(Math.max(start, end - 1e-3), barStarts)
  return { from, to: Math.max(from, to) }
}

/** From the start of bar `from` to the end of bar `to` */
export function loopOfBars(from: number, to: number, barStarts: number[], duration: number): { start: number; end: number } {
  const n = Math.max(1, barStarts.length)
  const a = Math.min(Math.max(1, Math.round(from)), n)
  const b = Math.min(Math.max(a, Math.round(to)), n)
  return { start: barStarts[a - 1] ?? 0, end: barStarts[b] ?? duration }
}
