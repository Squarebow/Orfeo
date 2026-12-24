import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Volume2, Gauge, Upload, FileAudio, Check, AudioWaveform } from 'lucide-react'
import { useStore } from '../../../store'
import { t } from '../../../utils/i18n'
import { OptionBtn, Switch, SoundfontActionLink, HelpText, ButtonRow, useSurface } from '../controls'
import { getSamplesSampleRate, getSamplesBufferSec } from '../../../hooks/useSamplesEngine'
import { MarqueeText } from '../../MarqueeText'
import {
  useSoundfontState, useOutputLatency, chooseSamplesFromQuick, selectSoundfont,
  downloadSoundfont, deleteSoundfont, importSoundfont, allSoundfonts,
} from '../../../hooks/useSoundfonts'
import type { SettingDef } from '../types'
import { useNativeAudio, stopNative } from '../../../audio/nativeClient'
import { setLowLatency, startEngine } from '../../../audio/useNativeEngine'
import { plainSoundError } from '../../../audio/plainSoundError'
import { useMidiSettings } from '../../../store/midiSettings'
import { IS_LINUX, IS_MAC, LOW_LATENCY_ON_OFF, NATIVE_AVAILABLE } from '../../../utils/platform'

// JACK chosen for Native (Linux), and whether it really plays there: false while
// the engine starts, and when no JACK server answered (it's on the system output then)
const useJackChosen = () => useStore((s) => s.nativeOutput) === 'jack' && IS_LINUX
const useOnJack = () => useNativeAudio((s) => s.status?.onJack ?? false)

function SoundEngineControl() {
  const audioEngine = useStore((s) => s.audioEngine)
  return (
    <ButtonRow vertical>
      <OptionBtn active={audioEngine === 'gm'} title={t`Generic — sounds like a 1996 Nokia phone`} oneLine
        onClick={async () => { if (useStore.getState().audioEngine === 'native') await stopNative(); useStore.getState().setAudioEngine('gm') }}>GM</OptionBtn>
      <OptionBtn active={audioEngine === 'samples'} title={t`Perfect for listening — real recorded instruments`} oneLine onClick={chooseSamplesFromQuick}>{t`Studio`}</OptionBtn>
      {NATIVE_AVAILABLE && <OptionBtn active={audioEngine === 'native'} title={t`Ideal for playing along on a connected keyboard`} oneLine onClick={() => useStore.getState().setAudioEngine('native')}>{t`Native`}</OptionBtn>}
    </ButtonRow>
  )
}

// The system's default output, by name ("Speakers (Realtek(R) Audio)") — what GM and
// Studio play through
function useDefaultOutputName(): string {
  const [name, setName] = useState('')
  useEffect(() => {
    const read = () => navigator.mediaDevices?.enumerateDevices?.().then(list => {
      const d = list.find(x => x.kind === 'audiooutput' && x.deviceId === 'default') ?? list.find(x => x.kind === 'audiooutput')
      // "Default - Speakers (Yeti Stereo Microphone) (b58e:9e84)" → "Speakers (Yeti Stereo Microphone)"
      setName((d?.label ?? '').replace(/^Default - /, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, ''))
    }).catch(() => {})
    void read()
    navigator.mediaDevices?.addEventListener?.('devicechange', read)
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', read)
  }, [])
  return name
}

const rowStyle = { display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', columnGap: 10, alignItems: 'baseline', marginTop: 4,
  fontSize: 10, fontFamily: 'var(--font-ui)', lineHeight: 1.4 } as const
