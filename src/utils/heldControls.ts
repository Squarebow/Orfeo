// ── What each keyboard's pedals and wheels are doing right now ───────────────
// Numbers are MIDI controllers; -1 is the pitch wheel, -2 key pressure. When a
// keyboard goes away (unplugged, no longer listened to), only what IT left
// down goes back, and to where another keyboard still holds it, if one does.
const NEUTRAL: Record<number, number> = { 64: 0, 66: 0, 67: 0, 1: 0, 11: 127, 7: 127, [-1]: 8192, [-2]: 0 }

export class HeldControls {
  private by = new Map<string, Map<number, number>>()

  set(keyboard: string, control: number, value: number): void {
    let m = this.by.get(keyboard)
    if (!m) { m = new Map(); this.by.set(keyboard, m) }
    m.set(control, value)
  }
  clear(): void { this.by.clear() }
  keyboards(): string[] { return [...this.by.keys()] }
  /** Whether any keyboard holds this pedal down */
  isDown(control: number): boolean { return [...this.by.values()].some(m => (m.get(control) ?? 0) >= 64) }

  /** Forgets one keyboard (or all of them) and says what to send: each control
   *  it had moved, back to rest, or to what another keyboard still holds */
  release(keyboard?: string): Array<[control: number, value: number]> {
    const gone = keyboard === undefined ? [...this.by.values()] : [this.by.get(keyboard) ?? new Map<number, number>()]
    if (keyboard === undefined) this.by.clear(); else this.by.delete(keyboard)
    const send = new Map<number, number>()
    for (const m of gone) for (const [c, v] of m) {
      const rest = NEUTRAL[c]
      if (rest === undefined || v === rest) continue
      const other = [...this.by.values()].map(o => o.get(c)).find(o => o !== undefined && o !== rest)
      send.set(c, other ?? rest)
    }
    return [...send]
  }
}
