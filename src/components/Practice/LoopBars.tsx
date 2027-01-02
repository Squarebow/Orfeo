import { useRef, useState, type CSSProperties } from 'react'
import { Repeat, Minus, Plus, ArrowRightToLine } from 'lucide-react'
import { useStore } from '../../store'
import { usePlayback } from '../../hooks/usePlayback'
import { t } from '../../utils/i18n'
import { TBtn } from '../Transport/TopBar'
import { AMBER, BarPop, MiniSwitch, PopItem, PopDivider, popHeading } from './practiceBar'
import { barAt, barsOfLoop, loopOfBars } from '../../practice/loopBars'
import { loopPlayStart } from '../../practice/leadIn'
import { useWaiting } from '../../practice/listen'

// ── Practice mode's Loop: pick the bars by number (5. 12. review: a loop
// could only be made with Alt+drag on the roll, which nobody finds). Each
// change loops at once; Alt+drag still works and shows here. ───────────────

export default function LoopBars({ disabled }: { disabled?: boolean }) {
  const midi = useStore(s => s.midi)
  const barStarts = useStore(s => s.barStarts)
  const loopStart = useStore(s => s.loopStart)
  const loopEnd = useStore(s => s.loopEnd)
  const active = useStore(s => s.loopRegionActive)
  const leadOn = useStore(s => s.loopLeadIn)
  const playing = useStore(s => s.playbackState === 'playing')
  const { seek } = usePlayback()
  const [open, setOpen] = useState(false)
  // no loop yet: the bars it would suggest, shown but not looped until you choose
  const [draft, setDraft] = useState<{ from: number; to: number } | null>(null)
  const btnRef = useRef<HTMLSpanElement>(null)
  const total = Math.max(1, barStarts.length)
  const dur = midi?.duration ?? 0
  const hasLoop = loopStart !== null && loopEnd !== null && loopEnd > loopStart
  const whole = hasLoop && loopStart! <= 1e-3 && loopEnd! >= dur - 1e-3
  const bars = hasLoop ? barsOfLoop(loopStart!, loopEnd!, barStarts) : null

  const loopBars = (from: number, to: number) => {
    const l = loopOfBars(from, to, barStarts, dur)
    const s = useStore.getState()
    s.setLoopRegion(l.start, l.end)
    s.setLoopRegionActive(true)
    // stopped outside the new loop: start from its first bar (or the lead-in bar before it)
    if (!playing && (s.currentTime < l.start - 1e-3 || s.currentTime >= l.end)) seek(loopPlayStart() ?? l.start)
  }
  // stopped at the loop's start: the playhead moves to the new one with the switch
  const setLeadIn = (on: boolean) => {
    const was = loopPlayStart()
    useStore.getState().setLoopLeadIn(on)
    const s = useStore.getState(), now = loopPlayStart()
    if (!looping || playing || useWaiting.getState().holding || was === null || now === null || was === now) return
    if (Math.abs(s.currentTime - was) < 0.05 || (!on && s.currentTime >= was && s.currentTime < now)) seek(now)
  }
  const openPop = () => {
    // no loop yet: the four bars from where you are, offered (opening the panel changes nothing)
    const here = barAt(useStore.getState().currentTime, barStarts)
    setDraft(hasLoop ? null : { from: here, to: Math.min(total, here + 3) })
    setOpen(true)
  }
  const shown = bars ?? draft ?? { from: 1, to: 1 }
  const from = shown.from, to = shown.to
  const looping = active && hasLoop

  const title = active && hasLoop ? (whole ? t`Looping the whole song` : t`Looping bars ${from}–${to}`) : t`Loop`
  return (
    <>
      <span ref={btnRef} style={{ display: 'flex' }}>
        <TBtn onClick={() => (open ? setOpen(false) : openPop())} disabled={disabled || !midi} active={active && hasLoop}
          title={title} description={t`Click to choose the bars that go round.`}>
          <Repeat size={15} strokeWidth={1.5} />
        </TBtn>
      </span>
      {open && (
        <BarPop anchor={btnRef.current} width={260} onClose={() => setOpen(false)} label={t`Loop`}>
          <div style={popHeading}>{t`Loop`}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto auto auto auto', alignItems: 'center', justifyContent: 'start', columnGap: 8, padding: '6px 14px 10px', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--text-default)' }}>
            <span>{t`Bars`}</span>
            <BarStepper value={from} min={1} max={total} label={t`First bar`} onChange={v => loopBars(v, Math.max(v, to))} />
            <span>{t`to`}</span>
            <BarStepper value={to} min={from} max={total} label={t`Last bar`} onChange={v => loopBars(from, v)} />
          </div>
          {!looping && <PopItem onClick={() => loopBars(from, to)}>{t`Loop bars ${from}–${to}`}</PopItem>}
          <PopDivider />
          <PopItem on={leadOn} onClick={() => setLeadIn(!leadOn)}
            hint={t`Each round starts one bar early, so your hands are in place when your bars come. That bar isn't counted. Bar 1 has no bar before it.`}>
            <ArrowRightToLine size={14} color={AMBER} />
            <span style={{ flex: 1 }}>{t`Lead-in bar`}</span>
            <MiniSwitch on={leadOn} />
          </PopItem>
          <PopDivider />
          <PopItem on={looping && whole} onClick={() => loopBars(1, total)}>{t`The whole song`}</PopItem>
          <PopItem on={!looping} onClick={() => { useStore.getState().setLoopRegionActive(false); setOpen(false) }}
            hint={t`Or hold Alt and drag across the roll to choose the bars.`}>{t`No loop`}</PopItem>
        </BarPop>
      )}
    </>
  )
}

function BarStepper({ value, min, max, label, onChange }: { value: number; min: number; max: number; label: string; onChange: (v: number) => void }) {
  const b: CSSProperties = {
    width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, cursor: 'pointer',
    background: 'none', border: '1px solid var(--border2)', borderRadius: 4, color: 'var(--text-active)',
  }
  return (
    <span role="group" aria-label={label} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <button aria-label={t`${label}: one bar earlier`} disabled={value <= min} onClick={() => onChange(value - 1)} style={{ ...b, opacity: value <= min ? 0.35 : 1 }}><Minus size={12} /></button>
      <span style={{ minWidth: 26, textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: 13, color: AMBER }}>{value}</span>
      <button aria-label={t`${label}: one bar later`} disabled={value >= max} onClick={() => onChange(value + 1)} style={{ ...b, opacity: value >= max ? 0.35 : 1 }}><Plus size={12} /></button>
    </span>
  )
}
