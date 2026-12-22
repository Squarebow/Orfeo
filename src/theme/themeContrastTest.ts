// Every theme stays readable (WCAG 2.2 AA, the limits in Obsidian's themes plan):
// text, quiet text and the accent ≥ 4.5:1 and main text ≥ 7:1 on every background
// (floor, panel, tile, hover, amber-tinted), edges ≥ 3:1, words on a filled
// button ≥ 4.5:1, messages ≥ 4.5:1, and the note area's lines ≥ 3:1.
import { THEME_IDS, THEME_BASES, themeTokens, derive, BORDER_TOKENS, EDGE, contrast, over, ROLL_LINES } from './themes'

export function runThemeContrastTest(): void {
  console.group('[themes] contrast')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const ROLL_LANES = ['#171720', '#0d0d12']   // the note area's lanes, the same in every theme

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
    need('words on a filled button', d.fillon, { fill: d.fill }, 4.5)
    need('chosen edge (accent)', d.acc, { floor: d.bg, panel: d.sf, tile: d.tile }, 3)
    // the tokens most text actually uses resolve to passing shades too
    need('--text-dim', tk['--text-dim'], tinted, 4.5)
    need('--text-inactive', tk['--text-inactive'], tinted, 4.5)
    need('--text-dim-control', tk['--text-dim-control'], tinted, 4.5)
    need('--merge-badge-text', tk['--merge-badge-text'], { panel: d.sf, badge: tk['--merge-badge-bg'] }, 4.5)
    need('--text-icon-inactive (M / S letters)', tk['--text-icon-inactive'], grounds, 4.5)
    need('--icon-faint (star)', tk['--icon-faint'], grounds, 3)
    need('amber marks (slider circle, volume bars)', tk['--accent-mark'], grounds, 3)
    for (const [g, v] of Object.entries(grounds)) check(contrast(over(tk['--edge-glow'].slice(0, 7), v, parseInt(tk['--edge-glow'].slice(7), 16) / 255 * EDGE.peak), v) >= 3, `${id}: soft edge on ${g} too faint`)
    need('amber words on a selected tile', tk['--text-amber'], Object.fromEntries(['--bg-modal', '--bg-tile', '--bg'].map(g => [g, over(tk['--accent-amber-medium'].slice(0, 7), tk[g], parseInt(tk['--accent-amber-medium'].slice(7), 16) / 255)])), 4.5)
    need('--text-pill on its button', tk['--text-pill'], { pill: tk['--border'] ?? '#1e1e28' }, 4.5)
    // the softer accent and text shades used as words or icons
    need('--accent-amber-bold', tk['--accent-amber-bold'], grounds, 4.5)
    need('--accent-amber-icon-dim (icon)', tk['--accent-amber-icon-dim'], grounds, 3)
    need('--status-error (words)', tk['--status-error'], grounds, 4.5)
    need('--status-success (words)', tk['--status-success'], grounds, 4.5)
    need('--accent-fill-edge on Light', tk['--accent-fill-edge'] === 'transparent' ? d.fill : tk['--accent-fill-edge'], { floor: d.bg, panel: d.sf }, 3)
    // tooltips: words on the see-through tooltip, over the floor
    need('tooltip text', d.text, { tooltip: over(d.bg, d.sf, 0.92) }, 7)
    need('tooltip second line', tk['--text-tooltip-secondary'], { tooltip: over(d.bg, d.sf, 0.92) }, 4.5)
    need('tooltip amber', tk['--accent-amber-tooltip-text'], { tooltip: over(d.bg, d.sf, 0.92) }, 4.5)
  }
  // the note area: one set of lines for every theme
  for (const lane of ROLL_LANES) {
    check(contrast(ROLL_LINES.barline, lane) >= 3, `bar line on lane ${lane} ${contrast(ROLL_LINES.barline, lane).toFixed(2)} < 3`)
  }

  console.log(`themes: ${pass} passed, ${fail} failed`)
  console.groupEnd()
}
