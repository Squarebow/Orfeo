import { useEffect, useRef, useState } from 'react'
import { Palette, ZoomIn, RotateCcw, Sparkles, MessageSquare, Heart, Hand, Signpost, Scaling } from 'lucide-react'
import { useStore } from '../../../store'
import { t } from '../../../utils/i18n'
import { AppBgBtn, ZoomStepper, SettingsDropdown, GlanceLine, InlineIcon, Switch, SubLabel, useSurface, ButtonRow, OptionBtn } from '../controls'
import { HAND_PRESETS, DEFAULT_HAND_LH, DEFAULT_HAND_RH, handColorWarnings, isHex } from '../../../utils/handPalette'
import { useAppZoom } from '../../../hooks/useAppZoom'
import { simAvailable } from '../../../utils/midiSimulator'
import { previewNewVersion } from '../../../hooks/useUpdateCheck'
import { previewSupportNote } from '../../../hooks/useSupportNote'
import type { SettingDef } from '../types'
import type { TourId } from '../../../utils/tours'
import { entryFor, whatsNewEntries, type WhatsNewEntry } from '../../../utils/whatsNew'
import { usePractice } from '../../../practice/practiceMode'
import { THEME_BASES, THEME_IDS, COLOUR_KEYS, NEED, derive, contrast, parseThemeBase, pickedBase, resolveTheme, worstContrast, fixWeak, type ColourKey, type ThemeBase, type ThemeEdit, type ThemeId, type ThemeKey } from '../../../theme/themes'
import { pretendSystemTheme, pretendedSystemTheme } from '../../../theme/systemTheme'
import type { ColourSight } from '../../../theme/applyTheme'

// A theme's tile: a tiny window in its own colours (floor, panel, a line of text, the accent)
export function ThemeSwatch({ base }: { base: ThemeBase }) {
  return (
    <div aria-hidden style={{ width: 34, height: 18, borderRadius: 'var(--radius-sm)', background: base.bg, border: `1px solid ${base.line}`,
      display: 'grid', gridTemplateColumns: '9px 1fr', gap: 2, padding: 2, boxSizing: 'border-box' }}>
      <div style={{ background: base.sf, borderRadius: 1 }} />
      <div style={{ display: 'grid', gridTemplateRows: '1fr 1fr', gap: 2 }}>
        <div style={{ background: base.text, borderRadius: 1, width: '80%', height: 2, alignSelf: 'end' }} />
        <div style={{ background: base.acc, borderRadius: 1, width: '50%', height: 3 }} />
      </div>
    </div>
  )
}

export const THEME_LABELS: Record<ThemeId, () => string> = { dark: () => t`Dark`, grey: () => t`Medium grey`, light: () => t`Light`, petrol: () => t`Lagoon`, plum: () => t`Plum` }

