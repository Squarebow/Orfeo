import { useEffect, useState } from 'react'
import { openLessonArranger, useArrangerPretend, type ArrangerPretend } from '../../../practice/arrangerHands'
import { BookOpen, PanelLeftClose, Hand, Activity, Expand, StepForward, MessageSquareText, Minus, Music, Piano, HandMetal, Numbers, Tag, TabletSmartphone, QrCode, GraduationCap } from 'lucide-react'
import { openRemotePopup } from '../../../remote/RemotePopup'
import { useRemoteLink, setFakeDelay, stallFor, sentCounts } from '../../../remote/computerLink'
import { useStore } from '../../../store'
import { Switch, richText, InlineIcon, OptionBtn, FingerStepper } from '../controls'
import { useDevPractice, pluggedSim, type PianistStyle } from '../../../practice/devPlay'
import { useMidiSettings } from '../../../store/midiSettings'
import type { SettingDef } from '../types'
import { t } from '../../../utils/i18n'
import { currentSession, showCardFor, useSession } from '../../../practice/session'
import { loadHistory, forgetHistory, allTakes, type SongHistory } from '../../../practice/history'
import type { TakeRecord } from '../../../practice/take'
import { takesCsv } from '../../../practice/words'
import { openTutor } from '../../../practice/tutorSession'
import { openReview } from '../../../practice/review'
import { openProgress } from '../../Practice/PracticeProgress'
import { useSongScore } from '../../Practice/ScoreView'
import { usePractice } from '../../../practice/practiceMode'
import { keySpecOf } from '../../../notation/score'
import { madeUpFingering, FINGER_VERSION } from '../../../utils/fingering'
import { assignHands, setSecondHandReader } from '../../../utils/handAssignment'
import { setHandModelOn, handModelOn, shippedHandModel, HAND_MODEL_NAME } from '../../../utils/handModelReader'
import { readingStats } from '../../../utils/handReadCache'
import { useHandPrescan, prescanLibrary, forgetAndRescan } from '../../../practice/handPrescan'
import { arrangeBytes } from '../../../practice/arrangeSong'
import type { Arrangement, ArrangeMode } from '../../../practice/arranger'
import { handsPlayable } from '../../../practice/songCheck'
import { parseMidiBuffer } from '../../../utils/midiParser'
import { useListenThrough, songListenEnd, forgetListening } from '../../../practice/listenThrough'
import { lessonNoticeKey } from '../../Practice/FirstLessonNotice'

const PrompterIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><rect width="10" height="8" x="7" y="8" rx="1"/></svg>
)

