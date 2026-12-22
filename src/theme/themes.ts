// ── Orfeo's colour themes ─────────────────────────────────────────────────────
// Each theme is six base colours (background, surface, line, text, quiet text,
// accent; Light adds the bright fill its buttons keep). Every frame colour in
// index.css is made from those six here, so a new theme is one short block.
//
// Themes colour the FRAME only (decided 18. 12. 2026): the note area behind the
// falling notes, the notes, hands, keys, track colours, VU meters and knobs are
// the same in every theme. Their tokens are simply not in themeTokens() below.
//
// 'today' is the dev-only reference: index.css exactly as it was in 2.0, no
// overrides, so Dev Tools can compare a theme against it on the same screen.
//
// Pure module (no DOM): electron/main.ts reads it for the window's own colours.
// The derive() step is the playground's (claude.ai artifact, 18. 12.), whose
// numbers passed WCAG 2.2 AA on every background; themeContrastTest.ts keeps
// them passing.

export type ThemeId = 'dark' | 'grey' | 'light'
export type ThemeKey = ThemeId | 'today'

export interface ThemeBase {
  bg: string      // the app floor
  sf: string      // panels, windows, cards
  line: string    // edges that show you a button or field
  text: string    // main text
  quiet: string   // labels and details
  acc: string     // highlights, also as text
  fill?: string   // filled buttons, when the accent is too dark for them (Light)
  borders2_0?: boolean  // keep 2.0's soft lines between things (Dark, the user's choice 22. 12.); framed elements get the soft edge in every theme
}

/** Soft edges (22. 12., the user's choice): every element framed by a neutral line gets a soft halo
 *  instead of a hard line. The halo is the theme's text colour, blurred; `peak` is how strong it is
 *  right at the element's edge (a blur of 5 px with 0.5 px spread), which is where it's measured. */
export const EDGE = { blur: 5, spread: 0.5, peak: 0.58 }
/** The halo colour (with its strength) whose edge reaches `min` contrast on every ground */
export function edgeGlow(colour: string, grounds: string[], min: number): string {
  for (let a = 0.1; a <= 1.0001; a += 0.01) {
    if (grounds.every(g => contrast(over(colour, g, Math.min(1, a) * EDGE.peak), g) >= min + 0.05)) return alpha(colour, Math.min(1, a))
  }
  return alpha(colour, 1)
}

/** The border tokens that `borders2_0` leaves to index.css (2.0's values) */
export const BORDER_TOKENS = ['--border', '--border2', '--border-row', '--border-popup', '--border-popover', '--state-hover-border', '--fader-tick-major', '--fader-tick-minor']
const BORDER_2_0 = '#1e1e28'   // index.css --border, the ground of the Explorers' root buttons

export const THEME_IDS: ThemeId[] = ['dark', 'grey', 'light']

export const THEME_BASES: Record<ThemeId, ThemeBase> = {
  // Charcoal & Amber: today's colours, only the faint lines and small grey text stronger
  dark:  { bg: '#0d0d12', sf: '#13131c', line: '#6d6d80', text: '#c6c8c8', quiet: '#94979e', acc: '#e8a027', borders2_0: true },
  // Graphite & Amber
  grey:  { bg: '#292929', sf: '#323232', line: '#8e8e8e', text: '#e6e6e6', quiet: '#b2b2b2', acc: '#eaa632' },
  // Paper & Deep amber: words in deep amber, filled buttons keep the bright amber
  light: { bg: '#ededec', sf: '#f8f8f7', line: '#82807c', text: '#32302f', quiet: '#605d5a', acc: '#8e4d00', fill: '#e8a027' },
}

export const isThemeId = (v: unknown): v is ThemeId => v === 'dark' || v === 'grey' || v === 'light'