function ThemeControl() {
  const appTheme = useStore(s => s.appTheme), edits = useStore(s => s.themeEdits), follows = useStore(s => s.themeFollowsSystem)
  // Setup shows the first three and System; every theme is in Settings (the user)
  const ids = useSurface() === 'setup' ? THEME_IDS.slice(0, 3) : THEME_IDS
  const dark = resolveTheme('dark', edits), light = resolveTheme('light', edits)
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${ids.length + 1}, minmax(0, 1fr))`, gap: 'var(--space-1)' }}>
      <AppBgBtn color={dark.bg} label={t`System`} active={follows} onClick={() => useStore.getState().setThemeFollowsSystem(true)}
        swatch={<div aria-hidden style={{ display: 'grid' }}>
          <div style={{ gridArea: '1 / 1' }}><ThemeSwatch base={dark} /></div>
          <div style={{ gridArea: '1 / 1', clipPath: 'polygon(62% 0, 100% 0, 100% 100%, 38% 100%)' }}><ThemeSwatch base={light} /></div>
        </div>} />
      {ids.map(id => {
        const look = resolveTheme(id, edits)
        return <AppBgBtn key={id} color={look.bg} swatch={<ThemeSwatch base={look} />} label={THEME_LABELS[id]()}
          active={!follows && appTheme === id} onClick={() => { const s = useStore.getState(); s.setThemeFollowsSystem(false); s.setAppTheme(id) }} />
      })}
    </div>
  )
}

// ── Your own colours: the chosen theme's six, each with how clearly it reads on
// the hardest background it's used on; the contrast slider; how the notes are
// coloured; and Orfeo as seen with colour blindness. Settings window only. ─────
const COLOUR_LABELS: Record<ColourKey, () => string> = {
  bg: () => t`Background`, sf: () => t`Surface`, line: () => t`Line`, text: () => t`Text`, quiet: () => t`Quiet text`, acc: () => t`Accent`,
}
const COLOUR_USE: Partial<Record<ColourKey, () => string>> = { bg: () => t`behind everything`, sf: () => t`panels and windows` }

// a colour box is the plain colour: no soft edge, only a thin line so it shows on any theme
const boxEdge = 'inset 0 0 0 1px color-mix(in srgb, var(--text-default) 35%, transparent)'

/** Colour and slider drags arrive many times a frame: only the last one per frame is shown
 *  (`what` is being changed: a different control first finishes the one before it) */
function useOncePerFrame() {
  const wait = useRef<{ id: number; what: string; run: () => void } | null>(null)
  useEffect(() => () => { if (wait.current) { cancelAnimationFrame(wait.current.id); wait.current.run() } }, [])
  return (what: string, run: () => void) => {
    if (wait.current?.what === what) { wait.current.run = run; return }
    if (wait.current) { cancelAnimationFrame(wait.current.id); wait.current.run() }
    wait.current = { what, run, id: requestAnimationFrame(() => { const w = wait.current; wait.current = null; w?.run() }) }
  }
}

function ThemeEditor() {
  const id = useStore(s => s.appTheme), edits = useStore(s => s.themeEdits)
  const noteBy = useStore(s => s.noteColourBy), sight = useStore(s => s.colourSight)
  const soon = useOncePerFrame()
  const edit: ThemeEdit = edits[id] ?? { colours: {}, contrast: 0 }
  const picked = pickedBase(id, edits), worst = worstContrast(resolveTheme(id, edits))
  const save = (e: ThemeEdit | null) => useStore.getState().setThemeEdit(id, e)
  const pick = (k: ColourKey, hex: string) => soon(id + k, () => {
    const now = useStore.getState().themeEdits[id] ?? { colours: {}, contrast: 0 }
    const colours = { ...now.colours, [k]: hex }
    if (same(hex, THEME_BASES[id][k])) delete colours[k]
    save({ ...now, colours })
  })
  const weak = COLOUR_KEYS.some(k => NEED[k] && worst[k]! < NEED[k]!)
  const link = (label: string, onClick: () => void, on: boolean) => (
    <button onClick={onClick} disabled={!on}
      style={{ padding: '4px 10px', borderRadius: 4, border: '1px solid var(--border2)', background: 'var(--bg-modal)', color: 'var(--text-inactive)',
        fontSize: 10, fontFamily: 'var(--font-ui)', cursor: on ? 'pointer' : 'default', opacity: on ? 1 : 0.45 }}>{label}</button>
  )
  return (
    <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 270px), 1fr))', columnGap: 24, rowGap: 14, alignItems: 'start' }}>
      <div style={{ minWidth: 0 }}>
        <SubLabel>{t`Change any colour`}</SubLabel>
        <div style={{ display: 'grid', rowGap: 6 }}>
          {COLOUR_KEYS.map(k => {
            const need = NEED[k], v = worst[k]
            const low = need !== undefined && v! < need
            const verdict = need === undefined ? COLOUR_USE[k]!()
              : `${(Math.floor(v! * 10) / 10).toFixed(1)}:1 · ${low ? t`Too weak` : need > 4 && v! >= 7 ? t`Very clear` : t`Good`}`
            return <ColourRow key={k} label={COLOUR_LABELS[k]()} value={picked[k]} verdict={verdict} weak={low} onPick={hex => pick(k, hex)} />
          })}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {link(t`Fix weak colours`, () => save(fixWeak(id, useStore.getState().themeEdits)), weak)}
          {link(t`Back to the original`, () => save(null), !!edits[id])}
        </div>
      </div>
      <div style={{ minWidth: 0 }}>
        <SubLabel>{t`Contrast`}</SubLabel>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 3ch', alignItems: 'center', gap: 10 }}>
          <input type="range" min={0} max={100} value={edit.contrast} aria-label={t`Contrast`}
            onChange={e => { const contrast = +e.target.value; soon(id + 'contrast', () => save({ ...(useStore.getState().themeEdits[id] ?? { colours: {} }), contrast })) }}
            style={{ width: '100%', accentColor: 'var(--accent-mark)', cursor: 'pointer' }} />
          <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--text-default)', textAlign: 'right' }}>{edit.contrast}</span>
        </div>
        <GlanceLine>{t`Makes text, lines and the accent stronger.`}</GlanceLine>
        <div style={{ height: 12 }} />
        <SubLabel>{t`Colour the notes by`}</SubLabel>
        <SettingsDropdown<'hand' | 'name'> value={noteBy} onChange={v => useStore.getState().setNoteColourBy(v)}
          options={[{ value: 'hand', label: t`Left and right hand` }, { value: 'name', label: t`Note name` }]} />
        <GlanceLine>{t`Practice mode always shows the hands.`}</GlanceLine>
        <div style={{ height: 12 }} />
        <SubLabel>{t`See it with colour blindness`}</SubLabel>
        <SettingsDropdown<ColourSight> value={sight} onChange={v => useStore.getState().setColourSight(v)}
          options={[{ value: '', label: t`Normal colour vision` }, { value: 'protan', label: t`Red-blind (protanopia)` }, { value: 'deutan', label: t`Green-blind (deuteranopia)` },
            { value: 'tritan', label: t`Blue-blind (tritanopia)` }, { value: 'grey', label: t`No colour at all` }]} />
        <GlanceLine>{t`Only a check: Orfeo starts with normal colours again.`}</GlanceLine>
      </div>
    </div>
  )
}

function ColourRow({ label, value, verdict, weak, onPick }: { label: string; value: string; verdict: string; weak: boolean; onPick: (hex: string) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '78px 22px 72px minmax(0, 1fr)', alignItems: 'center', gap: 8, fontSize: 10, fontFamily: 'var(--font-ui)', color: 'var(--text-default)' }}>
      <span>{label}</span>
      <ColourBox label={label} value={value} size={22} onPick={onPick} />
      <HexField label={label} value={value} onPick={onPick} />
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: weak ? 'var(--color-input-error)' : 'var(--text-inactive)' }}>{verdict}</span>
    </div>
  )
}

function ColourBox({ label, value, size, onPick }: { label: string; value: string; size: number; onPick: (hex: string) => void }) {
  return (
    <span style={{ position: 'relative', width: size, height: size, borderRadius: 3, background: value, boxShadow: boxEdge, overflow: 'hidden' }}>
      <input type="color" value={value} onChange={e => onPick(e.target.value)} aria-label={t`${label} colour`}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', border: 'none', padding: 0 }} />
    </span>
  )
}

function HexField({ label, value, onPick }: { label: string; value: string; onPick: (hex: string) => void }) {
  const [text, setText] = useState(value)
  useEffect(() => { setText(value) }, [value])
  return (
    <input value={text} spellCheck={false} aria-label={t`${label} colour, hex value`}
      onChange={e => { setText(e.target.value); if (isHex(e.target.value)) onPick(e.target.value.toLowerCase()) }}
      onBlur={() => setText(value)}
      style={{ minWidth: 0, padding: '3px 5px', borderRadius: 4, border: '1px solid var(--border2)', background: 'var(--bg-modal)',
        color: 'var(--text-default)', fontSize: 10, fontFamily: 'var(--font-mono)', boxSizing: 'border-box' }} />
  )
}

// Show a tour again: the Settings window closes first, so the tour can point at the app
function ToursControl() {
  const songOpen = useStore(s => !!s.midi)
  const practising = usePractice(s => s.active)
  const whatsNew = entryFor(__APP_VERSION__, whatsNewEntries())
  const start = (id: TourId) => {
    const s = useStore.getState()
    s.closeSettingsWindow()
    setTimeout(() => useStore.getState().startTour(id), 250)
  }
  const previewWhatsNew = () => {
    if (!whatsNew) return
    useStore.getState().closeSettingsWindow()
    setTimeout(() => useStore.getState().openWhatsNew(whatsNew, true), 250)
  }
  const btn = (label: string, onClick: () => void, enabled = true, tip?: string) => (
    <button onClick={enabled ? onClick : undefined} disabled={!enabled} title={tip}
      style={{ flex: 1, width: '100%', whiteSpace: 'nowrap', padding: '5px 14px', borderRadius: 4, border: '1px solid var(--border2)', background: 'var(--bg-modal)',
        color: 'var(--text-inactive)', fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', cursor: enabled ? 'pointer' : 'default', opacity: enabled ? 1 : 0.45 }}
      onMouseEnter={e => { if (enabled) { e.currentTarget.style.color = 'var(--text-amber)'; e.currentTarget.style.borderColor = 'var(--text-amber)' } }}
      onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-inactive)'; e.currentTarget.style.borderColor = 'var(--border2)' }}>
      {label}
    </button>
  )
  return (
    <ButtonRow gap={6} wrap={!!whatsNew}>
      {btn(t`First launch`, () => start('firstLaunch'))}
      {btn(t`First song`, () => start('firstSong'), songOpen, songOpen ? undefined : t`Open a song first`)}
      {btn(t`Practice mode`, () => start('practice'), practising, practising ? undefined : t`Open practice mode first`)}
      {whatsNew && btn(t`What's new`, previewWhatsNew)}
    </ButtonRow>
  )
}

