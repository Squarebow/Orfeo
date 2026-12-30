// ── The page's frame: connecting, a tap to start, and which screen to show ──
import { useEffect, useState, type ReactNode } from 'react'
import { useStore } from '../../store'
import { usePractice } from '../../practice/practiceMode'
import { useReview } from '../../practice/reviewState'
import { useSession } from '../../practice/session'
import { useProgress } from '../../components/Practice/PracticeProgress'
import { applyTheme } from '../../theme/applyTheme'
import { resolveTheme } from '../../theme/themes'
import { songTitle } from '../../utils/songTitle'
import { t } from '../../utils/i18n'
import { Maximize } from 'lucide-react'
import { useTabletLink, pairWith } from './tabletLink'
import { cleanPin, PIN_LEN } from '../pin'
import { keepAwake, useAwake } from './keepAwake'
import { isAppleTouch } from './awakeRules'
import TabletScreen from './TabletScreen'
import PhoneRemote from './PhoneRemote'
import DeviceName from './DeviceName'
import OrfeoMark from '../../components/OrfeoMark'

type Look = 'full' | 'remote'
const LOOK_STORE = 'orfeo-remote-look'
const sizeGuess = (): Look => (Math.min(window.innerWidth, window.innerHeight) < 600 ? 'remote' : 'full')
function savedLook(): Look | null { try { const v = localStorage.getItem(LOOK_STORE); return v === 'full' || v === 'remote' ? v : null } catch { return null } }

// Android and iPad browsers can fill the screen, only from a tap; an iPhone's can't
const page = document.documentElement as any
const CAN_FILL = typeof page.requestFullscreen === 'function' && document.fullscreenEnabled !== false
// once, on the tap that asks for it: the browser shows its own note every time
const fillScreen = () => { if (CAN_FILL && !document.fullscreenElement) void page.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}) }

// opened from Dev Tools › Tablet screen (the test window on the computer)
const DEV_WINDOW = new URLSearchParams(location.search).get('dev') === '1'
const APPLE = isAppleTouch(navigator.userAgent, navigator.platform, navigator.maxTouchPoints ?? 0)

// typed instead of scanned (a device without a camera)
function PinForm() {
  const [typed, setTyped] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    const pin = cleanPin(typed)
    if (!pin) { setNote(t`Type all six numbers.`); return }
    setBusy(true)
    const r = await pairWith(pin)
    setBusy(false)
    if (r === 'wrong') setNote(t`Those numbers don't match. Check them on Orfeo.`)
    else if (r === 'wait') setNote(t`Too many tries. Wait a minute, then try again.`)
    else if (r === 'offline') setNote(t`Orfeo doesn't answer. Is it running, with Second screen on?`)
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit() }} style={{ display: 'grid', gap: 10, justifyItems: 'center', marginTop: 8 }}>
      <input value={typed} onChange={(e) => { setTyped(e.target.value); setNote('') }} inputMode="numeric" autoComplete="one-time-code"
        maxLength={PIN_LEN + 2} placeholder="000 000" aria-label={t`The six numbers shown on Orfeo`}
        style={{ fontSize: 28, letterSpacing: 4, textAlign: 'center', width: 200, padding: '10px 12px', borderRadius: 12, border: '1px solid var(--border2)', background: 'var(--bg-raised, #222)', color: 'var(--text-primary)', fontFamily: 'monospace' }} />
      <button type="submit" disabled={busy} style={{ fontSize: 18, padding: '12px 26px', borderRadius: 14, border: 'none', background: 'var(--accent-amber-tint-bg)', color: 'var(--text-amber)', fontWeight: 600 }}>{t`Connect`}</button>
      <div style={{ minHeight: 20, color: 'var(--text-amber)', fontSize: 14 }}>{note}</div>
    </form>
  )
}

// Everything before practice mode: Orfeo's logo in the upper part, always in the same place, with room around it, then the words; `foot` sits at the bottom of the screen
function Center({ children, foot }: { children: ReactNode; foot?: ReactNode }) {
  return (
    <div style={{ height: '100%', overflow: 'auto', display: 'grid', gridTemplateRows: 'auto auto 1fr', gridTemplateColumns: 'minmax(0, 1fr)', overflowWrap: 'anywhere', justifyItems: 'center', textAlign: 'center', boxSizing: 'border-box', padding: 'calc(clamp(20px, 14vh, 140px) + env(safe-area-inset-top)) 24px calc(20px + env(safe-area-inset-bottom))' }}>
      <OrfeoMark height={96} style={{ width: 'auto', height: 'clamp(56px, 12vh, 112px)', marginBottom: 'clamp(24px, 9vh, 88px)' }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, maxWidth: 420, alignContent: 'start' }}>{children}</div>
      {foot && <div style={{ alignSelf: 'end', paddingTop: 24, maxWidth: 420, color: 'var(--text-secondary)', fontSize: 13 }}>{foot}</div>}
    </div>
  )
}