// ── Dev Tools for practice mode (cards in defs/devtools.tsx). Dev-only words,
// not translated. Everything plays through a simulated keyboard. ──
export const devBox: React.CSSProperties = { marginTop: 12, padding: 8, border: '1px dashed var(--border2)', borderRadius: 4, fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', display: 'grid', rowGap: 6 }
export const devHead: React.CSSProperties = { fontSize: 9, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase' }
function NeedsSim() {
  useMidiSettings(s => s.devices)
  return pluggedSim() ? null : <div style={{ color: 'var(--text-amber)' }}>Plug in a simulated keyboard first (Simulated keyboards, above).</div>
}

export function PracticeKeysPanel() {
  const { keysPlay, octave } = useDevPractice()
  return (
    <div style={devBox}>
      <div style={devHead}>Play without a keyboard · practice mode · session only</div>
      <Switch value={keysPlay} onChange={v => useDevPractice.setState({ keysPlay: v })} label="Clicks and computer keys play" />
      <div>In practice mode, clicking the on-screen keys and the computer keys play the simulated keyboard, so Orfeo hears them as your playing.</div>
      <div style={{ fontFamily: 'var(--font-mono)' }}>Q 2 W 3 E R 5 T 6 Y 7 U I 9 O 0 P = C{octave} up<br />Z S X D C V G B H N J M , L . = C{octave - 1} up<br />[ and ] = an octave down / up</div>
      <NeedsSim />
    </div>
  )
}

const STYLES: { v: PianistStyle; label: string }[] = [
  { v: 'off', label: 'Off' }, { v: 'spot', label: 'Spot on' }, { v: 'early', label: 'Early' }, { v: 'late', label: 'Late' },
  { v: 'wrong', label: 'Wrong notes' }, { v: 'missed', label: 'Missed notes' }, { v: 'hesitate', label: 'Hesitating' },
  { v: 'rolled', label: 'Rolled chords' }, { v: 'oneHand', label: 'Right hand only' },
]
export function PianistPanel() {
  const style = useDevPractice(s => s.pianist)
  return (
    <div style={devBox}>
      <div style={devHead}>Virtual pianist · practice mode · session only</div>
      <div>While practice mode plays, the pianist plays your part on the simulated keyboard, the way you choose. Early and late are 80 ms; wrong and missed, about one note in seven; hesitating stops 0.6 s before every sixth step.</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {STYLES.map(x => <OptionBtn key={x.v} active={style === x.v} onClick={() => useDevPractice.setState({ pianist: x.v })}>{x.label}</OptionBtn>)}
      </div>
      <NeedsSim />
    </div>
  )
}

export function ListenTestPanel() {
  const on = useDevPractice(s => s.listenPanel)
  return (
    <div style={devBox}>
      <div style={devHead}>Orfeo listens · session only</div>
      <Switch value={on} onChange={v => useDevPractice.setState({ listenPanel: v })} label="Show the listening panel" />
      <div>In practice mode, a panel top right lists what Orfeo heard while the song plays: right, missed and extra notes, per hand, how early or late, and the last notes one by one.</div>
    </div>
  )
}

// Made-up takes, to read the words without playing
function sample(kind: string): { take: TakeRecord; opts: Parameters<typeof showCardFor>[1] } {
  const bars = (rows: number[][]) => rows.map(r => r as TakeRecord['bars'][number])
  const base: TakeRecord = {
    at: Date.now(), way: 'practise', hand: 'R', level: 1, wait: false, ramp: false, speed: 100, from: 0, to: 16, fromBar: 1, toBar: 8,
    end: 'pause', realSec: 16, overTempo: 1, counts: { hit: 32, missed: 0, extra: 0 }, L: { hit: 0, missed: 0, extra: 0 }, R: { hit: 32, missed: 0, extra: 0 },
    bars: bars([1, 2, 3, 4, 5, 6, 7, 8].map(b => [b, 4, 0, 0, 0, 0])), timing: { mean: 4, spread: 25, n: 32 }, waits: 0, waitSec: 0,
  }
  if (kind === 'rough') return { take: { ...base, counts: { hit: 22, missed: 10, extra: 4 }, R: { hit: 22, missed: 10, extra: 4 }, timing: { mean: -38, spread: 70, n: 22 },
    bars: bars([[1, 4, 0, 0, 0, 0], [2, 4, 0, 0, 0, 0], [3, 2, 2, 0, 0, 0], [4, 4, 0, 0, 0, 0], [5, 1, 3, 2, 0, 0], [6, 1, 3, 2, 0, 0], [7, 2, 2, 0, 0, 0], [8, 4, 0, 0, 0, 0]]) }, opts: {} }
  if (kind === 'hands') return { take: { ...base, hand: 'B', counts: { hit: 52, missed: 12, extra: 1 }, L: { hit: 20, missed: 12, extra: 1 }, R: { hit: 32, missed: 0, extra: 0 },
    bars: bars([1, 2, 3, 4, 5, 6, 7, 8].map(b => [b, 6, b === 6 || b === 7 ? 5 : 0, b === 7 ? 1 : 0, 0, 0])), timing: { mean: 10, spread: 95, n: 52 } }, opts: { metronome: true } }
  if (kind === 'wait') return { take: { ...base, way: 'wait', hand: 'B', wait: true, realSec: 22, overTempo: 1.38, counts: { hit: 64, missed: 0, extra: 3 },
    bars: bars([1, 2, 3, 4, 5, 6, 7, 8].map(b => [b, 8, 0, b === 5 ? 3 : 0, b === 5 ? 2 : b === 2 ? 1 : 0, b === 5 ? 4.5 : b === 2 ? 0.8 : 0])), waits: 3, waitSec: 5.3, timing: { mean: 0, spread: 0, n: 0 } },
    opts: { earlier: [{ ...base, way: 'wait', hand: 'B', wait: true, overTempo: 1.9, waits: 9, at: 0 }] } }
  const round = (clean: boolean): TakeRecord => ({ ...base, end: 'loop', ramp: true, speed: 65, from: 4, to: 12, fromBar: 3, toBar: 6, bars: bars([3, 4, 5, 6].map(b => [b, 4, clean ? 0 : 1, 0, 0, 0])) })
  return { take: round(true), opts: { session: [round(false), round(true), round(true)], rampedTo: 70 } }
}

// Three weeks of made-up practice, getting better (nothing saved): right hand
// in Practise climbing in speed and accuracy, and Wait for me flowing closer
// to the tempo, with bars 5–6 tidying up and bar 9 still tricky
export function madeUpWeeks(): TakeRecord[] {
  const DAY = 86400000, start = Date.now() - 20 * DAY
  const out: TakeRecord[] = []
  const days = [0, 1, 3, 4, 6, 8, 9, 11, 13, 15, 16, 18, 20]
  days.forEach((d, i) => {
    const p = i / (days.length - 1)
    const at = start + d * DAY + 18 * 3600000
    const right = Math.round(32 * (0.6 + 0.37 * p))
    const bars: TakeRecord['bars'] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(b => [b, 3, b === 5 || b === 6 ? Math.round(3 * (1 - p)) : b === 9 ? 1 : 0, b === 9 ? 1 : 0, 0, 0])
    out.push({ at, way: 'practise', hand: 'R', level: 1, wait: false, ramp: true, speed: Math.min(100, 60 + 5 * Math.floor(i * 0.8)), from: 0, to: 20, fromBar: 1, toBar: 10, end: 'loop',
      realSec: 30, overTempo: 1, counts: { hit: right, missed: 32 - right, extra: 1 }, L: { hit: 0, missed: 0, extra: 0 }, R: { hit: right, missed: 32 - right, extra: 1 },
      bars, timing: { mean: 5, spread: Math.round(95 - 50 * p), n: right }, waits: 0, waitSec: 0 })
    if (i % 2 === 0) out.push({ at: at + 600000, way: 'wait', hand: 'B', level: 1, wait: true, ramp: false, speed: 100, from: 0, to: 20, fromBar: 1, toBar: 10, end: 'pause',
      realSec: Math.round(20 / (0.5 + 0.42 * p)), overTempo: 1, counts: { hit: 60, missed: 0, extra: 2 }, L: { hit: 28, missed: 0, extra: 1 }, R: { hit: 32, missed: 0, extra: 1 },
      bars: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(b => [b, 6, 0, 0, b === 9 ? 2 : b === 5 ? Math.round(3 * (1 - p)) : 0, 0]), timing: { mean: 0, spread: 0, n: 0 }, waits: 4, waitSec: 6 })
  })
  return out
}

function HistoryNumbers() {
  useSession(s => s.card)
  const { song, session } = currentSession()
  const [h, setH] = useState<SongHistory | null>(null)
  useEffect(() => { let live = true; if (song) loadHistory(song).then(x => { if (live) setH(x) }); return () => { live = false } }, [song])
  if (!song) return <div>No song open in practice mode (or the song has no place in the Library): nothing is kept.</div>
  const takes = allTakes(h)
  const last = session?.takes[session.takes.length - 1]
  return (
    <>
      <div>{song.replace(/\\/g, '/').split('/').pop()}: {h?.sessions.length ?? 0} sessions, {takes.length} takes kept · this session {session?.takes.length ?? 0}</div>
      {last && <div style={{ fontFamily: 'var(--font-mono)' }}>last: bars {last.fromBar}–{last.toBar} · right {last.counts.hit} missed {last.counts.missed} extra {last.counts.extra} · {last.timing.n ? `${last.timing.mean} ms ±${last.timing.spread}` : `waited ${last.waits}× ${last.waitSec} s`} · {last.overTempo}× tempo · ended by {last.end}</div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {last && <OptionBtn active={false} onClick={() => showCardFor(last, { earlier: takes.filter(k => k !== last) })}>Show the words for the last take</OptionBtn>}
        <OptionBtn active={false} onClick={() => { void window.electronAPI?.practiceSaveCsv?.('practice.csv', takesCsv(takes)) }}>Save as CSV</OptionBtn>
        <OptionBtn active={false} onClick={() => openReview()}>Open the review (last take)</OptionBtn>
        <OptionBtn active={false} onClick={() => openProgress()}>Show progress</OptionBtn>
        <OptionBtn active={false} onClick={() => openProgress(madeUpWeeks())}>Progress: three made-up weeks</OptionBtn>
        <OptionBtn active={false} onClick={async () => { await forgetHistory(song); setH({ ...(await loadHistory(song)) }) }}>Forget this song's practice</OptionBtn>
      </div>
    </>
  )
}

export function PracticeHistoryPanel() {
  return (
    <div style={devBox}>
      <div style={devHead}>Session panel · practice history</div>
      <div>Every take's numbers are kept per song in Orfeo's data folder (practice/), never in the file. After you stop, Session › Overview says how it went. Try the words without playing (go into practice mode, then close Settings to see the card):</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {[['good', 'All right'], ['rough', 'A rough go'], ['hands', 'One hand weaker'], ['wait', 'Wait for me'], ['rounds', 'Loop rounds + speed up']].map(([k, label]) => (
          <OptionBtn key={k} active={false} onClick={() => { const s = sample(k); showCardFor(s.take, s.opts) }}>{label}</OptionBtn>
        ))}
      </div>
      <HistoryNumbers />
    </div>
  )
}

// Dev Tools: fingering on the open song's piano, to look at (only saved if
// the Note Editor saves the song)
function setFingers(on: boolean) {
  const s = useStore.getState()
  if (!s.midi) return
  for (const ts of s.tracks) {
    if (!ts.practicePart || !ts.practiceHand) continue
    const notes = (s.midi.tracks.find(t => t.index === ts.index)?.notes ?? []) as { midi: number; time: number; hand?: 'L' | 'R'; finger?: number }[]
    if (on) madeUpFingering(notes.map(n => Object.assign(n, { hand: ts.practiceHand! })))
    else for (const n of notes) delete n.finger
  }
  FINGER_VERSION.n++
  useStore.setState({ tracks: [...s.tracks] })
}

export function ScoreTestPanel() {
  const active = usePractice(s => s.active)
  const view = usePractice(s => s.view)
  const { score, tight, simple, options, written } = useSongScore()
  const bars = score?.bars ?? []
  const notes = bars.reduce((a, b) => a + b.R.filter(e => e.keys && !e.tie).length + b.L.filter(e => e.keys && !e.tie).length, 0)
  return (
    <div style={devBox}>
      <div style={devHead}>The score · practice mode</div>
      <div>Songs imported from MusicXML, Guitar Pro or Capella are written as the file has them, bar by bar, while the notes still match (Settings › Practice › Score › Imported scores). To test: open one, change a note in the Note Editor, and only that bar is written by Orfeo.</div>
      <div>The score shows in practice mode (strip: Score). Built from the two piano tracks: down to thirty-seconds and fast triplets, or eighths when the song looks played in by hand (fewer than 85 % of notes on the grid); swung songs written straight; held notes over or under moving ones as a second voice; rolled chords as one chord; quick slides as grace notes; the sustain pedal; chord names above the treble staff. Its choices live in Settings › Score.</div>
      {!active || !score ? <div style={{ color: 'var(--text-amber)' }}>Go into practice mode on a ready song first.</div> : (
        <div style={{ fontFamily: 'var(--font-mono)' }}>
          {bars.length} bars · {notes} chords and notes written · key {keySpecOf(score.keyFifths)} · on the grid {Math.round(tight * 100)} % · {written === 'all' ? 'all from the imported file' : written === 'some' ? 'partly from the imported file' : 'written by Orfeo'} · {simple ? 'simplified (eighths)' : 'as written'} · triplets {bars.reduce((a, b) => a + new Set([...b.R, ...b.L].filter(e => e.triplet !== undefined).map(e => e.triplet)).size, 0)} · second voices in {bars.filter(b => b.R2 || b.L2).length} bars · pedal marks {bars.reduce((a, b) => a + (b.pedal?.length ?? 0), 0)} · chord names {bars.reduce((a, b) => a + (b.chords?.length ?? 0), 0)} · {score.swing ? 'swung' : 'straight'} · choice: {options.writing}
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        <OptionBtn active={view === 'score'} onClick={() => usePractice.setState({ view: 'score' })}>Show the score</OptionBtn>
        <OptionBtn active={view === 'split'} onClick={() => usePractice.setState({ view: 'split' })}>Show Split</OptionBtn>
        <OptionBtn active={view === 'roll'} onClick={() => usePractice.setState({ view: 'roll' })}>Show the piano roll</OptionBtn>
        <OptionBtn active={false} onClick={() => useStore.getState().openSettingsWindow('practice', 'score')}>Score settings</OptionBtn>
        <OptionBtn active={false} onClick={() => setFingers(true)}>Made-up fingering (shown, not saved)</OptionBtn>
        <OptionBtn active={false} onClick={() => setFingers(false)}>Clear fingering (not saved)</OptionBtn>
      </div>
    </div>
  )
}

// Dev mode: which reads the hands of a one-track piano (the trained model or
// today's engine), and the two compared on the open song. Session only.
interface HandRow { name: string; notes: number; changed: number; engineSure: number; modelSure: number; ms: number }
export function HandReadingPanel() {
  const midi = useStore(s => s.midi)
  const on = handModelOn()
  const [rows, setRows] = useState<HandRow[] | null>(null)
  const scan = useHandPrescan()
  const stats = readingStats()
  const reopen = async () => {
    const path = (midi as any)?._filePath as string | undefined
    if (path) await window.electronAPI.simulateOpenWith(path)
  }
  const compare = () => {
    if (!midi) return
    const pianos = midi.tracks.filter(t => t.group === 'piano' && !t.isDrum && t.notes.length)
    const parts = pianos.map(t => ({ name: t.name || t.gmName, notes: t.notes }))
    if (pianos.length > 1) parts.push({ name: 'All piano tracks as one', notes: pianos.flatMap(t => t.notes) })
    const was = handModelOn()
    setSecondHandReader(null) // the engine alone
    const out: HandRow[] = []
    for (const p of parts) {
      const notes = p.notes.map(n => ({ midi: n.midi, time: n.time, duration: n.duration }))
      const eng = assignHands(notes).assignments
      const t0 = performance.now()
      const m = shippedHandModel().read(notes, eng.map(a => ({ hand: a.hand, confidence: a.confidence })))
      const ms = performance.now() - t0
      out.push({ name: p.name, notes: notes.length, ms,
        changed: m.filter((r, i) => r.hand !== eng[i].hand).length,
        engineSure: eng.filter(a => a.confidence >= 0.9).length, modelSure: m.filter(r => r.confidence >= 0.9).length })
    }
    setHandModelOn(was)
    setRows(out)
  }
  const pc = (a: number, b: number) => `${b ? Math.round(100 * a / b) : 0} %`
  return (
    <div style={devBox}>
      <div style={devHead}>Hand reading · test builds only</div>
      <div>The trained model ({HAND_MODEL_NAME}) reads the hands of every piano part Orfeo has to guess (one track, two pianos played as one, Prepare for practice), always, in every build: no switch. The file's own staves or hand tracks are never re-read. Compare shows what the old engine alone would have made of the open song.</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        <OptionBtn active={false} onClick={() => { void reopen() }}>Open the song again</OptionBtn>
        <OptionBtn active={false} onClick={compare}>Compare on the open song</OptionBtn>
      </div>
      <div style={{ ...devHead, marginTop: 6 }}>Background reading</div>
      <div>A few seconds after Orfeo opens, the model reads every song in the Library, one at a time on its own processor core, and pauses while a song plays. Each song is read once (again only when its file, the hand settings or the model change), so songs open on readings already made.</div>
      <div style={{ fontFamily: 'var(--font-mono)' }}>
        {scan.running ? `Reading: ${scan.done} / ${scan.total} songs looked at, ${scan.read} read now${scan.current ? ` · ${scan.current}` : ''}`
          : scan.finished ? `Done: ${scan.total} songs looked at, ${scan.read} read now, in ${scan.seconds} s` : on ? 'Not started yet' : "Off (today's engine needs no reading ahead)"}
        <br />Readings kept: {stats.kept} · this session: {stats.hits} used, {stats.misses} made on the spot
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        <OptionBtn active={false} onClick={() => { void prescanLibrary() }}>Read the Library now</OptionBtn>
        <OptionBtn active={false} onClick={() => { void forgetAndRescan() }}>Forget all readings and read again</OptionBtn>
      </div>
      {!midi && <div style={{ color: 'var(--text-amber)' }}>Open a song first.</div>}
      {rows && (rows.length ? (
        <div style={{ fontFamily: 'var(--font-mono)', display: 'grid', rowGap: 2 }}>
          {rows.map((r, i) => <div key={i}>{r.name}: {r.notes} notes · the model moves {r.changed} to the other hand · sure: engine {pc(r.engineSure, r.notes)}, model {pc(r.modelSure, r.notes)} · {Math.round(r.ms)} ms</div>)}
        </div>
      ) : <div>No piano tracks in this song.</div>)}
    </div>
  )
}

// ── Second screen: the code, and what's connected ──
function TabletScreenExtra() {
  const on = useStore(s => s.tabletScreen)
  const devices = useRemoteLink(s => s.devices)
  if (!on) return null
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 12, alignItems: 'center', marginTop: 12 }}>
      <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
        {devices.length ? devices.map(d => d.label).join(', ') : t`Nothing connected yet.`}
      </span>
      <button onClick={() => openRemotePopup()} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text-default)', fontSize: 'var(--text-xs)', cursor: 'pointer' }}>
        <QrCode size={12} />{t`Show the code`}
      </button>
    </div>
  )
}

// ── Dev Tools › Tablet screen: the tablet page here, and a pretend slow Wi-Fi (saves nothing) ──
const FAKE_DELAYS = [0, 100, 300, 1000]
export function TabletTestPanel() {
  const on = useStore(s => s.tabletScreen)
  const devices = useRemoteLink(s => s.devices)
  const [delay, setDelay] = useState(0)
  const [rates, setRates] = useState('')
  useEffect(() => () => setFakeDelay(0), [])   // leaving the card: back to a normal Wi-Fi
  useEffect(() => {
    let last = { ...sentCounts }
    const id = setInterval(() => {
      const now = { ...sentCounts }
      setRates(`state ${now.state - last.state}/s · clock ${now.clock - last.clock}/s · played notes ${now.hit - last.hit}/s · songs sent ${now.song}`)
      last = now
    }, 1000)
    return () => clearInterval(id)
  }, [])
  if (!on) return <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>Turn on Settings › Practice › Second screen first.</div>
  const open = (look: 'tablet' | 'phone') => { void window.electronAPI?.remoteTestWindow?.(look) }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
      <div style={{ display: 'flex', gap: 'var(--space-1)' }}>
        <OptionBtn active={false} onClick={() => open('tablet')}>Open as tablet</OptionBtn>
        <OptionBtn active={false} onClick={() => open('phone')}>Open as phone</OptionBtn>
      </div>
      <div style={{ display: 'flex', gap: 'var(--space-1)', alignItems: 'center' }}>
        <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>Wi-Fi delay</span>
        {FAKE_DELAYS.map(ms => <OptionBtn key={ms} active={delay === ms} onClick={() => { setDelay(ms); setFakeDelay(ms) }}>{ms ? `${ms} ms` : 'None'}</OptionBtn>)}
        <OptionBtn active={false} onClick={() => stallFor(1000)}>Drop out 1 s</OptionBtn>
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{`${devices.length} connected${devices.length ? ': ' + devices.map(d => d.label).join(', ') : ''}`}</div>
      <div style={{ fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>{rates || 'Counting…'}</div>
    </div>
  )
}

// The Practice button beside the play controls, at the bottom of the Practice mode
// card. With practice mode off there's no button, so the switch is greyed out and
// off; the choice is kept for when practice mode comes back on.
function PracticeButtonOption() {
  const mode = useStore(s => s.practiceModeEnabled), button = useStore(s => s.practiceButtonEnabled)
  return (
    <div style={{ marginTop: 'auto' }}>
      <div aria-disabled={!mode} style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)', opacity: mode ? 1 : 0.4,
        display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', columnGap: 10, rowGap: 4, alignItems: 'center', fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)' }}>
        <span style={{ color: 'var(--text-default)' }}>{t`Practice button`}</span>
        <Switch value={mode && button} disabled={!mode} onChange={useStore.getState().setPracticeButtonEnabled} label={t`Practice button`} />
        <div style={{ color: 'var(--text-faint)', fontStyle: 'italic', lineHeight: 1.5, whiteSpace: 'pre-line' }}>
          {richText(t`Turn on to see a **Practice** button beside the play controls. It blinks gently when there's something to practise, and so does the piano icon beside the Tracks panel.\nTurn it off once you know your way around: the piano icon stays, without blinking.`)}
        </div>
      </div>
    </div>
  )
}