function AppZoomControl() {
  const z = useAppZoom()
  // tooltips in Setup only — the window card explains the buttons in text
  const surface = useSurface()
  return <ZoomStepper percent={z.percent} steps={z.steps} max={z.max} onStep={z.step} onReset={z.reset} tooltips={surface === 'setup'} />
}
function AppZoomGlance() {
  const z = useAppZoom()
  return (
    <GlanceLine>
      {t`Ctrl + / Ctrl − / Ctrl 0 — like a web browser`}
      {z.max < 200 && <>{' · '}{t`Limited to ${z.max}% at this window size.`}</>}
    </GlanceLine>
  )
}

// Window card: the description already gives the shortcuts — only the size cap
function AppZoomCap() {
  const z = useAppZoom()
  if (z.max >= 200) return null
  return <GlanceLine>{t`Limited to ${z.max}% at this window size.`}</GlanceLine>
}

// ── Hand colours — ready-made pairs (Control), then your own pair, clash
// notes and reset (Extra). Every change applies at once (store → CSS vars).
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

function HandSwatch({ color }: { color: string }) {
  return <span style={{ width: 14, height: 14, borderRadius: 3, background: color, flexShrink: 0 }} />
}

function HandPresets() {
  const lh = useStore(s => s.handColorLH), rh = useStore(s => s.handColorRH)
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 'var(--space-1)' }}>
      {HAND_PRESETS.map(p => {
        const active = same(p.lh, lh) && same(p.rh, rh)
        return (
          <button key={p.id} onClick={() => useStore.getState().setHandColors(p.lh, p.rh)} aria-pressed={active}
            style={{ display: 'grid', gridTemplateColumns: 'auto auto minmax(0, 1fr)', alignItems: 'center', gap: 4, padding: '5px 6px', borderRadius: 4,
              border: active ? '1px solid var(--accent-amber-strong)' : '1px solid var(--border2)',
              background: active ? 'var(--accent-amber-medium)' : 'var(--bg-modal)',
              color: active ? 'var(--text-amber)' : 'var(--text-inactive)',
              fontSize: 10, fontFamily: 'var(--font-ui)', cursor: 'pointer', textAlign: 'left', transition: 'all 0.12s' }}>
            <HandSwatch color={p.lh} /><HandSwatch color={p.rh} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginLeft: 2 }}>{p.name}</span>
          </button>
        )
      })}
    </div>
  )
}