export default function TabletApp() {
  const phase = useTabletLink((s) => s.phase)
  const offsetMs = useTabletLink((s) => s.offsetMs)
  const appTheme = useStore((s) => s.appTheme)
  const midi = useStore((s) => s.midi)
  const practising = usePractice((s) => s.active)
  const reviewOpen = useReview((s) => s.open), progressOpen = useProgress((s) => s.open), cardOpen = useSession((s) => s.cardOpen)
  const logOpen = reviewOpen || progressOpen || cardOpen
  const [started, setStarted] = useState(false)
  const [look, setLook] = useState<Look>(() => savedLook() ?? sizeGuess())
  const awakeStopped = useAwake((s) => s.stopped)
  const [awakeNoteClosed, setAwakeNoteClosed] = useState(false)
  const [filled, setFilled] = useState(() => !!document.fullscreenElement)
  useEffect(() => {
    const on = () => setFilled(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  const themeEdits = useStore((s) => s.themeEdits)
  useEffect(() => { if (appTheme) applyTheme(resolveTheme(appTheme, themeEdits ?? {})) }, [appTheme, themeEdits])
  useEffect(() => {
    // a screen chosen by hand stays, also when the phone is turned
    const onResize = () => { if (!savedLook()) setLook(sizeGuess()) }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // on from the first tap anywhere (typing the numbers, naming the device), not only Tap to start
  useEffect(() => {
    const on = () => { void keepAwake() }
    document.addEventListener('click', on, { capture: true, once: true })
    return () => document.removeEventListener('click', on, { capture: true })
  }, [])

  const chooseLook = (l: Look) => { try { localStorage.setItem(LOOK_STORE, l) } catch {} ; setLook(l); if (l === 'full') fillScreen() }
  const start = () => {
    setStarted(true)
    if (look === 'full') fillScreen()
  }

  const cornerButton = { minWidth: 44, height: 40, display: 'grid', placeItems: 'center', padding: '0 12px', border: 'none', background: 'transparent', color: 'var(--text-secondary)', fontSize: 14, fontFamily: 'inherit', touchAction: 'manipulation' } as const
  const corner = (
    <div style={{ display: 'grid', gridAutoFlow: 'column' }}>
      {look === 'full' && CAN_FILL && !filled && <button onClick={fillScreen} aria-label={t`Full screen`} style={{ ...cornerButton, color: 'var(--text-amber)' }}><Maximize size={18} /></button>}
      <button onClick={() => chooseLook(look === 'full' ? 'remote' : 'full')} style={cornerButton}>{look === 'full' ? t`Remote` : t`Full screen`}</button>
    </div>
  )

  let body: ReactNode
  if (phase === 'badKey') body = <Center><div style={{ fontSize: 18 }}>{t`Scan the code on Orfeo, or type the six numbers shown under it.`}</div><div style={{ color: 'var(--text-secondary)' }}>{t`In Orfeo, click the tablet and phone icon next to Presentation mode.`}</div><PinForm /></Center>
  else if (phase === 'connecting') body = <Center><div style={{ fontSize: 18 }}>{t`Connecting to Orfeo…`}</div></Center>
  else if (!started) body = (
    <Center foot={APPLE && t`On iPhone and iPad, Low Power Mode can still turn the screen off.`}>
      <div style={{ fontSize: 20, fontWeight: 600 }}>{t`Connected to Orfeo`}</div>
      <DeviceName />
      <button onClick={start} style={{ fontSize: 18, padding: '16px 28px', borderRadius: 14, border: 'none', background: 'var(--accent-amber-tint-bg)', color: 'var(--text-amber)', fontWeight: 600 }}>{t`Tap to start`}</button>
      <div style={{ color: 'var(--text-secondary)', fontSize: 14 }}>{t`The screen stays on while you practise.`}</div>
    </Center>
  )
  else if (!practising) body = <Center><div style={{ fontSize: 18 }}>{t`Open practice mode on Orfeo`}</div>{midi && <div style={{ color: 'var(--text-secondary)' }}>{songTitle(midi.fileName)}</div>}<DeviceName /></Center>
  else body = look === 'remote' ? <PhoneRemote corner={corner} /> : <TabletScreen corner={corner} />

  return (
    <div style={{ position: 'fixed', inset: 0, boxSizing: 'border-box', paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)', background: 'var(--bg-deep)', color: 'var(--text-primary)', fontFamily: 'Inter, system-ui, sans-serif', userSelect: 'none', WebkitUserSelect: 'none' }}>
      {body}
      {DEV_WINDOW && <div style={{ position: 'absolute', left: 6, bottom: 6, fontSize: 11, opacity: 0.6, fontFamily: 'monospace' }}>{`clock offset ${Math.round(offsetMs)} ms · ${phase}`}</div>}
      {phase === 'reconnecting' && (
        <div style={{ position: 'absolute', top: 'calc(6px + env(safe-area-inset-top))', left: '50%', transform: 'translateX(-50%)', padding: '4px 12px', borderRadius: 8, background: 'var(--bg-raised, #222)', fontSize: 13, color: 'var(--text-amber)' }}>{t`Reconnecting…`}</div>
      )}
      {practising && started && logOpen && look === 'full' && (
        <div style={{ position: 'absolute', pointerEvents: 'none', top: 'calc(48px + env(safe-area-inset-top))', left: '50%', transform: 'translateX(-50%)', padding: '6px 14px', borderRadius: 8, background: 'var(--bg-raised, #222)', fontSize: 14 }}>{t`How it went is on the computer.`}</div>
      )}
      {started && awakeStopped && !awakeNoteClosed && (
        <button onClick={() => setAwakeNoteClosed(true)}
          style={{ position: 'absolute', bottom: 'calc(10px + env(safe-area-inset-bottom))', left: '50%', transform: 'translateX(-50%)', width: 'min(92vw, 440px)', padding: '10px 14px', borderRadius: 10, border: 'none', background: 'var(--bg-raised, #222)', color: 'var(--text-amber)', fontSize: 14, lineHeight: 1.35, textAlign: 'center', boxShadow: '0 4px 18px rgba(0,0,0,0.45)' }}>
          {APPLE ? t`Low Power Mode lets the screen turn off. Turn it off in Settings › Battery to keep the screen on.` : t`The screen may turn off by itself. Tap here to keep it on.`}
          {APPLE && <span style={{ display: 'block', marginTop: 4, fontSize: 12, color: 'var(--text-secondary)' }}>{t`Tap to close`}</span>}
        </button>
      )}
    </div>
  )
}