// `marquee`: a long name (a sound card's) that scrolls into view on hover when it doesn't fit
// `marquee`: the row's text (for content with styling, also pass it as children) —
// when it doesn't fit, it scrolls into view on hover
function InfoRow({ label, children, marquee }: { label: string; children?: ReactNode; marquee?: string }) {
  return (
    <div style={rowStyle}>
      <span style={{ color: 'var(--text-muted)' }}>{label}</span>
      {marquee !== undefined
        ? <div style={{ display: 'flex', minWidth: 0, textAlign: 'right' }}><MarqueeText name={marquee} spanStyle={{ color: 'var(--text-default)' }}>{children}</MarqueeText></div>
        : <span style={{ color: 'var(--text-default)', textAlign: 'right', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{children}</span>}
    </div>
  )
}
const amber = (s: ReactNode) => <span style={{ color: 'var(--text-amber)' }}>{s}</span>
const kHz = (rate: number) => `${Math.round(rate / 100) / 10} kHz`
const msOf = (sec: number) => `${Math.round(sec * 1000 * 10) / 10} ms`

// Four rows under the engine buttons, Setup and window, framed like a small
// display: the sound card, how Orfeo uses it, the delay from "play" to
// "heard", and the sound set playing
const glanceBox = { marginTop: 6, border: '1px solid var(--border)', borderRadius: 6, padding: '2px 8px 6px' } as const
// Settings window: the middle of three columns, amber-framed, as tall as its neighbours
const windowBox = { border: '1px solid var(--accent-amber-strong)', borderRadius: 6, padding: '2px 10px 6px', flex: 1 } as const
function SoundEngineGlance() {
  const surface = useSurface()
  return <SoundEngineRows box={surface === 'setup' ? glanceBox : windowBox} />
}
function SoundEngineRows({ box }: { box: CSSProperties }) {
  const audioEngine = useStore((s) => s.audioEngine)
  const samplesStatus = useSoundfontState((s) => s.samplesStatus)
  const latencySec = useOutputLatency()
  const defaultName = useDefaultOutputName()
  const gmExternal = useMidiSettings((s) => s.gmOutput)
  const native = useNativeAudio((s) => s.status)
  const phase = useNativeAudio((s) => s.phase)
  const error = useNativeAudio((s) => s.error)
  const wantsExclusive = useMidiSettings((s) => s.nativeExclusive)
  const fellBack = useNativeAudio((s) => s.fellBack)
  const jackChosen = useJackChosen()
  const latency = <InfoRow label={t`Latency`}>{latencySec > 0 ? amber(`${Math.round(latencySec * 1000)} ms`) : '—'}</InfoRow>
  const selectedSoundfont = useStore((s) => s.selectedSoundfont)
  const extraSoundfonts = useSoundfontState((s) => s.extra)
  // GM needs no sound set: its own built-in sounds, or none when it plays an external instrument
  const soundfontName = audioEngine === 'gm'
    ? (gmExternal ? '—' : t`Built-in GM`)
    : allSoundfonts(extraSoundfonts).find(sf => sf.id === selectedSoundfont)?.name ?? selectedSoundfont
  const soundfont = <InfoRow label={t`Soundfont`} marquee={soundfontName}>{amber(soundfontName)}</InfoRow>

  if (audioEngine === 'native') {
    if (phase === 'failed') return <HelpText>{t`Native engine unavailable:`} {plainSoundError(error ?? '')}</HelpText>
    if (phase !== 'running' || !native) return <InfoRow label={t`Sound card`}>{t`starting…`}</InfoRow>
    if (native.mode === 'none') return <InfoRow label={t`Sound card`}>{t`waiting for a sound card…`}</InfoRow>
    const noJack = jackChosen && !native.onJack
    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div style={box}>
          <InfoRow label={t`Sound card`} marquee={`${native.deviceName} ${noJack}`}>{native.deviceName}{noJack && <> · {amber(t`no JACK server`)}</>}</InfoRow>
        <InfoRow label={t`Mode`} marquee={`${native.onJack} ${native.mode} ${native.rate} ${native.bufferFrames}`}>{native.onJack ? amber('JACK') : native.mode === 'exclusive' ? amber(LOW_LATENCY_ON_OFF ? t`Low latency` : t`Exclusive (low latency)`) : LOW_LATENCY_ON_OFF ? t`Normal` : t`Shared`} · {kHz(native.rate)} · {msOf(native.bufferFrames / native.rate)} {t`buffer`}</InfoRow>
          {latency}
          {soundfont}
        </div>
        {noJack && <HelpText>{t`No JACK server answered, so Native plays through the system output. Start JACK, then choose JACK again.`}</HelpText>}
        {/* Low latency asked for, but the card couldn't do it: say why */}
        {wantsExclusive && !native.onJack && native.mode === 'shared' && native.fallbackReason && <HelpText>{LOW_LATENCY_ON_OFF ? t`Using a normal sound buffer instead of Low latency:` : t`Sharing the sound card instead of Exclusive:`} {native.fallbackReason}.</HelpText>}
      </div>
    )
  }
  const rate = getSamplesSampleRate(), buffer = getSamplesBufferSec()
  // Native was chosen but couldn't start, so Orfeo went back to Studio: say why
  const nativeFailed = audioEngine === 'samples' && fellBack
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
      <div style={box}>
        <InfoRow label={t`Sound card`} marquee={audioEngine === 'gm' && gmExternal ? gmExternal : defaultName || t`Default output`} />
        <InfoRow label={t`Mode`} marquee={`${audioEngine} ${gmExternal} ${samplesStatus} ${rate} ${buffer}`}>{audioEngine === 'gm' && gmExternal ? t`External instrument` : <>{t`Shared`}{audioEngine === 'samples' && samplesStatus === 'ready' && rate > 0 && <> · {kHz(rate)}{buffer > 0 && <> · {msOf(buffer)} {t`buffer`}</>}</>}</>}</InfoRow>
        {latency}
        {soundfont}
      </div>
      {nativeFailed && <HelpText>{t`Native couldn't play here, so Orfeo switched to Studio:`} {plainSoundError(fellBack)}</HelpText>}
    </div>
  )
}