export function HandPicker({ label, value, onPick, labelWidth = 36 }: { label: string; value: string; onPick: (hex: string) => void; labelWidth?: number }) {
  return (
    <label style={{ display: 'grid', gridTemplateColumns: `${labelWidth}px max-content 80px`, alignItems: 'center', gap: 6, minWidth: 0,
      fontSize: 10, fontFamily: 'var(--font-ui)', color: 'var(--text-inactive)' }}>
      {label}
      <ColourBox label={label} value={value} size={18} onPick={onPick} />
      <HexField label={label} value={value} onPick={onPick} />
    </label>
  )
}

// Settings window: ready-made pairs on the left half, your own on the right
function HandColorsControl() {
  const surface = useSurface()
  if (surface === 'setup') return <HandPresets />
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 16, alignItems: 'start' }}>
      <div style={{ minWidth: 0 }}><SubLabel>{t`Ready-made pairs`}</SubLabel><HandPresets /></div>
      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}><HandColorsExtra /></div>
    </div>
  )
}

function HandColorsExtra() {
  const lh = useStore(s => s.handColorLH), rh = useStore(s => s.handColorRH)
  const set = useStore.getState().setHandColors
  const warnings = handColorWarnings(lh, rh)
  const isDefault = same(lh, DEFAULT_HAND_LH) && same(rh, DEFAULT_HAND_RH)
  return (
    <>
      <SubLabel>{t`Your own`}</SubLabel>
      <div style={{ display: 'grid', rowGap: 6 }}>
        <HandPicker label={t`Left`} value={lh} onPick={hex => set(hex, rh)} />
        <HandPicker label={t`Right`} value={rh} onPick={hex => set(lh, hex)} />
      </div>
      {warnings.map(w => <GlanceLine key={w}>⚠ {w}</GlanceLine>)}
      {!isDefault && (
        <button onClick={() => set(DEFAULT_HAND_LH, DEFAULT_HAND_RH)}
          style={{ marginTop: 10, alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 5, padding: 0, border: 'none', background: 'none',
            color: 'var(--text-inactive)', fontSize: 10, fontFamily: 'var(--font-ui)', cursor: 'pointer' }}
          onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)' }}
          onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-inactive)' }}>
          <RotateCcw size={10} /> {t`Back to Orfeo's colours`}
        </button>
      )}
    </>
  )
}

