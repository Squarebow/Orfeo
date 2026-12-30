// ── Orfeo's colour themes ─────────────────────────────────────────────────────
// Each theme is six base colours (background, surface, line, text, quiet text,
// accent). Every frame colour in index.css is made from those six here, so a new
// theme is one short block, and the user can change any of the six (Settings ›
// Appearance › Theme): their changes are ThemeEdits, kept per theme.
//
// The note area follows the theme too (25. 12. 2026, the user), as do the default
// note colours: noteShades.ts makes them deeper or brighter until they read on it.
// Keys, VU meters, knobs and Orfeo's graphic logo are the same in every theme:
// their tokens are simply not in themeTokens() below.
//
// 'today' is the dev-only reference: index.css exactly as it was in 2.0, no
// overrides, so Dev Tools can compare a theme against it on the same screen.
//
// Pure module (no DOM): electron/main.ts reads it for the window's own colours.
// The derive() step is the playground's (claude.ai artifact, 18. 12.), whose
// numbers passed WCAG 2.2 AA on every background; themeContrastTest.ts keeps
// them passing.

// 'petrol' is called Lagoon in the app; the id stays for saved settings
export type ThemeId = 'dark' | 'grey' | 'light' | 'petrol' | 'plum'
export type ThemeKey = ThemeId | 'today'

export interface ThemeBase {
  bg: string      // the app floor
  sf: string      // panels, windows, cards
  line: string    // edges that show you a button or field
  text: string    // main text
  quiet: string   // labels and details
  acc: string     // highlights, also as text, and filled buttons
  borders2_0?: boolean  // keep 2.0's soft lines between things (Dark, the user's choice 22. 12.); framed elements get the soft edge in every theme
}

/** Soft edges (22. 12., the user's choice): every element framed by a neutral line gets a soft halo
 *  instead of a hard line. The halo is the theme's text colour, blurred; `peak` is how strong it is
 *  right at the element's edge (a blur of 4 px with 0.4 px spread), which is where it's measured. Narrower, and fainter in dark themes, since
 *  25. 12. (was 5 px): on small buttons the halo was too much. index.css draws the same numbers. */
export const EDGE = { blur: 4, spread: 0.4, peak: 0.58, dark: 2.4, light: 3 }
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

export const THEME_IDS: ThemeId[] = ['dark', 'grey', 'light', 'petrol', 'plum']

export const THEME_BASES: Record<ThemeId, ThemeBase> = {
  // Charcoal & Amber: today's colours, only the faint lines and small grey text stronger
  dark:  { bg: '#0d0d12', sf: '#13131c', line: '#6d6d80', text: '#c6c8c8', quiet: '#94979e', acc: '#e8a027', borders2_0: true },
  // Graphite & Amber
  grey:  { bg: '#292929', sf: '#323232', line: '#8e8e8e', text: '#e6e6e6', quiet: '#b2b2b2', acc: '#eaa632' },
  // Paper & Deep amber
  light: { bg: '#ededec', sf: '#f8f8f7', line: '#82807c', text: '#32302f', quiet: '#605d5a', acc: '#8e4d00' },
  // Porcelain & Lagoon
  petrol: { bg: '#ebeded', sf: '#f7f8f8', line: '#788285', text: '#2d3133', quiet: '#575f61', acc: '#006a66' },
  // Soft paper & Plum
  plum:  { bg: '#edecee', sf: '#f8f8f8', line: '#827f86', text: '#323034', quiet: '#5f5d63', acc: '#7e43a2' },
}

export const isThemeId = (v: unknown): v is ThemeId => typeof v === 'string' && (THEME_IDS as string[]).includes(v)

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
  const d = isDarkTheme(c), far = d ? '#ffffff' : '#000000'
  return {
    ...c,
    tile:   d ? mix(c.sf, c.text, 0.045) : mix(c.sf, '#ffffff', 0.6),   // buttons, tiles, menus
    hv:     mix(c.sf, c.text, d ? 0.085 : 0.11),                      // hover: the hardest ground for text
    div:    mix(c.sf, c.line, d ? 0.42 : 0.4),                        // plain dividers, fainter than Line
    strong: mix(c.text, far, 0.7),                                    // values, active text
    tint:   mix(c.sf, c.acc, d ? 0.12 : 0.16),                         // selected, amber-tinted
    fillon: onColour(c.acc),                                          // text on a filled button
    good:   d ? '#7acb7a' : '#2c6e35',
    bad:    d ? '#f5988d' : '#b3261e',
    rowb:   mix(c.bg, d ? '#000000' : c.text, d ? 0.28 : 0.06),        // recessed rows and fields
  }
}
export type Derived = ReturnType<typeof derive>