// ── colour arithmetic ─────────────────────────────────────────────────────────
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const hex = (a: number[]) => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
const lin = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
export const luminance = (h: string) => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
/** WCAG contrast ratio of two #rrggbb colours */
export const contrast = (a: string, b: string) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
/** a + (b − a)·t, per channel */
export const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)) }
/** #rrggbb at an opacity, as #rrggbbaa */
export const alpha = (h: string, a: number) => h + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0')
/** what a see-through colour looks like on a ground */
export const over = (c: string, ground: string, a: number) => mix(ground, c, a)
const onColour = (h: string) => contrast('#141210', h) >= contrast('#ffffff', h) ? '#141210' : '#ffffff'

export const isDarkTheme = (c: ThemeBase) => luminance(c.sf) < 0.2

/** The shades made from the base colours (you never pick these) */
export function derive(c: ThemeBase) {
  const d = isDarkTheme(c), far = d ? '#ffffff' : '#000000', fill = c.fill || c.acc
  return {
    ...c, fill,
    tile:   d ? mix(c.sf, c.text, 0.045) : mix(c.sf, '#ffffff', 0.6),   // buttons, tiles, menus
    hv:     mix(c.sf, c.text, d ? 0.085 : 0.11),                      // hover: the hardest ground for text
    div:    mix(c.sf, c.line, d ? 0.42 : 0.4),                        // plain dividers, fainter than Line
    strong: mix(c.text, far, 0.7),                                    // values, active text
    tint:   mix(c.sf, fill, d ? 0.12 : 0.16),                         // selected, amber-tinted
    fillon: onColour(fill),                                           // text on a filled button
    good:   d ? '#7acb7a' : '#2c6e35',
    bad:    d ? '#f5988d' : '#b3261e',
    rowb:   mix(c.bg, d ? '#000000' : c.text, d ? 0.28 : 0.06),        // recessed rows and fields
  }
}
export type Derived = ReturnType<typeof derive>

// ── the note area: the same in every theme (only its lines are stronger than 2.0) ──
export const ROLL_LINES = { barline: '#6d6d80', octave: '#3a3a50', handEdge: '0.85' }

/** Every themed CSS variable for a theme. Tokens not listed keep index.css's value. */
export function themeTokens(c: ThemeBase): Record<string, string> {
  const c0 = c, all = themeTokensAll(c)
  if (c0.borders2_0) for (const k of BORDER_TOKENS) delete all[k]
  return all
}

