/** A note's length as musicians write it: 1/4, 3/8 (a dotted quarter), 1/12 (an
 *  eighth in a triplet). From a whole note up it counts in quarters: 4/4, 6/4.
 *  A length on no such value shows the nearest 32nd with ≈. */
export function noteLengthLabel(ticks: number, ppq: number): string {
  const whole = ticks / (ppq * 4)
  for (const d of [1, 2, 4, 8, 16, 32, 64, 3, 6, 12, 24, 48]) {
    const n = Math.round(whole * d)
    if (n > 0 && Math.abs(whole - n / d) * ppq * 4 <= Math.max(1, ppq / 96)) return whole >= 0.99 && d < 4 && Number.isInteger(n * 4 / d) ? `${n * 4 / d}/4` : `${n}/${d}`
  }
  let n = Math.round(whole * 32), d = 32
  if (n < 1) return '< 1/32'
  while (n % 2 === 0 && d > 4) { n /= 2; d /= 2 }
  return `≈ ${n}/${d}`
}
