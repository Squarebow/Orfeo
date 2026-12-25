// ── Orfeo's default note colours, on any note area ────────────────────────────
// The colours were chosen for the dark note area. On a lighter one each of
// Orfeo's own colours is shown a little brighter or deeper, just enough to read
// (3:1) on both the white-key and the black-key lanes. A colour the user made
// is never touched; if it's too pale for the lanes the roll draws a thin edge.
//
// Shown only: a song, its saved colours and the settings always keep the plain
// colour. Canvases take shownColour(); page elements take shownCss(), which
// follows a theme change by itself.
import { contrast, luminance, mix } from './themes'
import { TRACK_COLOR_PALETTE, AUTO_TRACK_COLORS, PITCH_CLASS_COLORS } from '../utils/colors'
import { HAND_PRESETS, DEFAULT_HAND_LH, DEFAULT_HAND_RH } from '../utils/handPalette'

const MIN = 3.05
let _lanes: [string, string] = ['#171720', '#0d0d12']
let _light = false

export function setNoteGround(whiteLane: string, blackLane: string): void {
  _lanes = [whiteLane, blackLane]
  _light = luminance(whiteLane) > 0.3
}
/** The note area is light: glows are drawn plainly, dimming goes towards the area's own colour */
export const lightNotes = () => _light

// On a light note area the instruments' and note names' colours would all end at the same depth and
// start to look alike, so these are chosen by hand: some deeper, some more vivid.
const LIGHT_SHADES: Record<string, string> = {
  '#2dd4bf': '#0f7f73', '#5b9bd5': '#1a76b8', '#7fae6f': '#4f8a3c', '#a78bfa': '#7b52e0', '#b5c45a': '#6f7d00',
  '#c47bb8': '#a33c94', '#8f8f6a': '#5c5c46', '#e8d77a': '#8f6b00', '#d6b8e8': '#5e3a78',
  // the twelve note names, C to B: the same hues, vivid instead of muddy
  '#cfd17a': '#7d7a00', '#ebb3f7': '#a43fc4', '#7ae2c0': '#0d8560', '#ffadad': '#c93f3f', '#78d8ff': '#0b7fb8', '#f0c374': '#a36a00',
  '#c9beff': '#6d55d8', '#a4dd98': '#3c8a2a', '#ffadd5': '#c43a86', '#65e0e7': '#008489', '#ffb589': '#b8570f', '#a0ccff': '#3573cf',
}

/** A colour moved towards white or black until it reads on both lanes */
export function shadeFor(hex: string, lanes: readonly string[]): string {
  const ok = (h: string) => lanes.every(l => contrast(h, l) >= MIN)
  if (ok(hex)) return hex
  const light = luminance(lanes[0]) > 0.18, chosen = light ? LIGHT_SHADES[hex.toLowerCase()] : undefined
  if (chosen) hex = chosen
  if (ok(hex)) return hex
  const far = light ? '#000000' : '#ffffff'
  for (let a = 0.02; a <= 1.0001; a += 0.02) { const h = mix(hex, far, Math.min(1, a)); if (ok(h)) return h }
  return mix(hex, far, 1)
}

let _own: Set<string> | null = null
/** Every colour Orfeo gives by itself, or offers ready-made */
export function orfeoColours(): Set<string> {
  return _own ??= new Set([...TRACK_COLOR_PALETTE, ...AUTO_TRACK_COLORS, ...PITCH_CLASS_COLORS, DEFAULT_HAND_LH, DEFAULT_HAND_RH,
    ...HAND_PRESETS.flatMap(p => [p.lh, p.rh])].map(c => c.toLowerCase()))
}

/** The hex a note, meter or mark in this colour is drawn with now */
export function shownColour(hex: string): string {
  return orfeoColours().has(hex.toLowerCase()) ? shadeFor(hex, _lanes) : hex
}
/** The same for page elements: a colour that changes with the theme */
export function shownCss(hex: string): string {
  const h = hex.toLowerCase()
  return orfeoColours().has(h) ? `var(--nc-${h.slice(1)}, ${hex})` : hex
}
/** A mark on the note area (the practice review's), readable on it */
export const shownMark = (hex: string) => shadeFor(hex, _lanes)
/** Too pale for the lanes: the roll gives it a thin edge */
export const needsEdge = (hex: string) => _light && _lanes.some(l => contrast(hex, l) < 2.9)

export function paintNoteShades(): void {
  const root = document.documentElement.style
  for (const h of orfeoColours()) {
    const s = shadeFor(h, _lanes)
    if (s === h) root.removeProperty(`--nc-${h.slice(1)}`); else root.setProperty(`--nc-${h.slice(1)}`, s)
  }
}
