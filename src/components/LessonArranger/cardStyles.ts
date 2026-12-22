// ── One look for the Lesson arranger, its strips and practice mode's cards ──
// (17. 12., the user: "fonts are too small… keep font sizes consistent unless
// I ask you not to… use the styling of the onboarding cards"). Every card and
// window of the lesson flow takes its sizes from here, so a change is made
// once: one body size, notes the same size in italics, amber capitals for
// section and option headings, bold for what matters in a sentence.
import type { CSSProperties } from 'react'

const UI = 'var(--font-ui)'

/** the window's or card's title */
export const cardTitle: CSSProperties = { fontFamily: UI, fontSize: 18, fontWeight: 700, lineHeight: 1.3, color: 'var(--text-bright)' }
/** a card's amber heading in capitals (practice mode's cards) */
export const cardCaps: CSSProperties = { fontFamily: UI, fontSize: 13, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-amber)' }
/** every sentence */
export const cardText: CSSProperties = { fontFamily: UI, fontSize: 14, lineHeight: 1.55, color: 'var(--text-default)' }
/** a note: the same size as the text, in italics (descriptions, footers) */
export const cardNote: CSSProperties = { ...cardText, fontStyle: 'italic', color: 'var(--text-muted)' }
/** a section's title: amber capitals, with room above it */
export const cardSection: CSSProperties = { fontFamily: UI, fontSize: 12, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-amber)', marginTop: 14 }
/** an option's (or a version tile's) heading: amber capitals */
export const optionHead: CSSProperties = { fontFamily: UI, fontSize: 13, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-amber)' }
/** a dimmed divider line */
export const cardDivider: CSSProperties = { height: 1, background: 'var(--border)', opacity: 0.7, margin: '6px 0' }

/** the main button */
export const btnMain: CSSProperties = {
  fontFamily: UI, fontSize: 14, fontWeight: 600, padding: '8px 18px', borderRadius: 4, cursor: 'pointer',
  border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-active-bg)', color: 'var(--text-amber)',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7,
}
/** laid over a button: the one thing to do next, solid amber with dark words (Approve the hands, Start practising) */
export const btnLit: CSSProperties = { fontWeight: 700, background: 'var(--accent-fill)', color: 'var(--text-near-black)', border: '1px solid var(--text-amber)', boxShadow: '0 0 10px var(--accent-amber-strong)' }
/** a second button, beside the main one: the same size, quieter */
export const btnSecond: CSSProperties = { ...btnMain, background: 'var(--accent-amber-subtle)', fontWeight: 600 }
/** a small button in a row or a strip */
export const btnSmall: CSSProperties = {
  fontFamily: UI, fontSize: 13, padding: '5px 12px', borderRadius: 4, cursor: 'pointer',
  border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: 'var(--text-amber)',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, whiteSpace: 'nowrap',
}
/** a plain small button (Back, Later's neighbours) */
export const btnPlain: CSSProperties = { ...btnSmall, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)' }
/** a link-like button (Later) */
export const btnLink: CSSProperties = { fontFamily: UI, fontSize: 14, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text-muted)', textDecoration: 'underline', textUnderlineOffset: 2 }
export const off = (b: CSSProperties, isOff: boolean): CSSProperties => (isOff ? { ...b, opacity: 0.45, cursor: 'default' } : b)

/** the floating strips over the roll */
export const strip: CSSProperties = {
  position: 'fixed', zIndex: 900, display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px',
  background: 'var(--bg-modal-header)', border: '1px solid var(--accent-amber-strong)', borderRadius: 6, fontFamily: UI, cursor: 'grab', userSelect: 'none',
}
export const stripLabel: CSSProperties = { fontFamily: UI, fontSize: 13, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-amber)', whiteSpace: 'nowrap' }
export const stripText: CSSProperties = { fontFamily: UI, fontSize: 13, color: 'var(--text-muted)', whiteSpace: 'nowrap' }