// Test builds: see either version's note now instead of on the 5th launch
export function SupportNotePreview() {
  if (!simAvailable) return null
  const btn = (label: string, store: boolean) => (
    <button onClick={() => previewSupportNote(store)}
      style={{ padding: '3px 6px', borderRadius: 4, border: '1px dashed var(--border2)', background: 'transparent', color: 'var(--text-inactive)',
        fontSize: 10, fontFamily: 'var(--font-ui)', cursor: 'pointer' }}>{label}</button>
  )
  return (
    <div style={{ marginTop: 12, padding: 8, border: '1px dashed var(--border2)', borderRadius: 4 }}>
      <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>{t`Preview · test builds only`}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {btn(t`Show note`, false)}
        {btn(t`Microsoft Store version`, true)}
        <button onClick={previewNewVersion}
          style={{ padding: '3px 6px', borderRadius: 4, border: '1px dashed var(--border2)', background: 'transparent', color: 'var(--text-inactive)',
            fontSize: 10, fontFamily: 'var(--font-ui)', cursor: 'pointer' }}>{t`New version dot`}</button>
      </div>
    </div>
  )
}

// Test builds: see the what's-new card now, with this version's entry or a sample
const whatsNewSample = (improvedLastTwo: boolean): WhatsNewEntry => ({
  version: '2.1',
  features: [
    { kind: 'new', title: 'Five themes, and your own colours', text: 'Pick Dark, Medium grey, Light, Lagoon or Plum, or let Orfeo follow your computer. Then change any colour until it looks the way you like.',
      path: ['Settings', 'Appearance', 'Theme'], open: { group: 'appearance' } },
    { kind: improvedLastTwo ? 'improved' : 'new', title: 'Second screen', text: 'Put a tablet on your keyboard\'s music rest and see the notes right in front of you, or use your phone as a remote for practising.',
      path: ['Settings', 'Practice', 'Second screen'], open: { group: 'practice', tab: 'practice-mode' } },
    { kind: improvedLastTwo ? 'improved' : 'new', title: 'Fix timing', text: 'When a song\'s bar lines don\'t match the music, Orfeo finds the beats and bars for you. Turn it on, then click the red FIX button beside the tempo.',
      path: ['Settings', 'Playback', 'Fix timing'], open: { group: 'playback-editing' } },
  ],
})
export function WhatsNewTestPanel() {
  if (!simAvailable) return null
  const real = entryFor(__APP_VERSION__, whatsNewEntries())
  const show = (entry: WhatsNewEntry) => {
    useStore.getState().closeSettingsWindow()
    setTimeout(() => useStore.getState().openWhatsNew(entry, true), 250)
  }
  return (
    <div style={{ marginTop: 4, padding: 8, border: '1px dashed var(--border2)', borderRadius: 4, fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', display: 'grid', rowGap: 6 }}>
      <ButtonRow gap={6}>
        <OptionBtn active={false} onClick={() => show(real ?? whatsNewSample(false))}>Show the card</OptionBtn>
        <OptionBtn active={false} onClick={() => show(whatsNewSample(true))}>Sample: 1 new, 2 improved</OptionBtn>
      </ButtonRow>
    </div>
  )
}

// ── Dev Tools: theme preview — any theme, 2.0's own look, or six pasted colours,
// on the whole app, never saved. F8 flips between the two picked for comparing. ──
type PreviewKey = ThemeKey
const PREVIEW_NAMES: Record<PreviewKey, string> = { today: '2.0 as released', dark: 'Charcoal & Amber', grey: 'Graphite & Amber', light: 'Paper & Deep amber', petrol: 'Porcelain & Lagoon', plum: 'Soft paper & Plum' }
const PREVIEW_KEYS: PreviewKey[] = ['today', ...THEME_IDS]
let flipPair: [PreviewKey, PreviewKey] = ['today', 'dark']
if (simAvailable && typeof window !== 'undefined') {
  window.addEventListener('keydown', e => {
    if (e.key !== 'F8' || e.repeat) return
    const s = useStore.getState(), cur = s.devTheme
    s.setDevTheme(cur === flipPair[0] ? flipPair[1] : flipPair[0])
  })
}
function worstNumbers(base: ThemeBase) {
  const d = derive(base), grounds = [d.bg, d.sf, d.tile, d.hv], tinted = [...grounds, d.tint]
  const worst = (c: string, gs: string[]) => Math.min(...gs.map(g => contrast(c, g)))
  return { text: worst(d.text, tinted), quiet: worst(d.quiet, tinted), accent: worst(d.acc, tinted), line: worst(d.line, grounds), onFill: contrast(d.fillon, d.acc) }
}
// ── Dev Tools › Window fit: what the fit does now, and sizes as they'd be on a
// large screen (a pretend screen size for the fit only; the window stays as it
// is, so the top bar and the notes run short). Kept until Real size or a restart.
type FitInfo = Awaited<ReturnType<NonNullable<typeof window.electronAPI>['devFitInfo']>>
const PRETEND_SIZES = [
  { label: 'Real size', size: null },
  { label: '2560 × 1440', size: { w: 2560, h: 1392 } },
  { label: '3440 × 1440', size: { w: 3440, h: 1392 } },
  { label: '4K (3840 × 2160)', size: { w: 3840, h: 2112 } },
] as const
export function WindowFitPanel() {
  const [info, setInfo] = useState<FitInfo>(null)
  useEffect(() => {
    let alive = true
    const read = () => { void window.electronAPI?.devFitInfo?.().then(i => { if (alive) setInfo(i) }) }
    read()
    const id = setInterval(read, 500)
    return () => { alive = false; clearInterval(id) }
  }, [])
  if (!simAvailable) return null
  const same = (a: { w: number; h: number } | null, b: { w: number; h: number } | null) => a === b || (!!a && !!b && a.w === b.w && a.h === b.h)
  return (
    <div style={{ marginTop: 4, padding: 8, border: '1px dashed var(--border2)', borderRadius: 4, fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', display: 'grid', rowGap: 6 }}>
      <div style={{ fontFamily: 'var(--font-mono)' }}>
        {info ? <>Window {info.w} × {info.h} · fit {Math.round(info.fit * 100)}% · your zoom {info.zoom}% · shown at {Math.round(info.fit * info.zoom)}%{info.pretend && <> · pretending {info.pretend.w} × {info.pretend.h}</>}</> : '…'}
      </div>
      <div>Pretend a large screen: everything grows to the size it would have there. Your screen is smaller, so the top bar and the notes run short; only the sizes are real. Saves nothing.</div>
      <ButtonRow gap={6}>
        {PRETEND_SIZES.map(p => (
          <OptionBtn key={p.label} active={same(info?.pretend ?? null, p.size)} onClick={() => { void window.electronAPI?.devFitPretend?.(p.size ? { ...p.size } : null) }}>{p.label}</OptionBtn>
        ))}
      </ButtonRow>
      <div>Upright monitor: pulls the window into that shape, as tall as this screen allows. A real 1080 × 1920 monitor shows the same layout, about half as big again.</div>
      <ButtonRow gap={6}>
        <OptionBtn active={!!info && info.h > info.w} onClick={() => { void window.electronAPI?.devUprightWindow?.(true) }}>Upright window</OptionBtn>
        <OptionBtn active={!!info && info.h <= info.w} onClick={() => { void window.electronAPI?.devUprightWindow?.(false) }}>Maximised</OptionBtn>
      </ButtonRow>
    </div>
  )
}

export function ThemePreviewPanel() {
  const devTheme = useStore(s => s.devTheme), appTheme = useStore(s => s.appTheme)
  const [pair, setPair] = useState<[PreviewKey, PreviewKey]>(flipPair)
  const [pasted, setPasted] = useState('')
  const [, redraw] = useState(0)
  if (!simAvailable) return null
  const setPairAt = (i: 0 | 1, k: PreviewKey) => { const p: [PreviewKey, PreviewKey] = [...pair]; p[i] = k; flipPair = p; setPair(p) }
  const shown: ThemeBase | null = devTheme === 'today' ? null : typeof devTheme === 'object' && devTheme ? devTheme : THEME_BASES[(devTheme ?? appTheme) as ThemeId]
  const w = shown ? worstNumbers(shown) : null
  const custom = parseThemeBase(pasted)
  const btn = (label: string, on: boolean, onClick: () => void, disabled = false) => (
    <button onClick={onClick} disabled={disabled}
      style={{ padding: '3px 6px', borderRadius: 4, border: `1px ${on ? 'solid var(--text-amber)' : 'dashed var(--border2)'}`, background: on ? 'var(--accent-amber-medium)' : 'transparent',
        color: on ? 'var(--text-amber)' : 'var(--text-inactive)', fontSize: 10, fontFamily: 'var(--font-ui)', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.45 : 1 }}>{label}</button>
  )
  const sel = (i: 0 | 1) => (
    <select value={pair[i]} onChange={e => setPairAt(i, e.target.value as PreviewKey)}
      style={{ fontSize: 10, fontFamily: 'var(--font-ui)', background: 'var(--bg-tile)', color: 'var(--text-default)', border: '1px solid var(--border2)', borderRadius: 4, padding: '2px 4px' }}>
      {PREVIEW_KEYS.map(k => <option key={k} value={k}>{PREVIEW_NAMES[k]}</option>)}
    </select>
  )
  const fmt = (v: number, need: number) => <span style={{ color: v >= need ? 'var(--status-success-text)' : 'var(--color-input-error)' }}>{v.toFixed(2)}</span>
  return (
    <div style={{ marginTop: 12, padding: 8, border: '1px dashed var(--border2)', borderRadius: 4, display: 'grid', gap: 8 }}>
      <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Preview · not saved</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {btn('Saved theme', devTheme === null, () => useStore.getState().setDevTheme(null))}
        {PREVIEW_KEYS.map(k => <span key={k}>{btn(PREVIEW_NAMES[k], devTheme === k, () => useStore.getState().setDevTheme(k))}</span>)}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 10, color: 'var(--text-muted)' }}>
        System says {([null, 'dark', 'light'] as const).map(v => <span key={String(v)}>{btn(v ?? 'the real one', pretendedSystemTheme() === v, () => { pretendSystemTheme(v); redraw(n => n + 1) })}</span>)}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 10, color: 'var(--text-muted)' }}>
        Compare {sel(0)} ↔ {sel(1)} {btn('Flip (F8)', false, () => { const s = useStore.getState(); s.setDevTheme(s.devTheme === pair[0] ? pair[1] : pair[0]) })}
      </div>
      <div style={{ display: 'grid', gap: 4 }}>
        <textarea value={pasted} onChange={e => setPasted(e.target.value)} rows={2} spellCheck={false}
          placeholder="Six colours: Background · Surface · Line · Text · Quiet text · Accent"
          style={{ fontSize: 10, fontFamily: 'var(--font-mono)', background: 'var(--bg-field)', color: 'var(--text-default)', border: '1px solid var(--border2)', borderRadius: 4, padding: 4, resize: 'vertical' }} />
        <div style={{ display: 'flex', gap: 4 }}>
          {btn(custom ? 'Show these colours' : 'Paste six #hex colours', typeof devTheme === 'object' && devTheme !== null, () => custom && useStore.getState().setDevTheme(custom), !custom)}
        </div>
      </div>
      <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
        {w ? <>Worst contrast · text {fmt(w.text, 7)} · quiet {fmt(w.quiet, 4.5)} · accent {fmt(w.accent, 4.5)} · line {fmt(w.line, 3)} · on fill {fmt(w.onFill, 4.5)}</>
          : '2.0 as released: no contrast check (it is the look before the themes)'}
      </div>
    </div>
  )
}

