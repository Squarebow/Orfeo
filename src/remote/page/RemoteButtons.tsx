// ── The buttons a tablet or phone presses (the computer does the work) ──────
// Each shows the computer's state (mirrored into this page's stores) and sends
// a press; the change comes back from the computer, so both always agree.
import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Play, Pause, SkipBack, Minus, Plus, Hourglass, Repeat, Piano, Spotlight, NotebookText } from 'lucide-react'
import { useStore } from '../../store'
import { usePractice, type PracticeHand } from '../../practice/practiceMode'
import { useWaiting } from '../../practice/listen'
import { useReview } from '../../practice/reviewState'
import { useSession } from '../../practice/session'
import { useProgress } from '../../components/Practice/PracticeProgress'
import { songTitle } from '../../utils/songTitle'
import { barAt } from '../../practice/loopBars'
import { t } from '../../utils/i18n'
import { press } from './tabletLink'

const AMBER = 'var(--text-amber)'

/** A phone held sideways: hardly any height, so everything saves on it. */
const SHORT = '(orientation: landscape) and (max-height: 500px)'
export function useShortScreen(): boolean {
  const [short, setShort] = useState(() => window.matchMedia(SHORT).matches)
  useEffect(() => {
    const m = window.matchMedia(SHORT)
    const on = () => setShort(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return short
}
/** Buttons in one line: a little smaller, the ones with an icon without their word. */
export const Compact = createContext(false)
const Word = ({ children }: { children: string }) => (useContext(Compact) ? null : <>{children}</>)

export function useRemoteView() {
  const midi = useStore((s) => s.midi)
  const barStarts = useStore((s) => s.barStarts)
  const currentTime = useStore((s) => s.currentTime)
  const playingNow = useStore((s) => s.playbackState === 'playing')
  const holding = useWaiting((s) => s.holding)   // waiting for your notes is still playing, to you
  const playing = playingNow || holding
  const bpm = useStore((s) => s.bpm)
  const originalBpm = useStore((s) => s.originalBpm)
  const loopOn = useStore((s) => s.loopRegionActive && s.loopStart !== null && s.loopEnd !== null && s.loopEnd > s.loopStart)
  const p = usePractice()
  const reviewOpen = useReview((s) => s.open), progressOpen = useProgress((s) => s.open), cardOpen = useSession((s) => s.cardOpen)
  const logOpen = reviewOpen || progressOpen || cardOpen
  const bars = Math.max(1, barStarts.length)
  return {
    title: midi ? songTitle(midi.fileName) : '',
    bar: barAt(currentTime, barStarts), bars,
    progress: midi?.duration ? Math.min(1, currentTime / midi.duration) : 0,
    playing, loopOn, logOpen,
    speed: originalBpm > 0 ? Math.round((bpm / originalBpm) * 100) : 100,
    way: p.way, hand: (p.onlyHand ?? (p.way === 'practise' ? p.hand : 'B')) as PracticeHand,
    handsChoice: p.way === 'practise' && !p.onlyHand && !p.trial,
    waitOn: p.waitOn, waitShown: p.way === 'practise', trial: p.trial,
  }
}

export function Btn({ onPress, on, label, children, big, wide, disabled }: {
  onPress: () => void; on?: boolean; label: string; children: ReactNode; big?: boolean; wide?: boolean; disabled?: boolean
}) {
  const compact = useContext(Compact)
  const size = compact ? 40 : big ? 64 : 48
  const style: CSSProperties = {
    minWidth: wide ? size * (compact ? 1.4 : 1.6) : size, height: size, borderRadius: big ? 18 : 12, padding: compact ? '0 9px' : '0 12px', boxSizing: 'border-box',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    background: on ? 'var(--accent-amber-tint-bg)' : 'var(--bg-raised, rgba(255,255,255,0.06))',
    color: on ? AMBER : 'var(--text-primary)', border: 'none', fontSize: big ? 17 : 14, fontWeight: 600,
    opacity: disabled ? 0.4 : 1, touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', cursor: 'pointer',
  }
  return <button aria-label={label} aria-pressed={on} disabled={disabled} onClick={onPress} style={style}>{children}</button>
}

export function PlayButton({ big }: { big?: boolean }) {
  const v = useRemoteView()
  return (
    <Btn big={big} wide label={v.playing ? t`Pause` : t`Play`} on={v.playing} onPress={() => press({ action: 'togglePlay' })}>
      {v.playing ? <Pause size={big ? 30 : 22} /> : <Play size={big ? 30 : 22} />}
    </Btn>
  )
}

export function BarStartButton({ big }: { big?: boolean }) {
  return <Btn big={big} label={t`Back to the start of the bar`} onPress={() => press({ action: 'barStart' })}><SkipBack size={big ? 26 : 20} /></Btn>
}

export function TempoButtons({ big }: { big?: boolean }) {
  const v = useRemoteView()
  const compact = useContext(Compact)
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: compact ? 2 : 8 }}>
      <Btn big={big} label={t`Slower`} onPress={() => press({ action: 'tempo', args: { step: -1 } })}><Minus size={big ? 24 : 18} /></Btn>
      <span style={{ minWidth: compact ? 46 : 58, textAlign: 'center', fontVariantNumeric: 'tabular-nums', fontSize: big ? 18 : 14 }}>{t`${v.speed} %`}</span>
      <Btn big={big} label={t`Faster`} onPress={() => press({ action: 'tempo', args: { step: 1 } })}><Plus size={big ? 24 : 18} /></Btn>
    </span>
  )
}

