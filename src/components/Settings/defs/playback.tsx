import { useEffect, useState } from 'react'
import { AudioLines, Timer, TriangleAlert, Save, Hand, Repeat, Focus, Pause, SkipForward, Gauge, ArrowUpRight, Eye, SquareDashed } from 'lucide-react'
import { Numbers } from '../../../utils/extraIcons'
import { useStore } from '../../../store'
import { t } from '../../../utils/i18n'
import { Switch, OptionBtn, FingerStepper, InlineIcon, SubLabel, HelpText, ButtonRow } from '../controls'
import type { SettingDef } from '../types'
import { applySkipEmptyBarsChange } from '../../../utils/reloadOpenSong'
import { confirmDialog } from '../../../utils/confirmController'
import { simAvailable } from '../../../utils/midiSimulator'
import { holdNotesForTest } from '../../../hooks/useMidiInput'
import { unsavedDetail } from '../../../utils/unsavedChanges'
import { EditMarksControl } from './editMarks'
import { forgetFound, lastFound, prepareBars } from '../../../utils/fixTiming/finderClient'
import { bpmOf } from '../../../utils/fixTiming/bars'
import { spoiltGrid } from '../../../utils/fixTiming/spoil'

// Test builds: see the closing warning without changing a song and closing Orfeo
export function UnsavedWarningPreview() {
  if (!simAvailable) return null
  const show = () => void confirmDialog({
    title: t`Unsaved changes`,
    message: t`These changes to the song will be lost when Orfeo closes:`,
    detail: unsavedDetail({ shown: 2, lights: 1, muted: 1, mixer: 3, playbackEditor: true }),
    buttons: [t`Close Without Saving`, t`Cancel`],
    destructiveIndex: 0,
    startOnSafe: true,
  })
  return (
    <div style={{ marginTop: 12, padding: 8, border: '1px dashed var(--border2)', borderRadius: 4 }}>
      <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>{t`Closing warning · test builds only`}</div>
      <button onClick={show}
        style={{ padding: '3px 6px', borderRadius: 4, border: '1px dashed var(--border2)', background: 'transparent', color: 'var(--text-default)',
          fontSize: 10, fontFamily: 'var(--font-ui)', cursor: 'pointer' }}>{t`Show warning`}</button>
    </div>
  )
}

function TapTempoExtra() {
  const on = useStore(s => s.tapTempoPadEnabled)
  const mode = useStore(s => s.tapTempoMode)
  const setMode = useStore(s => s.setTapTempoMode)
  if (!on) return null
  return (
    <>
      <SubLabel>{t`When you tap`}</SubLabel>
      <ButtonRow>
        <OptionBtn active={mode === 'beat'} onClick={() => setMode('beat')}>{t`Every beat`}</OptionBtn>
        <OptionBtn active={mode === 'bar'} onClick={() => setMode('bar')}>{t`Only the 1`}</OptionBtn>
      </ButtonRow>
      <HelpText>
        {mode === 'beat'
          ? t`Tap 1, 2, 3, 4 — like tapping your foot. Your first tap is the 1.`
          : t`Tap only the first beat of each bar. Every tap is a 1.`}
      </HelpText>
    </>
  )
}

function TempoWarningsExtra() {
  const on = useStore(s => s.tempoWarningsEnabled)
  const dismissedCount = useStore(s => Object.keys(s.tempoWarningDismissed).length)
  if (!on || dismissedCount === 0) return null
  return (
    <>
      <SubLabel>{t`Dismissed tempo warnings`}</SubLabel>
      <ButtonRow>
        <OptionBtn active={false} onClick={useStore.getState().clearTempoWarningDismissals}>
          {dismissedCount === 1 ? t`Show the warning for 1 dismissed song again` : t`Show dismissed warnings again (${dismissedCount})`}
        </OptionBtn>
      </ButtonRow>
    </>
  )
}

function CountInExtra() {
  const on = useStore(s => s.countInEnabled)
  const bars = useStore(s => s.countInBars)
  const setBars = useStore(s => s.setCountInBars)
  if (!on) return null
  return (
    <>
      <SubLabel>{t`Count-in bars`}</SubLabel>
      <ButtonRow>
        {[1, 2, 3, 4].map(n => <OptionBtn key={n} active={bars === n} onClick={() => setBars(n)}>{String(n)}</OptionBtn>)}
      </ButtonRow>
    </>
  )
}

// Keep drum count-ins — under the main switch, only while it's on
function SkipEmptyBarsExtra() {
  const on = useStore(s => s.skipEmptyBars)
  const keep = useStore(s => s.keepDrumCountIn)
  if (!on) return null
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', columnGap: 8, minHeight: 22,
      fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', color: 'var(--text-default)' }}>
      <span>{t`Keep drum count-ins`}</span>
      <Switch value={keep} onChange={v => { useStore.getState().setKeepDrumCountIn(v); void applySkipEmptyBarsChange() }} label={t`Keep drum count-ins`} />
      <div style={{ gridColumn: '1' }}><HelpText>{t`Keeps one or two bars of plain drum clicks before the music.`}</HelpText></div>
    </div>
  )
}