function themeTokensAll(c: ThemeBase): Record<string, string> {
  const c0 = c
  const d = derive(c), dark = isDarkTheme(c), far = dark ? '#ffffff' : '#000000'
  const blue = dark ? '#8080cc' : '#4848a0'
  const blueText = dark ? mix(blue, '#ffffff', 0.35) : '#3e3e96'   // the merged badge's words, readable on its own tint
  // amber tints behind things come from the bright fill (a little stronger on Light,
  // where a faint tint on white disappears); edges, glows and words from the accent
  const tintA = (a: number) => alpha(d.fill, dark ? a : Math.min(1, a * 1.5))
  const accA = (a: number) => alpha(d.acc, a)
  // an amber tint that amber words sit on (selected buttons, on the panel or on a tile): as strong as asked, but never so strong the words stop reading
  const wordTint = (a: number) => {
    let x = dark ? a : Math.min(1, a * 1.5)
    while (x > 0.02 && Math.min(...[d.sf, d.bg, d.tile].map(g => contrast(d.acc, over(d.fill, g, x)))) < 4.7) x -= 0.005
    return alpha(d.fill, x)
  }
  const shade = mix(d.bg, d.sf, 0.6)
  // a softer accent or text that still reads: the faintest mix towards the ground that keeps `min`
  const soft = (fg: string, want: number, min: number) => {
    for (let a = want; a <= 1.0001; a += 0.02) { const c = over(fg, d.sf, Math.min(1, a)); if (contrast(c, d.hv) >= min + 0.05) return c }
    return fg
  }
  return {
    // surfaces
    '--bg': d.bg, '--bg-modal-header': d.bg, '--bg-modal': d.sf, '--bg-deep': shade,
    '--panel': d.tile, '--bg-panel': d.tile, '--bg-tile': d.tile, '--bg-panel2': d.hv,
    '--bg-row': d.rowb, '--bg-field': d.rowb, '--bg-input': mix(d.sf, d.line, 0.75),
    '--bg-circle-center': mix(d.bg, d.sf, 0.5), '--bg-info-overlay': alpha(mix(d.bg, d.sf, 0.5), 0.88),
    '--bg-tooltip': alpha(d.bg, 0.92),
    '--state-hover-bg': d.hv, '--state-active-bg': d.hv, '--state-hover-bg-inner': mix(d.sf, d.hv, 0.5),
    '--state-selected-bg': d.tint, '--state-disabled': mix(d.sf, d.line, 0.4),
    '--state-hover-overlay-white': alpha(far, 0.05), '--state-row-hover-overlay': alpha(far, 0.03),
    // soft edges: the halo around framed elements (3:1 at its edge), a little stronger on hover
    '--edge-glow': edgeGlow(d.text, [d.bg, d.sf, d.tile, d.rowb, d.hv], 3),
    '--edge-glow-hover': edgeGlow(d.strong, [d.bg, d.sf, d.tile, d.rowb, d.hv], 4),
    // lines
    // the lines left between things are soft (framed elements get the halo instead)
    '--border': mix(d.sf, d.line, 0.25), '--border2': mix(d.sf, d.line, 0.32), '--border-row': mix(d.sf, d.line, 0.18),
    '--border-popup': mix(d.sf, d.line, 0.4), '--border-popover': mix(d.sf, d.line, 0.4), '--state-hover-border': mix(d.sf, d.line, 0.55),
    '--topbar-timesig-divider': d.line, '--drag-handle-dot': d.line, '--text-chord-placeholder': d.div,
    // text
    '--text-default': d.text, '--text-standard': d.text, '--text-pill-hover': d.text, '--text-list-hover': d.text,
    '--text-key-hover': d.text, '--text-icon-hover': d.text,
    '--text-body': mix(d.text, d.strong, 0.35), '--text-key-label': mix(d.text, d.strong, 0.5),
    '--text-active': d.strong, '--text-primary': d.strong, '--text-bright': d.strong,
    '--text-dim': mix(d.quiet, d.text, 0.65),
    // words on the Explorers' unselected root buttons (they sit on the divider shade)
    '--text-pill': (() => { for (let t = 0; t <= 1.0001; t += 0.05) { const c = mix(d.quiet, d.text, t); if (contrast(c, c0.borders2_0 ? BORDER_2_0 : d.div) >= 4.6) return c } return d.text })(),
    '--text-muted': d.quiet, '--text-dimmest': d.quiet, '--text-faint': d.quiet, '--text-inactive': d.quiet,
    '--text-tile-subtext': d.quiet, '--text-dim-control': d.quiet, '--state-star-hover': d.quiet,
    '--text-track-count': d.quiet, '--text-track-meta': d.quiet,
    // switched-off icons and letters (Tracks' M / S): as readable as quiet text
    '--text-icon-inactive': d.quiet, '--text-disabled-icon': mix(d.quiet, d.sf, dark ? 0.3 : 0.1),
    // small quiet marks on every row (the favourite star): faint, but still 3:1
    '--icon-faint': soft(d.quiet, 0.45, 3),
    '--text-tooltip-secondary': soft(d.text, 0.65, 4.5),
    // accent
    '--text-amber': d.acc, '--accent-fill': d.fill, '--accent-mark': dark ? d.fill : d.acc,
    // Light's bright amber buttons get a deep amber edge: bright amber alone is only 2:1 on white
    '--accent-fill-edge': c.fill ? d.acc : 'transparent', '--text-on-fill': d.fillon, '--text-on-amber': d.fillon, '--text-near-black': d.fillon,
    '--accent-amber-hover': dark ? mix(d.acc, '#ffffff', 0.3) : mix(d.acc, '#000000', 0.2),
    '--fader-tick-major': mix(d.sf, d.line, 0.6), '--fader-tick-minor': mix(d.sf, d.line, 0.35),
    '--accent-amber-medium': wordTint(0.133), '--accent-amber-subtle': tintA(0.03), '--accent-amber-tint-bg': tintA(0.06),
    '--accent-amber-selected-bg': tintA(0.08), '--accent-amber-active-bg': tintA(0.07), '--accent-amber-toggle-active-bg': tintA(0.1),
    '--accent-amber-strip-fill': tintA(0.15), '--accent-amber-strip-apply-bg': tintA(0.094), '--accent-amber-strip-apply-bg-hover': tintA(0.196),
    '--accent-amber-strong': accA(0.333), '--accent-amber-dim-border': accA(0.22), '--accent-amber-bold': soft(d.acc, 0.6, 4.5),
    '--accent-amber-shadow': accA(0.4), '--accent-amber-active-border': accA(0.45), '--accent-amber-tooltip-text': soft(d.acc, 0.9, 4.5),
    '--text-amber-dimmest': accA(0.4), '--accent-amber-icon-dim': soft(d.acc, 0.44, 3), '--accent-amber-strip-border': accA(0.85),
    // messages: same meaning everywhere, readable shades per theme
    '--status-success-bg': mix(d.sf, d.good, 0.1), '--status-success-border': mix(d.sf, d.good, 0.4), '--status-success-text': d.good,
    '--status-success-tint-bg': alpha(d.good, 0.13),
    '--status-error-banner-bg': mix(d.sf, d.bad, 0.1), '--status-error-banner-border': mix(d.sf, d.bad, 0.4), '--status-error-banner-text': d.bad,
    '--status-error-tint-bg': alpha(d.bad, 0.15), '--status-error-border': alpha(d.bad, 0.4),
    '--status-error': d.bad, '--status-error-hover': d.bad, '--status-success': d.good,
    '--color-input-error': d.bad, '--status-protected': d.bad, '--status-protected-tint-bg': alpha(d.bad, 0.1),
    // Note Editor track list (green = included, blue = merged)
    '--track-included-border': mix(d.sf, d.good, 0.5), '--track-included-bg': mix(d.sf, d.good, 0.12), '--track-included-color': d.good,
    '--track-excluded': mix(d.sf, d.line, 0.5),
    '--track-merged-row-bg': mix(d.sf, blue, 0.05), '--track-mergeselected-row-bg': mix(d.sf, blue, 0.09), '--unmerge-bg': mix(d.sf, blue, 0.09),
    '--merge-badge-bg': mix(d.sf, blue, 0.2), '--merge-badge-text': blueText, '--unmerge-border': mix(d.sf, blue, 0.5),
    '--state-selected-blue-bg': mix(d.sf, blue, 0.15), '--state-hover-border-blue': mix(d.sf, blue, 0.4),
    '--icon-visibility-active': dark ? '#6080c0' : '#3d5a99',
    // small things
    '--strip-playhead': d.strong, '--scroll-thumb': mix(d.sf, d.line, 0.45), '--scroll-thumb-hover': d.line,
    '--slider-thumb-edge': d.bg,
    // the note area's lines (same in every theme, stronger than 2.0)
    // locked-chord keys on the keyboard: keys never change with the theme
    '--lock-chord-color': '#e8a027',
    '--pianoroll-barline': ROLL_LINES.barline, '--pianoroll-octave-divider': ROLL_LINES.octave, '--roll-hand-edge': ROLL_LINES.handEdge,
  }
}

/** The window's own title-bar colours (Windows draws its buttons on them) */
export function titleBarColours(key: ThemeKey | ThemeBase): { color: string; symbolColor: string } {
  if (key === 'today') return { color: '#111116', symbolColor: '#e8a027' }
  const c = typeof key === 'string' ? THEME_BASES[key] : key
  const t = themeTokens(c)
  return { color: t['--bg-deep'], symbolColor: t['--text-amber'] }
}

/** Six #rrggbb values pasted in Dev Tools, or null */
export function parseThemeBase(text: string): ThemeBase | null {
  const hexes = (text.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map(h => h.toLowerCase())
  if (hexes.length < 6) return null
  const [bg, sf, line, txt, quiet, acc, fill] = hexes
  return { bg, sf, line, text: txt, quiet, acc, ...(fill ? { fill } : {}) }
}