export function HandButtons({ big }: { big?: boolean }) {
  const v = useRemoteView()
  const compact = useContext(Compact)
  if (!v.handsChoice) return null
  const names: Record<PracticeHand, string> = { L: t`Left`, B: t`Both`, R: t`Right` }
  return (
    <span style={{ display: 'inline-flex', gap: compact ? 4 : 6 }}>
      {(['L', 'B', 'R'] as PracticeHand[]).map((h) => (
        <Btn key={h} big={big} on={v.hand === h} label={names[h]} onPress={() => press({ action: 'hand', args: { hand: h } })}>{names[h]}</Btn>
      ))}
    </span>
  )
}

export function WaitButton({ big }: { big?: boolean }) {
  const v = useRemoteView()
  if (!v.waitShown) return null
  return <Btn big={big} on={v.waitOn} label={t`Wait`} onPress={() => press({ action: 'wait', args: { on: !v.waitOn } })}><Hourglass size={big ? 22 : 18} /><Word>{t`Wait`}</Word></Btn>
}

export function LoopButton({ big }: { big?: boolean }) {
  const v = useRemoteView()
  return <Btn big={big} on={v.loopOn} label={t`Loop`} onPress={() => press({ action: 'loop', args: { on: !v.loopOn } })}><Repeat size={big ? 22 : 18} /><Word>{t`Loop`}</Word></Btn>
}

export function WayButtons({ big }: { big?: boolean }) {
  const v = useRemoteView()
  const compact = useContext(Compact)
  return (
    <span style={{ display: 'inline-flex', gap: compact ? 4 : 6 }}>
      <Btn big={big} on={v.way === 'practise' || v.way === 'wait'} label={t`Play along`} onPress={() => press({ action: 'way', args: { way: 'practise' } })}><Piano size={18} /><Word>{t`Play along`}</Word></Btn>
      <Btn big={big} on={v.way === 'perform'} disabled={v.trial} label={t`Spotlight`} onPress={() => press({ action: 'way', args: { way: 'perform' } })}><Spotlight size={18} /><Word>{t`Spotlight`}</Word></Btn>
    </span>
  )
}

export function LogButton({ big }: { big?: boolean }) {
  const v = useRemoteView()
  return <Btn big={big} on={v.logOpen} label={t`Session`} onPress={() => press({ action: 'session', args: { open: !v.logOpen } })}><NotebookText size={big ? 22 : 18} /></Btn>
}