// What the chosen engine is — only that one
function SoundEngineDescription() {
  const audioEngine = useStore((s) => s.audioEngine)
  const onJack = useOnJack()
  if (audioEngine === 'gm') return <>{t`The simple synth built into Orfeo: light, always ready, no sound set needed. It sounds basic — good for slow computers, or for playing through an external instrument (MIDI Keyboard › General MIDI sound).`}</>
  if (audioEngine === 'native') return <>{onJack
    ? t`The same sound sets as Studio, played by Orfeo's own engine into your JACK server, next to your other JACK programs.`
    : t`The same sound sets as Studio, played by Orfeo's own engine straight to your sound card: the shortest delay from key to sound.`}
    {IS_MAC && <> {amber(t`Experimental on macOS: if the sound crackles or comes late, switch back to Studio.`)}</>}
    {IS_LINUX && <> {amber(t`New on Linux: if the sound crackles or comes late, switch back to Studio.`)}</>}</>
  return <>{t`Real recorded instruments from a sound set (choose it under Sound Fonts). Plays through the system's mixer like any other app, with its usual delay.`}</>
}

const nativeHeading = { marginTop: 12, marginBottom: 7, fontSize: 'var(--text-xs)', color: 'var(--text-default)', fontWeight: 500, letterSpacing: '0.02em', textTransform: 'uppercase' } as const

// Native on Linux: play through the system's output, or into a running JACK server.
// Choosing JACK again after it found no server looks for one once more.
function NativeOutputButtons() {
  const output = useStore((s) => s.nativeOutput)
  const pick = (o: 'system' | 'jack') => {
    if (o !== output) useStore.getState().setNativeOutput(o)
    else if (o === 'jack' && useNativeAudio.getState().status?.onJack === false) void startEngine()
  }
  return (
    <>
      <div style={nativeHeading}>{t`Output`}</div>
      <ButtonRow>
        <OptionBtn active={output === 'system'} title={t`The sound output your system uses for every app`} onClick={() => pick('system')}>{t`System`}</OptionBtn>
        <OptionBtn active={output === 'jack'} title={t`A running JACK server, for use with other music software`} onClick={() => pick('jack')}>JACK</OptionBtn>
      </ButtonRow>
    </>
  )
}
function NativeOutput() {
  const onJack = useOnJack()
  return (
    <>
      <NativeOutputButtons />
      <HelpText>{onJack
        ? t`Orfeo plays into your JACK server, connected to its main outputs. The delay follows from JACK's own buffer size, so there's no low latency mode to choose here.`
        : t`System plays through the same output as your other apps. JACK is for music setups with a JACK server running.`}</HelpText>
    </>
  )
}

// Native's Low latency mode: Shared (default) or Exclusive on Windows, where
// Exclusive takes the sound card for itself; Off or On on macOS and Linux, where it only asks
// for the smallest buffer. A keyboard plugged in switches it on by itself unless
// that's turned off (MIDI Keyboard › Sound & Latency); a choice made here holds
// until the next keyboard change.
function LowLatencyButtons() {
  const exclusive = useMidiSettings((s) => s.nativeExclusive)
  return (
    <>
      <div style={nativeHeading}>{t`Low latency mode`}</div>
      <ButtonRow>
        <OptionBtn active={!exclusive} onClick={() => setLowLatency(false)}>{LOW_LATENCY_ON_OFF ? t`Off` : t`Shared`}</OptionBtn>
        <OptionBtn active={exclusive} onClick={() => setLowLatency(true)}>{LOW_LATENCY_ON_OFF ? t`On` : t`Exclusive`}</OptionBtn>
      </ButtonRow>
    </>
  )
}
function LowLatencyMode() {
  const exclusive = useMidiSettings((s) => s.nativeExclusive)
  const autoLow = useMidiSettings((s) => s.autoLowLatency)
  return (
    <>
      <LowLatencyButtons />
      <HelpText>{LOW_LATENCY_ON_OFF ? (exclusive
        ? t`Orfeo asks the system for the smallest sound buffer: the shortest delay from key to sound. Other apps can keep playing. Recommended when the delay between pressing a key and hearing it feels uncomfortable.`
        : t`Orfeo uses a larger sound buffer, like most apps: a little more delay between key and sound, and the least chance of crackles.`)
        : exclusive
        ? t`Orfeo talks to your sound card directly, past Windows' mixer: the shortest delay from key to sound. Recommended when the delay between pressing a key and hearing it feels uncomfortable.`
        : t`Orfeo shares the sound card with everything else, so you still hear YouTube, video calls and other apps alongside it. Windows adds its usual delay between key and sound.`}</HelpText>
      {exclusive && !LOW_LATENCY_ON_OFF && <div style={{ marginTop: 6, fontSize: 'var(--text-xs)', color: 'var(--text-amber)', lineHeight: 1.5, fontFamily: 'var(--font-ui)' }}>{t`Orfeo takes over the whole sound card: other apps stay silent while Orfeo is open.`}</div>}
      {autoLow && <HelpText>{LOW_LATENCY_ON_OFF
        ? t`Turns on by itself when you plug in a keyboard — change that under MIDI Keyboard › Sound & Latency.`
        : t`Switches to Exclusive by itself when you plug in a keyboard — change that under MIDI Keyboard › Sound & Latency.`}</HelpText>}
    </>
  )
}