// ── the note area ─────────────────────────────────────────────────────────────
// A little darker than the theme's floor in a light theme, so the notes stand out;
// the panel's own shade in a dark one. Dark keeps 2.0's lanes, with stronger lines.
export function rollColours(c: ThemeBase) {
  if (c.borders2_0) return { white: '#171720', black: '#0d0d12', barline: '#6d6d80', octave: '#3a3a50' }
  const dark = isDarkTheme(c)
  const white = dark ? mix(c.sf, c.text, 0.022) : mix(c.bg, c.text, 0.06)
  const black = dark ? c.bg : mix(c.bg, c.text, 0.13)
  let barline = c.line
  for (let k = 0; k <= 1.0001 && Math.min(contrast(barline, white), contrast(barline, black)) < 3.05; k += 0.04) barline = mix(c.line, dark ? '#ffffff' : '#000000', k)
  return { white, black, barline, octave: mix(black, c.line, dark ? 0.4 : 0.45) }
}
/** Orfeo's own colour, on the graphic logo in every theme */
export const BRAND_AMBER = '#e8a027'

// ── the user's own colours: up to six changed per theme, and how much the
// contrast slider strengthens text, lines and the accent (0–100) ──────────────
export const COLOUR_KEYS = ['bg', 'sf', 'line', 'text', 'quiet', 'acc'] as const
export type ColourKey = typeof COLOUR_KEYS[number]
export interface ThemeEdit { colours: Partial<Record<ColourKey, string>>; contrast: number }
export type ThemeEdits = Partial<Record<ThemeId, ThemeEdit>>

