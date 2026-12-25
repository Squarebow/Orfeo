import type { CSSProperties } from 'react'
import { ZoomIn, Grid3x3, Minus, Sparkles, ToggleLeft, ToggleRight, Undo2 } from 'lucide-react'
import { useStore } from '../../../store'
import { HitEffectPreview } from '../HitEffectPreview'
import type { HitEffectPattern } from '../../../types'
import Tooltip from '../../Tooltip'
import { Switch, OptionBtn, RollZoomStepper, GlanceLine, SubLabel, HelpText, HitEffectColorSwatch, SettingsDropdown } from '../controls'
import type { SettingDef } from '../types'
import { t } from '../../../utils/i18n'
import { NES } from '../../../utils/noteEditorState'
import { cmdChopNotes } from '../../../utils/joinNotes'
import { devBox, devHead } from './practice'

export const HIT_EFFECT_DESCRIPTIONS: Record<HitEffectPattern, string> = {
  glowBloom: t`Soft radial glow that blooms outward and fades.`,
  rippleRing: t`Expanding concentric rings, like a ripple in water.`,
  particleBurst: t`Small particles spray upward and fall back down with gravity.`,
  smokePlume: t`Soft blurred smoke wisps drift upward, shifting color as they dissipate.`,
  colorAura: t`A soft glowing blob that pulses outward while cycling through colors.`,
  starburstNova: t`Sharp radiating rays with a bright flash — explosive and energetic.`,
  cometTrail: t`A bright streak shoots upward with a fading trail behind it.`,
}

function RollZoomSuffix() {
  const zoomLevel = useStore(s => s.zoomLevel)
  return <>— {Math.round(zoomLevel * 100)}%</>
}
function RollZoomGlance() {
  const zoomLevel = useStore(s => s.zoomLevel)
  return <GlanceLine>{t`${Math.round(6 / zoomLevel * 10) / 10}s visible · higher = notes appear larger`}</GlanceLine>
}

function Slider({ label, value, min, max, step, onChange, digits }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; digits: number
}) {
  return (
    <>
      <SubLabel>{`${label} — ${value.toFixed(digits)}`}</SubLabel>
      <Tooltip title={t`Drag to change`} oneLine wrapperStyle={{ display: 'block', width: '100%' }}>
        <input
          type="range" min={min} max={max} step={step} value={value}
          onChange={e => onChange(Number(e.target.value))}
          className="orfeo-slider-amber"
          style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
        />
      </Tooltip>
    </>
  )
}