export function TutorTestPanel() {
  return (
    <div style={devBox}>
      <div style={devHead}>Tutor · test answers · nothing saved</div>
      <div><OptionBtn active={false} onClick={() => { useStore.getState().closeSettingsWindow(); openTutor(true) }}>Open the Tutor with test buttons</OptionBtn></div>
      <NeedsSim />
    </div>
  )
}

export const PRACTICE_DEFS: SettingDef[] = [
  {
    id: 'tutor', icon: GraduationCap, kind: 'switch',
    Control: () => { const v = useStore(s => s.practiceTutor); return <Switch value={v} onChange={useStore.getState().setPracticeTutor} label={t`Tutor`} /> },
  },
  {
    // dev mode and test builds only until 2.0
    id: 'practiceMode', icon: Piano, kind: 'switch', Extra: PracticeButtonOption,
    Control: () => { const v = useStore(s => s.practiceModeEnabled); return <Switch value={v} onChange={on => {
      const st = useStore.getState()
      st.setPracticeModeEnabled(on)
      // practice mode plays songs from the practice queue: turning it on turns the queue on too
      if (on && !st.queueEnabled) st.setQueueEnabled(true)
    }} label={t`Practice mode`} /> },
  },
  {
    id: 'toPlayShows', icon: Music, kind: 'choice',
    Control: () => {
      const v = useStore(s => s.toPlayShows)
      return (
        <div style={{ display: 'flex', gap: 'var(--space-1)' }}>
          {([['chords', t`Chords`], ['notes', t`Every note`]] as const).map(([k, label]) => (
            <OptionBtn key={k} active={v === k} onClick={() => useStore.getState().setToPlayShows(k)}>{label}</OptionBtn>
          ))}
        </div>
      )
    },
  },
  {
    id: 'practicePlaybar', icon: Minus, kind: 'switch',
    Control: () => { const v = useStore(s => s.practicePlaybar); return <Switch value={v} onChange={useStore.getState().setPracticePlaybar} label={t`Playbar in practice mode`} /> },
  },
  {
    // the same switch as practice mode › Hands (practice/handsApart.ts)
    id: 'handsApart', icon: HandMetal, kind: 'switch',
    Control: () => { const v = useStore(s => s.handsApart); return <Switch value={v} onChange={useStore.getState().setHandsApart} label={t`Hands apart`} /> },
  },
  {
    // the same switch as practice mode › Hands (practice/listen.ts)
    id: 'octaveIn', icon: HandMetal, kind: 'switch',
    Control: () => { const v = useStore(s => s.octaveIn); return <Switch value={v} onChange={useStore.getState().setOctaveIn} label={t`Notes beyond your keyboard`} /> },
  },
  {
    id: 'fingerHints', icon: HandMetal, kind: 'switch',
    Control: () => { const v = useStore(s => s.fingerHints); return <Switch value={v} onChange={useStore.getState().setFingerHints} label={t`Suggested fingering`} /> },
  },
  {
    id: 'handSize', icon: Hand, kind: 'choice',
    Control: () => {
      const v = useStore(s => s.handSize)
      return (
        <div style={{ display: 'flex', gap: 'var(--space-1)' }}>
          {([['small', t`Small`], ['medium', t`Medium`], ['large', t`Large`]] as const).map(([k, label]) => (
            <OptionBtn key={k} active={v === k} onClick={() => useStore.getState().setHandSize(k)}>{label}</OptionBtn>
          ))}
        </div>
      )
    },
  },
  {
    id: 'practiceFingering', icon: Numbers, kind: 'switch',
    Control: () => { const v = useStore(s => s.practiceFingering); return <Switch value={v} onChange={useStore.getState().setPracticeFingering} label={t`Finger numbers on the keyboard`} /> },
  },

  {
    id: 'practiceSummary', icon: MessageSquareText, kind: 'switch',
    Control: () => { const v = useStore(s => s.practiceSummaryEnabled); return <Switch value={v} onChange={useStore.getState().setPracticeSummaryEnabled} label={t`Session overview`} /> },
  },
  {
    // Second screen (remote/): the home-network link, the code in the footer
    id: 'tabletScreen', icon: TabletSmartphone, kind: 'switch',
    Control: () => { const v = useStore(s => s.tabletScreen); return <Switch value={v} onChange={useStore.getState().setTabletScreen} label={t`Second screen`} /> },
    Extra: TabletScreenExtra,
  },
  {
    id: 'stepThrough', icon: StepForward, kind: 'switch',
    Control: () => { const v = useStore(s => s.stepThroughEnabled); return <Switch value={v} onChange={useStore.getState().setStepThroughEnabled} label={t`Step Through`} /> },
    Description: () => {
      const arrow = (a: string) => <span style={{ color: 'var(--text-amber)', fontStyle: 'normal' }}>{a}</span>
      return <>{t`Each press of`} {arrow('←')} {t`or`} {arrow('→')} {t`(or the arrows in the keyboard bar) steps back or forward to the next note or chord, plays it, lights it and moves the playhead there. Shift jumps a whole bar.`}</>
    },
  },
  {
    id: 'chordPrompter', icon: BookOpen, kind: 'switch',
    Control: () => { const v = useStore(s => s.chordPrompterEnabled); return <Switch value={v} onChange={useStore.getState().setChordPrompterEnabled} label={t`Chord Prompter`} /> },
    Description: () => <>{t`Shows past, current and upcoming chords during playback. Click`} <InlineIcon><PrompterIcon /></InlineIcon> {t`icon above keyboard to enable it.`}</>,
  },
  {
    id: 'closePanels', icon: PanelLeftClose, kind: 'switch',
    Control: () => { const v = useStore(s => s.autoCollapseDrawers); return <Switch value={v} onChange={useStore.getState().setAutoCollapseDrawers} label={t`Close panels on playback`} /> },
    Description: () => <>{t`Automatically hide side panels during playback to maximize the piano roll view. For full-screen view click`} <InlineIcon><Expand size={10} /></InlineIcon> {t`to enter presentation mode.`}</>,
  },
  {
    id: 'handTags', icon: Tag, kind: 'switch',
    Control: () => { const v = useStore(s => s.showHandLetters); return <Switch value={v} onChange={useStore.getState().setShowHandLetters} label={t`Hand tags`} /> },
  },
  {
    // how many notes of a wide chord each hand takes (handAssignment.ts); was
    // under the Hand Assignment switch, which went on 25. 11.: the piano you'd
    // play shows its hands by itself (utils/handColouredTracks.ts)
    id: 'maxFingers', icon: Hand, kind: 'choice',
    Control: () => {
      const lh = useStore(s => s.lhMaxFingers)
      const rh = useStore(s => s.rhMaxFingers)
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 10, color: 'var(--text-default)', fontFamily: 'var(--font-ui)', whiteSpace: 'nowrap' }}>{t`Left hand`}</span>
            <FingerStepper value={lh} onChange={useStore.getState().setLhMaxFingers} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 10, color: 'var(--text-default)', fontFamily: 'var(--font-ui)', whiteSpace: 'nowrap' }}>{t`Right hand`}</span>
            <FingerStepper value={rh} onChange={useStore.getState().setRhMaxFingers} />
          </div>
        </div>
      )
    },
  },
  {
    id: 'trackVu', icon: Activity, kind: 'switch',
    Control: () => { const v = useStore(s => s.trackVuColorEnabled); return <Switch value={v} onChange={useStore.getState().setTrackVuColorEnabled} label={t`Track color VU meters`} /> },
  },
]

