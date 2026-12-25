import { useStore } from '../store'
import { handPaletteVersion } from './handPalette'
import { shownColour } from '../theme/noteShades'

// ── Shared hit-effect trigger queue (Phase 2: Note-Hit Visual Effects) ───────
// lightKey() (useAudioEngine.ts / useSamplesEngine.ts) is the single existing
// trigger point for "a note just sounded" — same moment used for the key
// glow. Reusing it here means the hit effect can never drift out of sync
// with audio: there's no second clock, just one more subscriber to the same
// event. PianoRoll drains this once per frame and spawns the configured
// effect at the corresponding key's X position and the current hit line's Y.
//
// Module-level plain array, not Zustand state — this can fire many times per
// frame on a dense chord, and doesn't need to trigger a React re-render on
// every push (matches the existing _lightSchedule/_keyTimers convention).

export interface HitEffectEvent {
  midi: number
  color: string
}

let _queue: HitEffectEvent[] = []

// ── Resolve --text-amber to a real hex string, once, cached ──────────────────
// Events pushed here end up in PianoRoll's parseInt(hit.color.replace('#',''), 16)
// for PixiJS's numeric fill color — a var() string can't be parsed as hex there,
// so the "no track color" fallback used by useAudioEngine.ts / useSamplesEngine.ts
// resolves the token to a literal hex once instead of hardcoding it a second time.
// Same rationale as PianoRoll.tsx's resolvePianoRollColorsFromCSS().
let _amberHex: string | null = null
export function amberHex(): string {
  if (!_amberHex) {
    _amberHex = getComputedStyle(document.documentElement).getPropertyValue('--roll-amber').trim() || '#e8a027'
  }
  return _amberHex
}

// ── Resolve any var(--token) string to its literal hex, cached per token ─────
// resolveHandAwareColor() (handColors.ts) returns HAND_LH_CSS/HAND_RH_CSS —
// raw 'var(--hand-lh)' strings — which is correct for the DOM-rendered
// keyboard glow (CSS resolves it natively) but not for PixiJS's
// parseInt(color.replace('#',''), 16), which turns an unresolved var()
// string into NaN. NaN fed to Graphics.fill/stroke throws every GSAP tick —
// silent-looking bug in dev (console noise), effect-flood crash in a
// packaged build. Resolved once here so every caller of pushHitEffect is
// covered without touching each color source individually.
const _cssVarHex = new Map<string, string>()
let _cssVarHexVersion = 0
function resolveCssColor(color: string): string {
  const m = /^var\((--[\w-]+)\)$/.exec(color)
  // a track's or note name's colour carries its plain hex: the shade shown on this theme's note area
  if (!m) return shownColour(/#[0-9a-f]{6}/i.exec(color)?.[0] ?? color)
  // the user changed their hand colours — --hand-lh/--hand-rh resolve anew
  if (_cssVarHexVersion !== handPaletteVersion()) { _cssVarHex.clear(); _cssVarHexVersion = handPaletteVersion() }
  const token = m[1]
  let hex = _cssVarHex.get(token)
  if (!hex) {
    hex = getComputedStyle(document.documentElement).getPropertyValue(token).trim() || '#e8a027'
    _cssVarHex.set(token, hex)
  }
  return hex
}

// Called from lightKey() itself, so every lighting call site (scheduled
// playback notes and manual click-preview) is covered automatically. No-ops
// entirely when the setting is off — "skip all effect instantiation, not
// just hide it" — so there's a single gate here rather than one at every
// call site.
// The tablet link (remote/computerLink.ts) passes each hit on to a tablet
let _onHit: ((e: HitEffectEvent) => void) | null = null
export function onHitEffect(fn: ((e: HitEffectEvent) => void) | null): void { _onHit = fn }

export function pushHitEffect(midi: number, color: string): void {
  if (!useStore.getState().hitEffectsEnabled) return
  const e = { midi, color: resolveCssColor(color) }
  _queue.push(e)
  _onHit?.(e)
}

/** The tablet page: a hit the computer saw, drawn here too. */
export function pushRemoteHit(e: HitEffectEvent): void { _queue.push(e) }

// Drained once per PianoRoll frame — returns and clears all pending events.
export function drainHitEffects(): HitEffectEvent[] {
  if (_queue.length === 0) return _queue
  const drained = _queue
  _queue = []
  return drained
}