function VisualEffectsExtra() {
  const on = useStore(s => s.hitEffectsEnabled)
  const scope = useStore(s => s.hitEffectScope)
  const setScope = useStore(s => s.setHitEffectScope)
  const color = useStore(s => s.hitEffectColor)
  const setColor = useStore(s => s.setHitEffectColor)
  const pattern = useStore(s => s.hitEffectPattern)
  const setPattern = useStore(s => s.setHitEffectPattern)
  const intensity = useStore(s => s.hitEffectBloomIntensity)
  const spread = useStore(s => s.hitEffectBloomSpread)
  const threshold = useStore(s => s.hitEffectBloomThreshold)
  if (!on) return null
  const st = useStore.getState()
  // three columns: scope and colour | pattern | sliders; the closing note runs under all three
  const col = { minWidth: 0 } as const
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', columnGap: 16, alignItems: 'start' }}>
      <div style={col}>
      <SubLabel>{t`Scope & Color`}</SubLabel>
      <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'stretch' }}>
        <Tooltip
          title={scope === 'keyboard' ? t`Piano tracks only` : t`All tracks`}
          description={scope === 'keyboard'
            ? t`Effects on keyboard tracks only — click to include every track in the file.`
            : t`Effects on every track in the file — click to limit to keyboard tracks only.`}
          wrapperStyle={{ width: 116, flexShrink: 0 }}
        >
          <button
            onClick={() => setScope(scope === 'keyboard' ? 'all' : 'keyboard')}
            style={{ width: 116, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, padding: 0, border: 'none', background: 'none', fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', cursor: 'pointer' }}
          >
            {scope === 'keyboard'
              ? <ToggleLeft size={16} strokeWidth={1.5} style={{ flexShrink: 0, color: 'var(--text-amber)' }} />
              : <ToggleRight size={16} strokeWidth={1.5} style={{ flexShrink: 0, color: 'var(--text-amber)' }} />}
            <span style={{ color: 'var(--text-faint)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'left' }}>
              {scope === 'keyboard' ? t`Piano only` : t`All tracks`}
            </span>
          </button>
        </Tooltip>
        <HitEffectColorSwatch color={color} onChange={setColor} />
        {color && (
          <Tooltip title={t`Use each track's own color again`} wrapperStyle={{ flexShrink: 0 }}>
            <button
              onClick={() => setColor(null)}
              style={{ display: 'flex', alignItems: 'center', color: 'var(--text-dimmest)', background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px', flexShrink: 0 }}
              onMouseEnter={e => e.currentTarget.style.color = 'var(--text-amber)'}
              onMouseLeave={e => e.currentTarget.style.color = 'var(--text-dimmest)'}
            ><Undo2 size={11} /></button>
          </Tooltip>
        )}
      </div>
      </div>
      <div style={col}>
      <SubLabel>{t`Pattern`}</SubLabel>
      {/* narrower than its column, so the sliders on the right have room to breathe */}
      <div style={{ width: '82%' }}>
      <SettingsDropdown
        value={pattern}
        onChange={v => setPattern(v as HitEffectPattern)}
        options={(Object.keys(HIT_EFFECT_DESCRIPTIONS) as HitEffectPattern[]).map(p => ({
          value: p,
          label: { glowBloom: t`Glow Bloom`, rippleRing: t`Ripple Ring`, particleBurst: t`Particle Burst`, smokePlume: t`Smoke Plume`, colorAura: t`Color Aura`, starburstNova: t`Starburst Nova`, cometTrail: t`Comet Trail` }[p],
          title: HIT_EFFECT_DESCRIPTIONS[p],
        }))}
      />
      </div>
      <HelpText>{HIT_EFFECT_DESCRIPTIONS[pattern]}</HelpText>
      </div>
      <div style={col}>
      <Slider label={t`Intensity`} value={intensity} min={0} max={4} step={0.1} digits={1} onChange={st.setHitEffectBloomIntensity} />
      <Slider label={t`Spread`} value={spread} min={0} max={12} step={0.5} digits={1} onChange={st.setHitEffectBloomSpread} />
      <Slider label={t`Threshold`} value={threshold} min={0} max={1} step={0.05} digits={2} onChange={st.setHitEffectBloomThreshold} />
      </div>
      </div>
      <HelpText>{t`Lower values make more of the effect glow; higher values only bloom the brightest parts.`}</HelpText>
      <HitEffectPreview label={t`Preview`} />
    </>
  )
}

// ── Dev Tools: chop long notes into sixteenths, to try Join notes ─────────────
export function ChoppedNotesPanel() {
  const active = useStore(s => s.noteEditorActive)
  const ready = active && NES.editMidi !== null
  const chop = (fast: boolean) => {
    const editMidi = NES.editMidi
    if (!useStore.getState().noteEditorActive || !editMidi) return
    const st = useStore.getState()
    const solo = st.noteEditorSoloTrackIndex
    const drums = new Set(st.tracks.filter(t => t.isDrum).map(t => t.index))
    const tracks = editMidi.tracks.filter(t => {
      const idx = (t as any).index
      if (solo !== null) return idx === solo
      return !drums.has(idx) && (t as any).channel !== 9
    })
    // fast: short enough (under 80 ms) that no hand could repeat them, what the Lesson arranger looks for
    const ppq = editMidi.header.ppq
    let piece = ppq / 4
    if (fast) while (piece > 2 && editMidi.header.ticksToSeconds(piece) > 0.08) piece /= 2
    const cmd = cmdChopNotes(tracks, ppq, piece)
    if (!cmd) return
    cmd.apply()
    NES.history.push(cmd)
    NES.syncEditedNotes()
    NES.dirty = true
    NES.needsFlatRebuild = true
    NES.onHistoryChange?.()
  }
  return (
    <div style={devBox}>
      <div style={devHead}>Chopped notes · test builds only</div>
      <div>In the open Note Editor, chops every long note into short ones, as a damaged file would arrive. Sixteenths: to try Join notes. Very short: faster than a hand can repeat a key, so after Save the Lesson arranger finds them and offers to join them. One undo step; nothing is saved unless you press Save.</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        <OptionBtn active={false} onClick={() => chop(false)}>{ready ? 'Chop into sixteenths' : 'Open the Note Editor first'}</OptionBtn>
        {ready && <OptionBtn active={false} onClick={() => chop(true)}>Chop very short</OptionBtn>}
      </div>
    </div>
  )
}

export const PIANO_ROLL_DEFS: SettingDef[] = [
  { id: 'rollZoom', icon: ZoomIn, kind: 'choice', Control: RollZoomStepper, Glance: RollZoomGlance, NameSuffix: RollZoomSuffix },
  {
    id: 'barNumbers', icon: Grid3x3, kind: 'switch',
    Control: () => { const v = useStore(s => s.showBarNumbers); return <Switch value={v} onChange={useStore.getState().setShowBarNumbers} label={t`Bar numbers & grid lines`} /> },
  },
  {
    id: 'playbar', icon: Minus, kind: 'switch',
    Control: () => { const v = useStore(s => s.playbarVisible); return <Switch value={v} onChange={useStore.getState().setPlaybarVisible} label={t`Show Playbar`} /> },
  },
  {
    id: 'visualEffects', icon: Sparkles, kind: 'switch', Extra: VisualEffectsExtra,
    Control: () => { const v = useStore(s => s.hitEffectsEnabled); return <Switch value={v} onChange={useStore.getState().setHitEffectsEnabled} label={t`Visual Effects`} /> },
  },
]