// Window only: loading progress, then Native's output (Linux) and Low latency
// mode, which makes no difference under JACK: the server sets the buffer
function SoundEngineExtra() {
  const audioEngine = useStore((s) => s.audioEngine)
  const onJack = useOnJack()
  return (
    <>
      <SoundEngineLoading />
      {audioEngine === 'native' && IS_LINUX && <NativeOutput />}
      {audioEngine === 'native' && !onJack && <LowLatencyMode />}
    </>
  )
}
// Setup only: the same buttons, without the explanations
function SoundEngineQuickExtra() {
  const audioEngine = useStore((s) => s.audioEngine)
  const onJack = useOnJack()
  return (
    <>
      <SoundEngineLoading />
      {audioEngine === 'native' && IS_LINUX && <NativeOutputButtons />}
      {audioEngine === 'native' && !onJack && <LowLatencyButtons />}
    </>
  )
}
function SoundEngineLoading() {
  const samplesStatus = useSoundfontState((s) => s.samplesStatus)
  const samplesProgress = useSoundfontState((s) => s.samplesProgress)
  if (samplesStatus !== 'loading') return null
  return (
    <div style={{ marginTop: 7 }}>
      <div style={{ fontSize: 9, color: 'var(--text-dimmest)', fontFamily: 'var(--font-ui)', marginBottom: 4 }}>
        {t`Loading soundfont…`} {Math.round(samplesProgress * 100)}%
      </div>
      <div style={{ height: 3, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
        <div style={{ height: '100%', background: 'var(--accent-mark)', borderRadius: 2, width: `${Math.round(samplesProgress * 100)}%`, transition: 'width 0.1s' }} />
      </div>
    </div>
  )
}

// The sound-set library (Samples and Native) — dimmed + inert while General MIDI is active
function SoundFontsControl() {
  const audioEngine = useStore((s) => s.audioEngine)
  const selectedSoundfont = useStore((s) => s.selectedSoundfont)
  const extra = useSoundfontState((s) => s.extra)
  const downloads = useSoundfontState((s) => s.downloads)
  const error = useSoundfontState((s) => s.error)
  const all = allSoundfonts(extra)
  const surface = useSurface()
  // One list: tick a downloaded sound set to play with it (one at a time); the
  // ticked one's name gets the amber pill. Not yet downloaded = can't be ticked.
  const list = (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr) auto auto', columnGap: 'var(--space-2)', rowGap: 5, alignItems: 'center' }}>
        {all.map((sf) => {
          const isActive = selectedSoundfont === sf.id
          const pick = () => { if (sf.downloaded && !isActive) void selectSoundfont(sf.id) }
          return (
            <div key={sf.id} style={{ display: 'contents' }}>
              <button role="checkbox" aria-checked={isActive} aria-label={t`Play with ${sf.name}`} disabled={!sf.downloaded} onClick={pick}
                style={{ width: 13, height: 13, padding: 0, borderRadius: 3, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: `1px solid ${isActive ? 'var(--accent-amber-strong)' : 'var(--border2)'}`,
                  background: isActive ? 'var(--accent-amber-medium)' : 'transparent', color: 'var(--text-amber)',
                  cursor: sf.downloaded ? 'pointer' : 'default', opacity: sf.downloaded ? 1 : 0.4 }}>
                {isActive && <Check size={10} strokeWidth={2} />}
              </button>
              <span style={{ minWidth: 0, display: 'flex' }}>
                <span onClick={pick}
                  style={{
                    minWidth: 0, fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', lineHeight: 1.4,
                    padding: '1px 6px', borderRadius: 4, border: `1px solid ${isActive ? 'var(--accent-amber-strong)' : 'transparent'}`,
                    background: isActive ? 'var(--accent-amber-medium)' : 'transparent',
                    color: isActive ? 'var(--text-amber)' : 'var(--text-inactive)', fontWeight: isActive ? 600 : 400,
                    cursor: sf.downloaded && !isActive ? 'pointer' : 'default',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}
                >{sf.name}</span>
              </span>
              <span style={{ fontSize: 9, color: 'var(--text-dimmest)', fontFamily: 'var(--font-ui)', textAlign: 'right' }}>{sf.sizeMB} MB</span>
              {sf.id === 'generaluser-gs' ? (
                <span style={{ fontSize: 9, color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', textAlign: 'right' }}>{t`bundled`}</span>
              ) : sf.downloaded ? (
                <SoundfontActionLink label={t`remove`} color="var(--text-dimmest)" tooltip={sf.custom ? t`Remove imported file` : t`Delete downloaded file`} onClick={() => void deleteSoundfont(sf.id)} />
              ) : downloads[sf.id] !== undefined ? (
                <div style={{ width: 60, height: 3, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
                  <div style={{ height: '100%', background: 'var(--accent-mark)', borderRadius: 2, width: `${Math.round(downloads[sf.id] * 100)}%`, transition: 'width 0.1s' }} />
                </div>
              ) : (
                <SoundfontActionLink label={t`download`} color="var(--text-amber)" tooltip={t`Download ${sf.name} (${sf.sizeMB} MB)`} onClick={() => void downloadSoundfont(sf.id)} />
              )}
            </div>
          )
        })}
      </div>
      {error && <div style={{ fontSize: 9, color: 'var(--status-error)', fontFamily: 'var(--font-ui)', marginTop: 5 }}>{error}</div>}
    </div>
  )
  const importer = (
    <div style={surface === 'window' ? { display: 'grid', justifyItems: 'end', textAlign: 'right' } : undefined}>
      <button
          onClick={() => void importSoundfont()}
          style={{
            display: 'flex', alignItems: 'center', gap: 6, margin: surface === 'window' ? '0 0 8px' : '14px 0 8px',
            padding: surface === 'window' ? '6px 14px' : '6px 8px', width: surface === 'window' ? 'auto' : '100%', whiteSpace: 'nowrap',
            borderRadius: 4, border: '1px dashed var(--text-muted)', background: 'transparent',
            color: 'var(--text-default)', fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', cursor: 'pointer', justifyContent: 'center',
          }}
          onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-amber)'; e.currentTarget.style.borderColor = 'var(--text-amber)' }}
          onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-default)'; e.currentTarget.style.borderColor = 'var(--text-muted)' }}
        >
          <Upload size={11} strokeWidth={1.5} />
          {t`Import your own .sf2/.sf3`}
        </button>
      <HelpText>{t`Make sure you have the rights to use imported soundfonts.`}</HelpText>
    </div>
  )
  return (
    <div style={{ opacity: audioEngine !== 'gm' ? 1 : 0.4, pointerEvents: audioEngine !== 'gm' ? 'auto' : 'none', transition: 'opacity 0.15s',
      ...(surface === 'window' ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 16, alignItems: 'start' } : {}) }}>
      {list}{importer}
    </div>
  )
}

export const AUDIO_DEFS: SettingDef[] = [
  { id: 'soundEngine', icon: Volume2, kind: 'choice', layout: 'columns', Description: SoundEngineDescription,
    Control: SoundEngineControl, Glance: SoundEngineGlance, Extra: SoundEngineExtra, QuickExtra: SoundEngineQuickExtra },
  { id: 'soundFonts', icon: AudioWaveform, kind: 'choice', Control: SoundFontsControl },
  {
    id: 'autoLevel', icon: Gauge, kind: 'switch',
    Control: () => { const v = useStore(s => s.autoLevelOnLoad); return <Switch value={v} onChange={useStore.getState().setAutoLevelOnLoad} label={t`Auto-Level on Load`} /> },
  },
  {
    id: 'exportAudio', icon: FileAudio, kind: 'switch',
    Control: () => { const v = useStore(s => s.exportAudioEnabled); return <Switch value={v} onChange={useStore.getState().setExportAudioEnabled} label={t`Export to audio`} /> },
  },
]