export const APPEARANCE_DEFS: SettingDef[] = [
  { id: 'theme', icon: Palette, kind: 'choice', Control: ThemeControl, Extra: ThemeEditor },
  { id: 'handColors', icon: Hand, kind: 'choice', Control: HandColorsControl },
  { id: 'appZoom', icon: ZoomIn, kind: 'inline', Control: AppZoomControl, Glance: AppZoomGlance, glanceQuickOnly: true, Extra: AppZoomCap,
    Description: () => <>{t`Makes everything in Orfeo bigger or smaller. Ctrl + / Ctrl − / Ctrl 0 work exactly as in a web browser.`} {t`Click`} <InlineIcon><RotateCcw size={10} /></InlineIcon> {t`to reset.`}</> },
  {
    id: 'fitToWindow', icon: Scaling, kind: 'switch',
    Control: () => { const v = useStore(s => s.fitToWindow); return <Switch value={v} onChange={useStore.getState().setFitToWindow} label={t`Fit to the window`} /> },
  },
  {
    id: 'tooltips', icon: MessageSquare, kind: 'switch',
    Control: () => { const v = useStore(s => s.tooltipsEnabled); return <Switch value={v} onChange={useStore.getState().setTooltipsEnabled} label={t`Tooltips`} /> },
  },
  { id: 'tours', icon: Signpost, kind: 'choice', Control: ToursControl },
  {
    id: 'supportNote', icon: Heart, kind: 'switch',
    Control: () => { const v = useStore(s => s.supportNoteEnabled); return <Switch value={v} onChange={useStore.getState().setSupportNoteEnabled} label={t`Enjoying Orfeo?`} /> },
  },
  {
    id: 'starmap', icon: Sparkles, kind: 'switch',
    Control: () => { const v = useStore(s => s.starmapEnabled); return <Switch value={v} onChange={useStore.getState().setStarmapEnabled} label={t`Starmap`} /> },
  },
]