/** Saved edits, checked: anything that isn't a known theme, colour or number is dropped */
export function readThemeEdits(v: unknown): ThemeEdits {
  const out: ThemeEdits = {}
  if (!v || typeof v !== 'object') return out
  for (const id of THEME_IDS) {
    const e = (v as any)[id]
    if (!e || typeof e !== 'object') continue
    const colours: ThemeEdit['colours'] = {}
    for (const k of COLOUR_KEYS) if (typeof e.colours?.[k] === 'string' && /^#[0-9a-f]{6}$/i.test(e.colours[k])) colours[k] = e.colours[k].toLowerCase()
    const contrast = Number.isFinite(e.contrast) ? Math.max(0, Math.min(100, Math.round(e.contrast))) : 0
    if (contrast || Object.keys(colours).length) out[id] = { colours, contrast }
  }
  return out
}
/** The six colours as picked, before the contrast slider */
export function pickedBase(id: ThemeId, edits: ThemeEdits): ThemeBase {
  const { borders2_0, ...own } = THEME_BASES[id]
  const colours = edits[id]?.colours ?? {}
  return Object.keys(colours).length || !borders2_0 ? { ...own, ...colours } : { ...own, borders2_0 }
}
function boost(c: ThemeBase, contrastBy: number): ThemeBase {
  if (!contrastBy) return c
  const far = isDarkTheme(c) ? '#ffffff' : '#000000', s = contrastBy / 100
  const to = (h: string, a: number) => mix(h, far, s * a)
  // Dark's own soft 2.0 lines would ignore the slider: from here its lines come from Line
  return { bg: c.bg, sf: c.sf, line: to(c.line, 0.75), text: to(c.text, 0.75), quiet: to(c.quiet, 0.75), acc: to(c.acc, 0.4) }
}
/** A theme as shown: its colours, the user's changes, and the contrast slider */
export function resolveTheme(id: ThemeId, edits: ThemeEdits): ThemeBase {
  return boost(pickedBase(id, edits), edits[id]?.contrast ?? 0)
}

/** What a colour must reach on the hardest ground it is used on; the two grounds have no number of their own */
export const NEED: Partial<Record<ColourKey, number>> = { line: 3, text: 4.5, quiet: 4.5, acc: 4.5 }
export function worstContrast(c: ThemeBase): Partial<Record<ColourKey, number>> {
  const d = derive(c), grounds = [d.bg, d.sf, d.tile, d.hv], tinted = [...grounds, d.tint]
  const worst = (h: string, gs: string[]) => Math.min(...gs.map(g => contrast(h, g)))
  return { line: worst(c.line, grounds), text: worst(c.text, tinted), quiet: worst(c.quiet, tinted), acc: worst(c.acc, tinted) }
}
/** The picked colours with every too-weak one moved just far enough to read (as the slider stands) */
export function fixWeak(id: ThemeId, edits: ThemeEdits): ThemeEdit {
  const by = edits[id]?.contrast ?? 0
  let c: ThemeBase = { ...pickedBase(id, edits), borders2_0: undefined }
  const start = c, ok = (x: ThemeBase, k: ColourKey) => worstContrast(boost(x, by))[k]! >= NEED[k]! + 0.02
  // the accent first (it tints a background the words sit on), then once more for what that moved
  for (const k of ['acc', 'line', 'text', 'quiet', 'acc', 'line', 'text', 'quiet'] as const) {
    if (worstContrast(boost(c, by))[k]! >= NEED[k]!) continue
    search: for (const far of isDarkTheme(c) ? ['#ffffff', '#000000'] : ['#000000', '#ffffff']) {
      for (let a = 0; a <= 1.0001; a += 0.02) {
        const next = { ...c, [k]: mix(c[k], far, Math.min(a, 1)) }
        if (ok(next, k)) { c = next; break search }
      }
    }
  }
  const colours = { ...edits[id]?.colours }
  for (const k of COLOUR_KEYS) if (c[k] !== start[k]) colours[k] = c[k]
  return { colours, contrast: by }
}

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
  // tints behind things are a little stronger on a light theme, where a faint tint disappears
  const roll = rollColours(c)
  const tintA = (a: number) => alpha(d.acc, dark ? a : Math.min(1, a * 1.5))
  const accA = (a: number) => alpha(d.acc, a)
  // an amber tint that amber words sit on (selected buttons, on the panel or on a tile): as strong as asked, but never so strong the words stop reading
  const wordTint = (a: number) => {
    let x = dark ? a : Math.min(1, a * 1.5)
    while (x > 0.02 && Math.min(...[d.sf, d.bg, d.tile].map(g => contrast(d.acc, over(d.acc, g, x)))) < 4.7) x -= 0.005
    return alpha(d.acc, x)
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
    // soft edges: the halo around framed elements (EDGE.dark / light at its edge), a little stronger on hover
    '--edge-glow': edgeGlow(d.text, [d.bg, d.sf, d.tile, d.rowb, d.hv], dark ? EDGE.dark : EDGE.light),
    '--edge-glow-hover': edgeGlow(d.strong, [d.bg, d.sf, d.tile, d.rowb, d.hv], (dark ? EDGE.dark : EDGE.light) + 1),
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
    '--text-amber': d.acc, '--accent-fill': d.acc, '--accent-mark': d.acc,
    '--text-on-fill': d.fillon, '--text-on-amber': d.fillon, '--text-near-black': d.fillon,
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
    // locked-chord keys on the keyboard: keys never change with the theme
    '--lock-chord-color': '#e8a027',
    // the note area
    '--roll-bg': roll.black, '--roll-row-dark': roll.black, '--pianoroll-key-row': roll.white,
    '--pianoroll-barline': roll.barline, '--pianoroll-octave-divider': roll.octave, '--roll-hand-edge': dark ? '0.85' : '0.6',
    '--roll-playhead': d.text, '--roll-accent': d.acc,
    ...(c.borders2_0 ? {} : {
      '--roll-bar-pill-bg': d.tile, '--roll-bar-pill-text': d.fillon,
      '--key-bed': dark ? mix(d.bg, '#000000', 0.28) : mix(d.bg, d.text, 0.2), '--key-bed-edge': mix(d.bg, d.line, 0.45),
    }),
    // what lies on the note area itself: outlines of chosen notes, the velocity editor
    ...(dark ? {} : { '--note-select-outline': d.strong, '--note-edited-outline': '#8a5a00', '--note-added-outline': '#0062a8', '--roll-label': d.text, '--roll-velocity-bar': blue, '--note-marquee-blue': '#4a5b80' }),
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
  const [bg, sf, line, txt, quiet, acc] = hexes
  return { bg, sf, line, text: txt, quiet, acc }
}