// ── Test builds: the Explorers listening to a keyboard, without one. Closes
// Settings, opens the Explorer and holds five chords one after another, as if
// played on a keyboard. Saves nothing. ───────────────────
// C, C/E (1st inversion), Dm7, G7♭9 (only in Extended), C–D♭–D (no chord)
const HELD_CHORDS = [[48, 60, 64, 67], [52, 55, 60], [50, 62, 65, 69, 72], [43, 59, 62, 65, 68], [60, 61, 62]]
function tryExplorerListening(which: 'chords' | 'scales') {
  const s = useStore.getState()
  s.closeSettingsWindow()
  if (which === 'chords') s.setChordExplorerOpen(true); else s.setScaleExplorerOpen(true)
  HELD_CHORDS.forEach((notes, i) => setTimeout(() => holdNotesForTest(notes, 1600), 700 + i * 2200))
}
// ── Test builds: any song made to look wrong, for trying FIX ─────────────────
export function FixTimingTestPanel() {
  const midi = useStore(s => s.midi)
  const key = useStore(s => s.songKey)
  const [, tick] = useState(0)
  useEffect(() => { const id = setInterval(() => tick(n => n + 1), 500); return () => clearInterval(id) }, [])
  if (!simAvailable) return null
  const f = midi && key ? lastFound(midi, key) : null
  const spoil = () => {
    const s = useStore.getState()
    if (!s.midi || !s.songKey || s.tapSession) return
    s.setBeatGrid(spoiltGrid(s.midi))
    // the song's own reading comes back when another one (or none) is opened
    const key = s.songKey, own = s.tempoTrustCache[key]
    const stop = useStore.subscribe(n => {
      if (n.songKey === key) return
      stop()
      const next = { ...n.tempoTrustCache }
      if (own) next[key] = own; else delete next[key]
      useStore.setState({ tempoTrustCache: next })
    })
    const wrong = { flagged: true, from: 0, throughout: true, hintBpm: null, shifted: false, fileBpm: 0, okWindows: 0, offWindows: 1, unclearWindows: 0 }
    // the dot reads the song's kept reading; the next real reading replaces it
    setTimeout(() => { const n = useStore.getState(); n.setCurrentTrust(wrong); n.setTrustEntry(null, null, s.songKey!, wrong); prepareBars(n.midi!, s.songKey!) }, 500)
  }
  const btn = (label: string, onClick: () => void) => (
    <button onClick={onClick} disabled={!midi}
      style={{ padding: '3px 6px', borderRadius: 4, border: '1px dashed var(--border2)', background: 'transparent', color: 'var(--text-default)',
        fontSize: 10, fontFamily: 'var(--font-ui)', cursor: midi ? 'pointer' : 'default', opacity: midi ? 1 : 0.4 }}>{label}</button>
  )
  return (
    <div style={{ marginTop: 12, padding: 8, border: '1px dashed var(--border2)', borderRadius: 4 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {btn('Make this song look wrong', spoil)}
        {btn('Forget what was found', forgetFound)}
      </div>
      <div style={{ marginTop: 6, fontSize: 10, color: 'var(--text-muted)' }}>
        {!midi ? 'Open a song first.' : !f ? 'Nothing found yet for this song.' : f.choices.length === 0 ? (f.stage === 'all' ? 'No beat found.' : 'Listening…')
          : `${f.choices.map(c => `${Math.round(bpmOf(c))} bpm in ${c.perBar}`).join(', ')} · places to check: ${f.choices[0].places.length} · ${(f.ms / 1000).toFixed(1)} s${f.stage === 'all' ? '' : ', still listening'}`}
      </div>
    </div>
  )
}

export function ExplorersHearPreview() {
  if (!simAvailable) return null
  const btn = (label: string, which: 'chords' | 'scales') => (
    <button onClick={() => tryExplorerListening(which)}
      style={{ padding: '3px 6px', borderRadius: 4, border: '1px dashed var(--border2)', background: 'transparent', color: 'var(--text-inactive)',
        fontSize: 10, fontFamily: 'var(--font-ui)', cursor: 'pointer' }}>{label}</button>
  )
  return (
    <div style={{ marginTop: 12, padding: 8, border: '1px dashed var(--border2)', borderRadius: 4 }}>
      <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>{t`Explorers hear your keyboard · test builds only`}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {btn(t`Try in Chords Explorer`, 'chords')}
        {btn(t`Try in Scales Explorer`, 'scales')}
      </div>
    </div>
  )
}

export const PLAYBACK_DEFS: SettingDef[] = [
  {
    id: 'unsavedWarning', icon: TriangleAlert, kind: 'switch',
    Control: () => { const v = useStore(s => s.unsavedWarningEnabled); return <Switch value={v} onChange={useStore.getState().setUnsavedWarningEnabled} label={t`Warn about unsaved changes`} /> },
  },
  {
    id: 'saveTrackChanges', icon: Save, kind: 'switch',
    Control: () => { const v = useStore(s => s.saveTrackChangesEnabled); return <Switch value={v} onChange={useStore.getState().setSaveTrackChangesEnabled} label={t`Save track changes`} /> },
  },
  {
    id: 'noteEditor', icon: AudioLines, kind: 'switch',
    Control: () => { const v = useStore(s => s.noteEditorEnabled); return <Switch value={v} onChange={useStore.getState().setNoteEditorEnabled} label={t`MIDI Note Editor`} /> },
    Description: () => <>{t`Shows`} <InlineIcon><AudioLines size={11} /></InlineIcon> {t`icon in the Tracks panel. Enables MIDI note-editing mode directly on the piano roll.`}</>,
  },
  { id: 'editMarks', icon: SquareDashed, kind: 'choice', Control: EditMarksControl },
  {
    id: 'tapTempo', icon: Timer, kind: 'switch', Extra: TapTempoExtra,
    Control: () => { const v = useStore(s => s.tapTempoPadEnabled); return <Switch value={v} onChange={useStore.getState().setTapTempoPadEnabled} label={t`Fix timing`} /> },
  },
  {
    id: 'tempoWarnings', icon: TriangleAlert, kind: 'switch', Extra: TempoWarningsExtra,
    Description: () => <>
      {t`Marks songs whose bar lines and metronome don't match the music's steady beat — the ones Fix timing is for.`}
      <br /><br />
      {t`Shown`} <span aria-hidden style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: 'var(--accent-mark)', verticalAlign: '1px', margin: '0 2px' }} /> {t`next to Key in the top bar and in the Library.`}
    </>,
    Control: () => { const v = useStore(s => s.tempoWarningsEnabled); return <Switch value={v} onChange={useStore.getState().setTempoWarningsEnabled} label={t`Tempo warnings`} /> },
  },
  {
    id: 'countIn', icon: Numbers, kind: 'switch', Extra: CountInExtra,
    Control: () => { const v = useStore(s => s.countInEnabled); return <Switch value={v} onChange={useStore.getState().setCountInEnabled} label={t`Count-in`} /> },
  },
  {
    id: 'skipEmptyBars', icon: SkipForward, kind: 'switch', Extra: SkipEmptyBarsExtra,
    Description: () => <>
      {t`Songs that begin with silent bars open with the music on bar 1: the piano roll, bar numbers, playback, loops and step-through all start there. Your files are never changed — switch it off to see a song exactly as written. Switching this on switches off Chord Transcription, whose charts number the bars as the file has them.`}
    </>,
    Control: () => { const v = useStore(s => s.skipEmptyBars); return <Switch value={v} onChange={x => { useStore.getState().setSkipEmptyBars(x); void applySkipEmptyBarsChange() }} label={t`Skip empty bars at the start`} /> },
  },
  {
    id: 'loopRegion', icon: Repeat, kind: 'switch',
    Control: () => { const v = useStore(s => s.loopRegionEnabled); return <Switch value={v} onChange={useStore.getState().setLoopRegionEnabled} label={t`Loop region`} /> },
    Description: () => <>{t`Shows a strip to select and loop-play a section. Alt+Click & drag to select. Click`} <InlineIcon><Repeat size={11} /></InlineIcon> {t`icon to loop.`}</>,
  },
  {
    id: 'tempoDisplay', icon: Gauge, kind: 'choice',
    Control: () => {
      const v = useStore(s => s.tempoDisplay)
      const set = useStore.getState().setTempoDisplay
      return (
        <ButtonRow>
          <OptionBtn active={v === 'bpm'} onClick={() => set('bpm')}>{t`BPM`}</OptionBtn>
          <OptionBtn active={v === 'percent'} onClick={() => set('percent')}>{t`Speed %`}</OptionBtn>
        </ButtonRow>
      )
    },
  },
  {
    id: 'explorerPause', icon: Pause, kind: 'switch',
    Control: () => { const v = useStore(s => s.explorerPausesPlayback); return <Switch value={v} onChange={useStore.getState().setExplorerPausesPlayback} label={t`Explorers pause playback`} /> },
  },
  {
    id: 'mutedOnRoll', icon: Eye, kind: 'switch',
    Control: () => { const v = useStore(s => s.mutedOnRoll); return <Switch value={v} onChange={useStore.getState().setMutedOnRoll} label={t`Muted tracks stay on the roll`} /> },
  },
  {
    id: 'focusMode', icon: Focus, kind: 'switch',
    Control: () => { const v = useStore(s => s.autoMuteNonKeyboard); return <Switch value={v} onChange={useStore.getState().setAutoMuteNonKeyboard} label={t`Focus mode`} /> },
  },
]