// Dev mode: the arranger (build plan, update 5. 12.) on the open song. Reads
// what each part does, makes the two-hand version and opens it in place of the
// song, not saved anywhere (marked "not checked yet"); Back reopens the file.
let arrangedFrom: { path: string; name: string } | null = null
const AS: Record<string, string> = { piano: 'the piano part, thinned', 'tune-in-piano': 'already in the piano part, nothing added', tune: 'the tune (right hand, on top)', 'tune-in-rests': 'the tune where the melody rests', bass: 'the bass (left hand)', chords: 'chords under the tune', 'chord-changes': 'only its chord changes', 'left-out': 'left out' }
export function ArrangerPanel() {
  const midi = useStore(s => s.midi)
  const [result, setResult] = useState<{ a: Arrangement; mode: ArrangeMode; names: Record<number, string>; notesL: number; notesR: number; awkward: number; busiest: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = (mode: ArrangeMode) => {
    setError(null)
    const raw = ((midi as any)?._unmovedRaw ?? (midi as any)?._raw) as ArrayBuffer | undefined
    if (!midi || !raw) { setError('Open a song first.'); return }
    if (/arranged, not saved\)/.test(midi.fileName)) { setError('This is already a rebuild: Back to the original first.'); return }
    try {
      const s = useStore.getState()
      const { bytes, arrangement: a, names } = arrangeBytes(raw, { mode, options: { rhMaxFingers: s.rhMaxFingers, lhMaxFingers: s.lhMaxFingers } })
      const L = a.notes.filter(n => n.hand === 'L'), R = a.notes.filter(n => n.hand === 'R')
      const p = handsPlayable(a.notes)
      const perSec = new Map<number, number>(); for (const n of R) perSec.set(Math.floor(n.time), (perSec.get(Math.floor(n.time)) ?? 0) + 1)
      const busy = [...perSec.values()].sort((x, y) => x - y)
      arrangedFrom = { path: (midi as any)._filePath ?? '', name: midi.fileName }
      const name = midi.fileName.replace(/\.(midi?|kar)$/i, '') + (mode === 'easier' ? ' (easier' : ' (with the tune') + ', arranged, not saved).mid'
      const parsed = parseMidiBuffer(bytes.slice().buffer as ArrayBuffer, name, '')
      useStore.getState().setMidi(parsed)
      setResult({ a, mode, names, notesL: L.length, notesR: R.length, awkward: p.moments ? p.bad / p.moments : 0, busiest: busy[Math.floor(0.95 * (busy.length - 1))] ?? 0 })
    } catch (e) { setError(String(e)) }
  }
  const back = async () => { if (arrangedFrom?.path) await window.electronAPI.simulateOpenWith(arrangedFrom.path) }
  return (
    <div style={devBox}>
      <div style={devHead}>The arranger · rebuild · nothing saved</div>
      <div>Rebuilds the open song's piano part (the tracks the Lesson check keeps, with their hands) to be easy to play: no doubled notes, no stretch past an octave, at most three keys at once per hand. With the tune: the song's tune (a voice, a lead instrument) goes on top of the right hand, the right hand's notes that collide with it give way. A song with no piano is built from the band. Opens the result in place of the song, not saved, marked to be checked. Back reopens the file.</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        <OptionBtn active={false} onClick={() => run('easier')}>Rebuild: easier to play</OptionBtn>
        <OptionBtn active={false} onClick={() => run('tune')}>Rebuild: with the tune on top</OptionBtn>
        <OptionBtn active={false} onClick={() => void back()}>Back to {arrangedFrom?.name ?? 'the original'}</OptionBtn>
      </div>
      {error && <div style={{ color: 'var(--text-amber)' }}>{error}</div>}
      {result && (
        <div style={{ fontFamily: 'var(--font-mono)', display: 'grid', rowGap: 2 }}>
          <div>{result.a.base === 'piano' ? 'from the piano part' : 'no piano part: from the band'} · {result.mode === 'easier' ? 'easier to play' : 'with the tune on top'}</div>
          <div>right hand {result.notesR} notes · left hand {result.notesL} · right hand's busiest seconds {result.busiest} notes · awkward moments {(result.awkward * 100).toFixed(1)} %</div>
          {result.a.used.map(u => {
            const r = result.a.parts.find(p => p.track === u.track)
            return <div key={u.track}>track {u.track + 1} {result.names[u.track] ? `"${result.names[u.track]}"` : ''}: {r?.role} ({r?.why}) → {AS[u.as]}{u.kept !== undefined ? ` (${u.kept} of ${u.notes} notes kept)` : ''}{u.shift ? `, moved ${u.shift > 0 ? 'up' : 'down'} ${Math.abs(u.shift / 12)} octave` : ''}</div>
          })}
        </div>
      )}
    </div>
  )
}

