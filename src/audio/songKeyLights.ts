// ── Lighting the on-screen keys while a song plays (all three engines) ──────
// One copy for General MIDI, Studio and Native. A key struck again while it is
// still lit goes dark for a moment just before the new strike, as a hand lifting
// off it would, so three short notes don't look like one long one (#80).
import { useStore } from '../store'
import { pushHitEffect } from '../utils/hitEffectQueue'
import { restrikeGap, RESTRIKE_GAP_MS } from '../utils/restrikeGap'

const _offTimers = new Map<number, ReturnType<typeof setTimeout>>()
const _litAt = new Map<number, number>()
const _late = new Set<ReturnType<typeof setTimeout>>()

function dark(midi: number) {
  const { activeKeys, activeKeyColors } = useStore.getState()
  const k = new Set(activeKeys); k.delete(midi)
  const c = new Map(activeKeyColors); c.delete(midi)
  useStore.setState({ activeKeys: k, activeKeyColors: c })
}

/** Light a key for durMs, then put it out */
export function lightKey(midi: number, color: string, durMs: number) {
  const prev = _offTimers.get(midi)
  if (prev) clearTimeout(prev)
  const { activeKeys, activeKeyColors } = useStore.getState()
  const k = new Set(activeKeys); k.add(midi)
  const c = new Map(activeKeyColors); c.set(midi, color)
  useStore.setState({ activeKeys: k, activeKeyColors: c })
  pushHitEffect(midi, color)
  _litAt.set(midi, performance.now())
  _offTimers.set(midi, setTimeout(() => { _offTimers.delete(midi); _litAt.delete(midi); dark(midi) }, Math.max(50, durMs)))
}

function lift(midi: number, litAt: number) {
  if (_litAt.get(midi) !== litAt) return             // struck again or out by itself meanwhile
  if (useStore.getState().midiHeldKeys.has(midi)) return   // the player is holding it
  clearTimeout(_offTimers.get(midi))
  _offTimers.delete(midi); _litAt.delete(midi)
  dark(midi)
}

/** Plan the short dark moment before a strike that comes in strikeMs.
 *  Returns the timer, for the engine to cancel with its others. */
export function planLift(midi: number, strikeMs: number): ReturnType<typeof setTimeout> | null {
  const at = strikeMs - RESTRIKE_GAP_MS
  if (at <= 0) return null
  return setTimeout(() => {
    const litAt = _litAt.get(midi)
    if (litAt === undefined) return
    const gap = restrikeGap(performance.now() - litAt + RESTRIKE_GAP_MS)
    if (!gap) return
    if (gap === RESTRIKE_GAP_MS) { lift(midi, litAt); return }
    const t = setTimeout(() => { _late.delete(t); lift(midi, litAt) }, RESTRIKE_GAP_MS - gap)
    _late.add(t)
  }, at)
}

/** Every key out, nothing pending */
export function clearKeyLights() {
  _offTimers.forEach(t => clearTimeout(t)); _offTimers.clear()
  _late.forEach(t => clearTimeout(t)); _late.clear()
  _litAt.clear()
  useStore.setState({ activeKeys: new Set(), activeKeyColors: new Map() })
}
