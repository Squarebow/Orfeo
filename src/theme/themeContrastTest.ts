// Every theme stays readable (WCAG 2.2 AA, the limits in Obsidian's themes plan):
// text, quiet text and the accent ≥ 4.5:1 and main text ≥ 7:1 on every background
// (floor, panel, tile, hover, amber-tinted), soft edges ≥ 3:1 on light themes (2.4:1 on dark ones, the user's choice 25. 12.), words on a filled
// button ≥ 4.5:1, messages ≥ 4.5:1, and the note area's lines ≥ 3:1.
import { THEME_IDS, THEME_BASES, themeTokens, derive, BORDER_TOKENS, EDGE, isDarkTheme, contrast, over, rollColours, resolveTheme, readThemeEdits, worstContrast, fixWeak, NEED, COLOUR_KEYS, type ThemeEdits } from './themes'
import { orfeoColours, shadeFor } from './noteShades'
import { PITCH_CLASS_COLORS, AUTO_TRACK_COLORS } from '../utils/colors'
import { colorDistance, DEFAULT_HAND_LH, DEFAULT_HAND_RH } from '../utils/handPalette'

export function runThemeContrastTest(): void {
  console.group('[themes] contrast')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  for (const id of THEME_IDS) {
    const base = THEME_BASES[id], d = derive(base), tk = themeTokens(THEME_BASES[id])
    const grounds = { floor: d.bg, panel: d.sf, tile: d.tile, hover: d.hv }
    const tinted = { ...grounds, tinted: d.tint }
    const need = (name: string, colour: string, on: Record<string, string>, min: number) => {
      for (const [g, bg] of Object.entries(on)) {
        const r = contrast(colour, bg)
        check(r >= min, `${id}: ${name} on ${g} ${r.toFixed(2)} < ${min}`)
      }
    }
    need('text', d.text, tinted, 7)
    need('strong text', d.strong, tinted, 4.5)
    need('quiet text', d.quiet, tinted, 4.5)
    need('accent', d.acc, tinted, 4.5)
    need('success', d.good, grounds, 4.5)
    need('error', d.bad, grounds, 4.5)
    // Dark keeps 2.0's soft lines between things (the user's choice); framed elements get the soft edge in every theme
    for (const k of BORDER_TOKENS) check(!base.borders2_0 || !(k in tk), `${id}: ${k} should stay as in 2.0`)
    need('words on a filled button', d.fillon, { fill: d.acc }, 4.5)
    need('chosen edge (accent)', d.acc, { floor: d.bg, panel: d.sf, tile: d.tile }, 3)
    // the tokens most text actually uses resolve to passing shades too
    need('--text-dim', tk['--text-dim'], tinted, 4.5)
    need('--text-inactive', tk['--text-inactive'], tinted, 4.5)
    need('--text-dim-control', tk['--text-dim-control'], tinted, 4.5)
    need('--merge-badge-text', tk['--merge-badge-text'], { panel: d.sf, badge: tk['--merge-badge-bg'] }, 4.5)
    need('--text-icon-inactive (M / S letters)', tk['--text-icon-inactive'], grounds, 4.5)
    need('--icon-faint (star)', tk['--icon-faint'], grounds, 3)
    need('amber marks (slider circle, volume bars)', tk['--accent-mark'], grounds, 3)
    for (const [g, v] of Object.entries(grounds)) check(contrast(over(tk['--edge-glow'].slice(0, 7), v, parseInt(tk['--edge-glow'].slice(7), 16) / 255 * EDGE.peak), v) >= (isDarkTheme(base) ? EDGE.dark : EDGE.light), `${id}: soft edge on ${g} too faint`)
    need('amber words on a selected tile', tk['--text-amber'], Object.fromEntries(['--bg-modal', '--bg-tile', '--bg'].map(g => [g, over(tk['--accent-amber-medium'].slice(0, 7), tk[g], parseInt(tk['--accent-amber-medium'].slice(7), 16) / 255)])), 4.5)
    need('--text-pill on its button', tk['--text-pill'], { pill: tk['--border'] ?? '#1e1e28' }, 4.5)
    // the softer accent and text shades used as words or icons
    need('--accent-amber-bold', tk['--accent-amber-bold'], grounds, 4.5)
    need('--accent-amber-icon-dim (icon)', tk['--accent-amber-icon-dim'], grounds, 3)
    need('--status-error (words)', tk['--status-error'], grounds, 4.5)
    need('--status-success (words)', tk['--status-success'], grounds, 4.5)
    // tooltips: words on the see-through tooltip, over the floor
    need('tooltip text', d.text, { tooltip: over(d.bg, d.sf, 0.92) }, 7)
    need('tooltip second line', tk['--text-tooltip-secondary'], { tooltip: over(d.bg, d.sf, 0.92) }, 4.5)
    need('tooltip amber', tk['--accent-amber-tooltip-text'], { tooltip: over(d.bg, d.sf, 0.92) }, 4.5)
  }
  // the note area: bar lines, bar numbers, the playbar and every one of Orfeo's note colours read on both lanes
  for (const id of THEME_IDS) {
    const r = rollColours(THEME_BASES[id]), lanes = [r.white, r.black]
    for (const lane of lanes) {
      check(contrast(r.barline, lane) >= 3, `${id}: bar line on ${lane}`)
      check(contrast(THEME_BASES[id].text, lane) >= 4.5, `${id}: playbar on ${lane}`)
      for (const h of orfeoColours()) check(contrast(shadeFor(h, lanes), lane) >= 3, `${id}: note colour ${h} on ${lane}`)
    }
    if (id === 'dark') for (const h of orfeoColours()) check(shadeFor(h, lanes) === h, `dark changes ${h}`)
    // still apart from each other once shaded
    const apart = (list: readonly string[], min: number, what: string) => {
      const s = list.map(h => shadeFor(h, lanes))
      s.forEach((a, i) => s.slice(i + 1).forEach((b, j) => check(colorDistance(a, b) >= min, `${id}: ${what} ${list[i]} and ${list[i + 1 + j]} look alike (${colorDistance(a, b).toFixed(3)})`)))
    }
    apart([DEFAULT_HAND_LH, DEFAULT_HAND_RH, ...AUTO_TRACK_COLORS], 0.045, 'tracks')
    apart(PITCH_CLASS_COLORS, 0.03, 'note names')
  }
  // the user's own colours
  const e = (x: unknown) => readThemeEdits(x)
  check(Object.keys(e({ dark: { colours: { bg: 'red', nope: '#112233' }, contrast: 'x' }, other: {} })).length === 0, 'nonsense edits dropped')
  check(e({ light: { colours: { acc: '#AA0000' }, contrast: 250 } }).light?.contrast === 100, 'contrast kept within 0–100')
  check(resolveTheme('dark', {}).borders2_0 === true && !resolveTheme('dark', { dark: { colours: { line: '#ffffff' }, contrast: 0 } }).borders2_0, "a changed Dark uses its own Line")
  for (const id of THEME_IDS) {
    const w = worstContrast(resolveTheme(id, { [id]: { colours: {}, contrast: 100 } })), w0 = worstContrast(THEME_BASES[id])
    for (const k of COLOUR_KEYS) if (NEED[k]) check(w[k]! >= w0[k]!, `${id}: contrast slider weakens ${k}`)
    const bad: ThemeEdits = { [id]: { colours: { text: '#808080', quiet: '#808080', acc: '#808080', line: '#7a7a7a' }, contrast: 0 } }
    const fixed = worstContrast(resolveTheme(id, { [id]: fixWeak(id, bad) }))
    for (const k of COLOUR_KEYS) if (NEED[k]) check(fixed[k]! >= NEED[k]!, `${id}: Fix weak colours leaves ${k} at ${fixed[k]!.toFixed(2)}`)
  }

  console.log(`themes: ${pass} passed, ${fail} failed`)
  console.groupEnd()
}