/** Dev Tools › Lesson arranger cases: open the arranger on the open song, with a
 *  pretend fault if wanted (session only, nothing saved) */
export function LessonArrangerPanel() {
  const midi = useStore(s => s.midi)
  const pretend = useArrangerPretend(s => s.pretend)
  const cases: [ArrangerPretend, string][] = [[null, 'As it is'], ['messy', 'Doubled notes'], ['unplayable', 'Hands no one can play'], ['guitar-pro', 'From Guitar Pro'], ['chopped', 'Chopped notes']]
  return (
    <div style={devBox}>
      <div style={devHead}>Lesson arranger cases · nothing saved</div>
      <div>Opens the Lesson arranger on the open song. A pretend fault shows what the arranger says and offers for it; the song itself is unchanged. Session only.</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {cases.map(([c, name]) => <OptionBtn key={name} active={pretend === c} onClick={() => useArrangerPretend.setState({ pretend: c })}>{name}</OptionBtn>)}
      </div>
      <div><OptionBtn active={false} onClick={() => openLessonArranger('editor')}>{midi ? 'Open the Lesson arranger' : 'Open a song first'}</OptionBtn></div>
      <div>Step 3 · Listen, and the notice the first time you practise a lesson Orfeo arranged:</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        <OptionBtn active={false} onClick={() => { const k = useStore.getState().songKey; if (k) useListenThrough.setState(s => ({ reached: { ...s.reached, [k]: songListenEnd() } })) }}>Pretend it was heard to the end</OptionBtn>
        <OptionBtn active={false} onClick={() => forgetListening()}>Start the listening over</OptionBtn>
        <OptionBtn active={false} onClick={() => { const s = useStore.getState(); const k = lessonNoticeKey(s.midi); s.setLessonNoticeSeen(s.lessonNoticeSeen.filter(x => x !== k)) }}>Show the first-lesson notice again</OptionBtn>
      </div>
    </div>
  )
}
