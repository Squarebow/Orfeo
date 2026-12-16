// ── The Lesson arranger — one tool that makes any song a lesson (2.0) ───────
// The Playback Editor's other body (its header switch: Tracks | Lesson
// arranger), same window, same size. It reads the song, opens on the step this
// song needs and shows only that step:
//   1 · The piano part  which tracks are the piano; sounds that are wrong;
//                       Arrange for piano when the song has none
//   2 · The hands       split, listen to the places Orfeo isn't sure of
//   3 · Listen          the whole song once, in a strip over the roll; Approve
//   4 · Ready           start practising, other versions, Edit the lesson
// (16. 12., the user's test: Listen became its own step, the window never
// closes on you, and Ready keeps what the old "A lesson now" card said)
// Opening it saves nothing. Plan: Obsidian "Practice mode/Lesson arranger - plan.md".
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import Tooltip from '../Tooltip'
import { currentSongCheck, currentSongPractice } from '../../practice/practiceMode'
import { arrangerStep, wrongSounds, channelSound, type Role, type Staged } from '../../practice/lessonArranger'
import type { SongCheck, Problem } from '../../practice/songCheck'
import type { TimingCheck } from '../../practice/timingCheck'
import type { ArrangeMode } from '../../practice/arranger'
import { madeFrom } from '../../practice/arranger'
import { arrangeBytes } from '../../practice/arrangeSong'
import type { PartRole } from '../../practice/partRoles'
import { rebuildAndSave } from '../../practice/rebuildSave'
import { splitPianoNow } from '../../practice/handsSave'
import { startHandsCheck, showPlace, confirmPlace, approveArrangerHands, useArrangerPretend } from '../../practice/arrangerHands'
import { passagesOf, togglePassagePlay } from '../../utils/handCheck'
import { suggestionText, problemText } from '../MidiEditor/LessonCheck'
import { warningText } from '../Transport/TempoWarning'
import { getGMName } from '../../utils/gmInstruments'
import { handHex } from '../../utils/handPalette'
import { trackLabel, trackHandWords } from '../../utils/trackLabel'
import { Wand2 } from 'lucide-react'
import { openLessonArranger } from '../../practice/arrangerHands'
import { readVersions, type VersionKind, type VersionPick } from '../../practice/songVersions'
import { openSongByPath } from '../../utils/queueControl'
import { reachedNow, songListenEnd, heardThrough, heardShare, useListenThrough } from '../../practice/listenThrough'

export interface ArrangerProps {
  /** what Orfeo found in the song as saved (practice/songCheck.ts) */
  check: SongCheck | null
  timing: TimingCheck | null
  /** a track's name as the song gives it */
  name: (index: number) => string
  /** step 1's save: the sounds and the tracks left out, in one new version */
  savePart: (staged: Staged) => Promise<boolean>
  onTapAlong: () => void
  onSkipSilence: () => void
  onFixMeter: (p: Extract<Problem, { kind: 'meter' }>) => void
  /** Fix: the Note Editor on the place looped now */
  onFix: (track: number) => void
  onStart: () => void
  onEditLesson?: () => void
}

// ── Shared look ──
const amberBtn: CSSProperties = {
  fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, padding: '7px 16px', borderRadius: 4,
  border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-active-bg)', color: 'var(--text-amber)', cursor: 'pointer',
}
const quietBtn: CSSProperties = {
  fontFamily: 'var(--font-ui)', fontSize: 12, padding: '4px 10px', borderRadius: 4,
  border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: 'var(--text-amber)', cursor: 'pointer',
}
const plainBtn: CSSProperties = { ...quietBtn, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)' }
const text: CSSProperties = { fontSize: 13, lineHeight: 1.45, color: 'var(--text-default)' }
const dim: CSSProperties = { fontSize: 12, lineHeight: 1.45, color: 'var(--text-dim)' }
const title: CSSProperties = { fontSize: 17, fontWeight: 700, color: 'var(--text-bright)' }
const tile: CSSProperties = { background: 'var(--bg-tile)', borderRadius: 4, padding: '7px 10px' }
const label: CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)' }
const disabled = (b: CSSProperties, off: boolean): CSSProperties => (off ? { ...b, opacity: 0.45, cursor: 'default' } : b)

const soundName = (program: number) => getGMName(program).toLowerCase()

export default function LessonArranger(props: ArrangerProps) {
  const midi = useStore(s => s.midi)
  // Dev Tools › Lesson arranger cases: a pretend fault on the open song
  const pretend = useArrangerPretend(s => s.pretend)
  // a track by the name the song gives it (the Tracks view's longer label is for its rows)
  const plainName = useMemo(() => (i: number) => {
    const s = useStore.getState()
    const ts = s.tracks.find(x => x.index === i)
    const own = (s.midi?.tracks.find(x => x.index === i)?.name ?? '').trim()
    const n = (ts?.trackName && ts.trackName !== ts.gmName ? ts.trackName : own || ts?.trackName || `${i + 1}`).trim()
    return s.tracks.some(x => x.index !== i && (s.midi?.tracks.find(y => y.index === x.index)?.name ?? '').trim() === n) ? t`${n} (track ${i + 1})` : n
  }, [midi])   // eslint-disable-line react-hooks/exhaustive-deps
  const p: ArrangerProps = useMemo(() => {
    if (!pretend || !props.check) return { ...props, name: plainName }
    const fake: Problem = pretend === 'messy' ? { kind: 'stacked', share: 0.4 } : pretend === 'unplayable' ? { kind: 'unplayable', share: 0.3, tracks: [] } : { kind: 'guitar-pro' }
    return { ...props, name: plainName, check: { ...props.check, problems: [...props.check.problems, fake] } }
  }, [props, pretend, plainName])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // "Check the hands again" from Ready
  const [again, setAgain] = useState(false)
  useEffect(() => { setAgain(false); setError(null) }, [midi])
  const st = useMemo(() => currentSongPractice(), [midi])
  useStore(s => s.handCheckRev)
  const where = !midi || !st || !p.check ? null : pretend === 'messy' ? { step: 1 as const, why: 'messy' as const } : arrangerStep(st, p.check)
  const step = where ? (again && where.step === 4 ? 2 : where.step) : 0
  // steps 2 and 3: the hands read afresh, the places already said right taken back
  const hands = st && (st.state === 'check' || st.state === 'ready') ? { left: st.left, right: st.right } : null
  const [count, setCount] = useState<{ total: number } | null>(null)
  useEffect(() => {
    if (step !== 2 || !hands) { setCount(null); return }
    const c = startHandsCheck(hands.left, hands.right)
    setCount({ total: c.total })
    if (c.left > 0) showPlace(hands.left, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [midi, step, hands?.left, hands?.right])
  if (!midi || !st || !p.check || !where) return <Frame step={0}><div style={dim}>{t`Open a song first.`}</div></Frame>
  // 3 · Listen: the hands are there and nothing is left to check place by place
  const listen = step === 2 && !!hands && count !== null && passagesOf(hands.left).length === 0

  const run = async (what: string, job: () => Promise<boolean | string | null>) => {
    if (busy) return
    setBusy(what); setError(null)
    const r = await job().catch(() => false)
    setBusy(null)
    if (r === false) setError(t`That didn't save. Nothing was changed.`)
    else if (typeof r === 'string') setError(r)
  }
  // a new arrangement: straight to listening to it, in the strip
  const rebuild = (mode: ArrangeMode, choices = {}) => run(mode, async () => {
    const r = await rebuildAndSave(mode, choices)
    if (r.ok) { useStore.setState({ currentTime: 0 }); useStore.getState().setLessonArranger({ listening: true, folded: false }); return true }
    return r.why === 'no-notes' ? t`Nothing to arrange from: Orfeo found no tune, chords or bass in this song.` : r.why === 'no-song' ? t`Save the song first.` : false
  })

  return (
    <Frame step={listen ? 3 : step} error={error}>
      {step === 1 && <PianoPartStep {...p} why={(where as any).why} busy={busy} run={run} rebuild={rebuild} />}
      {step === 2 && !listen && <HandsStep {...p} count={count} busy={busy} run={run} rebuild={rebuild} />}
      {listen && <ListenStep {...p} busy={busy} run={run} hands={hands!} />}
      {step === 4 && <ReadyStep {...p} busy={busy} rebuild={rebuild} onCheckAgain={() => { setAgain(true); startListening() }} />}
    </Frame>
  )
}

/** Fold the arranger into the Listen strip, from the start if nothing's been heard yet */
export function startListening(): void {
  if (reachedNow() < 0.5) useStore.setState({ currentTime: 0 })
  useStore.getState().setLessonArranger({ listening: true, folded: false })
}

// ── The frame: the three steps on top, the step's body, its footer ──
function Frame({ step, error, children }: { step: number; error?: string | null; children: ReactNode }) {
  const steps = [t`1 · The piano part`, t`2 · The hands`, t`3 · Listen`, t`4 · Ready`]
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-ui)' }}>
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 14, padding: '10px 18px', borderBottom: '1px solid var(--bg-tile)', fontSize: 13 }}>
        {steps.map((s, i) => (
          <span key={i} style={{ display: 'contents' }}>
            {i > 0 && <span style={{ color: 'var(--text-dimmest)' }}>—</span>}
            <span style={{ fontWeight: step === i + 1 ? 700 : 400, color: step === i + 1 ? 'var(--text-amber)' : 'var(--text-muted)' }}>{s}</span>
          </span>
        ))}
        {error && <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-amber)' }}>{error}</span>}
      </div>
      {children}
    </div>
  )
}

function Body({ children }: { children: ReactNode }) {
  return <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>{children}</div>
}
function Footer({ note, children }: { note?: string; children?: ReactNode }) {
  return (
    <div style={{ flexShrink: 0, padding: '10px 18px', borderTop: '1px solid var(--border)', background: 'var(--bg-modal-header)', display: 'flex', alignItems: 'center', gap: 12 }}>
      <span style={{ flex: 1, ...dim }}>{note}</span>
      {children}
    </div>
  )
}

/** Where in the song a track plays: a thin bar, lit where it has notes */
function WhereItPlays({ index }: { index: number }) {
  const midi = useStore(s => s.midi)
  const cells = useMemo(() => {
    const tr = midi?.tracks.find(x => x.index === index)
    const d = midi?.duration ?? 0
    const on = new Array(48).fill(false)
    if (tr && d > 0) for (const n of tr.notes) on[Math.min(47, Math.floor((n.time / d) * 48))] = true
    return on
  }, [midi, index])
  return (
    <span style={{ display: 'grid', gridTemplateColumns: 'repeat(48, minmax(0,1fr))', height: 8, width: 120, background: 'var(--bg-modal-header)', borderRadius: 2, overflow: 'hidden' }}>
      {cells.map((c, i) => <span key={i} style={{ background: c ? 'var(--text-muted)' : 'transparent' }} />)}
    </span>
  )
}

type Run = (what: string, job: () => Promise<boolean | string | null>) => Promise<void>
type Rebuild = (mode: ArrangeMode, choices?: { programs?: Record<number, number>; leaveOut?: number[]; roles?: Record<number, PartRole> }) => Promise<void>

// ── 1 · The piano part ───────────────────────────────────────────────────────
function PianoPartStep(p: ArrangerProps & { why: 'pianos' | 'no-piano' | 'messy'; busy: string | null; run: Run; rebuild: Rebuild }) {
  const check = p.check!
  const midi = useStore(s => s.midi)
  const tracks = useStore(s => s.tracks)
  // the sounds that are wrong, fixed by default; Orfeo's other suggestions chosen
  const wrong = useMemo(() => {
    const ws = wrongSounds(check)
    const all = useStore.getState().tracks
    const fixed = new Set(ws.map(w => w.track))
    return ws.map(w => ({ ...w, program: channelSound(all, w.track, w.program, fixed) }))
  }, [check])
  const keysToPiano = useMemo(() => check.suggestions.filter(s => s.kind === 'instrument' && s.keys) as { track: number; keys: string }[], [check])
  const initial = useMemo((): Staged => {
    const program: Record<number, number> = {}
    for (const w of wrong) program[w.track] = w.program
    for (const k of keysToPiano) program[k.track] = 0
    const role: Record<number, Role> = {}
    for (const s of check.suggestions) if (s.kind === 'leave-out') role[s.track] = 'out'
    return { program, role }
  }, [check, wrong, keysToPiano])
  const [staged, setStaged] = useState<Staged>(initial)
  useEffect(() => setStaged(initial), [initial])

  // read again with the choices, a moment after the last one (a song with many tracks takes a little while)
  const [live, setLive] = useState<{ check: SongCheck | null; st: ReturnType<typeof currentSongPractice> }>({ check, st: currentSongPractice() })
  useEffect(() => {
    const id = setTimeout(() => setLive({ check: currentSongCheck(staged), st: currentSongPractice(staged) }), 150)
    return () => clearTimeout(id)
  }, [staged, midi])
  const noPiano = !!live.check && live.check.pianos.length === 0 && live.st?.state === 'cant' && live.st.reason === 'no-piano'
  const pianos = live.check?.pianos ?? []

  const setProgram = (track: number, program: number | undefined) => {
    setStaged(s => { const next = { ...s.program }; if (program === undefined) delete next[track]; else next[track] = program; return { ...s, program: next } })
  }
  const setRole = (track: number, role: Role) => setStaged(s => ({ ...s, role: { ...s.role, [track]: role } }))

  // the tracks to choose a role for: every track playing a piano sound now
  const candidates = tracks.filter(tr => !tr.isDrum && (midi?.tracks.find(x => x.index === tr.index)?.notes.length ?? 0) > 0
    && (tr.group === 'piano' || staged.program[tr.index] === 0) && !wrong.some(w => w.track === tr.index && staged.program[tr.index] !== undefined))
  const organs = tracks.filter(tr => pianos.includes(tr.index) && tr.group === 'organ')
  const messy = check.problems.filter(x => x.kind === 'stacked' || x.kind === 'too-fast')
  const guitarPro = check.problems.find(x => x.kind === 'guitar-pro')
  const joins = check.suggestions.filter(s => s.kind === 'join')

  // Arrange for piano: what it's made from, read from the arranger itself
  const [mode, setMode] = useState<ArrangeMode>('easier')
  const [roles, setRoles] = useState<Record<number, PartRole>>({})
  const [picking, setPicking] = useState<'chords' | 'bass' | 'tune' | null>(null)
  const leaveOut = Object.entries(staged.role).filter(([, r]) => r === 'out').map(([i]) => +i)
  const made = useMemo(() => {
    const raw = ((midi as any)?._unmovedRaw ?? (midi as any)?._raw) as ArrayBuffer | undefined
    if (!noPiano || !raw) return null
    try { return madeFrom(arrangeBytes(raw, { mode, programs: staged.program, leaveOut, roles }).arrangement) } catch { return null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noPiano, midi, mode, staged, roles])
  const pick = (job: 'chords' | 'bass' | 'tune', track: number, on: boolean) => {
    const role: PartRole = job === 'tune' ? 'melody' : job
    setRoles(r => ({ ...r, [track]: on ? role : 'colour' }))
  }
  // a track as the Tracks panel names it, with its number (the file's own name can differ: shown beside it)
  const panelName = (i: number) => {
    const ts = tracks.find(x => x.index === i)
    const label = [trackHandWords(ts), trackLabel(ts)].filter(Boolean).join(' · ') || t`Track`
    return t`${label} · track ${i + 1}`
  }
  const fileName = (i: number) => {
    const own = (midi?.tracks.find(x => x.index === i)?.name ?? '').trim()
    return own && own !== trackLabel(tracks.find(x => x.index === i)) ? own : ''
  }

  const next = () => p.run('next', async () => {
    const changed = Object.keys(staged.program).length > 0 || Object.values(staged.role).some(r => r !== 'piano')
    if (changed && !(await p.savePart(staged))) return false
    // one new version per run: the split goes into the version just saved
    const now = currentSongPractice()
    if (now?.state === 'prepare') return splitPianoNow(now.tracks[0], { keepVersion: changed })
    return true
  })
  const arrangeNow = () => p.rebuild(mode, { programs: staged.program, leaveOut, roles })

  const jobs: { job: 'chords' | 'bass' | 'tune'; label: string; ids: number[] }[] = made ? [
    { job: 'chords', label: t`Chords`, ids: made.chords }, { job: 'bass', label: t`Bass`, ids: made.bass },
    ...(mode === 'tune' ? [{ job: 'tune' as const, label: t`Tune`, ids: made.tune }] : []),
  ] : []
  const sources = tracks.filter(tr => !tr.isDrum && !leaveOut.includes(tr.index) && (midi?.tracks.find(x => x.index === tr.index)?.notes.length ?? 0) > 0)

  return (
    <>
      <Body>
        <div style={{ display: 'grid', gridTemplateColumns: wrong.length || keysToPiano.length ? 'minmax(0,1fr) minmax(0,1fr)' : 'minmax(0,1fr)', gap: 18 }}>
          {(wrong.length > 0 || keysToPiano.length > 0) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={title}>{wrong.length === 1 ? t`1 track plays the wrong sound` : t`${wrong.length + keysToPiano.length} tracks play the wrong sound`}</div>
              <div style={text}>{t`They have no instrument of their own, so they play as a piano. Their names, and their notes, say what they really are.`}</div>
              {wrong.map(w => (
                <label key={w.track} data-no-drag="true" style={{ ...tile, display: 'grid', gridTemplateColumns: '20px minmax(0,1fr) minmax(0,1fr)', gap: 8, alignItems: 'center', fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={staged.program[w.track] !== undefined} onChange={e => setProgram(w.track, e.target.checked ? w.program : undefined)} style={{ accentColor: 'var(--accent-amber-strong)' }} />
                  <span style={{ color: 'var(--text-default)' }}>{p.name(w.track)}</span>
                  <span style={{ color: 'var(--text-amber)' }}>{t`piano → ${soundName(w.program)}`}</span>
                </label>
              ))}
              {keysToPiano.map(k => (
                <label key={k.track} data-no-drag="true" style={{ ...tile, display: 'grid', gridTemplateColumns: '20px minmax(0,1fr) minmax(0,1fr)', gap: 8, alignItems: 'center', fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={staged.program[k.track] === 0} onChange={e => setProgram(k.track, e.target.checked ? 0 : undefined)} style={{ accentColor: 'var(--accent-amber-strong)' }} />
                  <span style={{ color: 'var(--text-default)' }}>{p.name(k.track)}</span>
                  <span style={{ color: 'var(--text-amber)' }}>{k.keys === 'harpsichord' ? t`harpsichord → piano` : t`clavinet → piano`}</span>
                </label>
              ))}
              <div style={dim}>{t`Untick a track if it really is a piano. The new sounds play once you press the button below.`}</div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, ...(wrong.length || keysToPiano.length ? { borderLeft: '1px solid var(--border)', paddingLeft: 18 } : {}) }}>
            {noPiano ? (
              <>
                {(wrong.length > 0) && <div style={text}>{t`With those fixed, this song has no piano part.`}</div>}
                <div style={title}>{t`Arrange the song for piano`}</div>
                <div style={text}>{t`This song wasn't written for piano and has no piano track, so Orfeo can write a piano part for both hands from the band's instruments. The band keeps playing along with you.`}{candidates.length === 0 && sources.length > 0 && <> {t`If one of the band's tracks really is a piano part, there's no need to arrange: give that track a piano sound in the Tracks view instead.`}</>}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12, margin: '6px 0' }}>
                  {([
                    ['easier', t`Simple piano arrangement`, t`The left hand plays the bass line, the right hand the chords. A plain, steady accompaniment, and the easier one to play.`],
                    ['tune', t`Arrangement with the melody on top`, t`The right hand plays the melody over the chords, the left hand the bass. Sounds closest to the song, and takes a little more practice.`],
                  ] as const).map(([m, name, sub]) => (
                    <label key={m} data-no-drag="true" style={{ display: 'flex', flexDirection: 'column', gap: 3, border: `1px solid ${mode === m ? 'var(--accent-amber-strong)' : 'var(--border)'}`, background: mode === m ? 'var(--accent-amber-subtle)' : 'transparent', borderRadius: 4, padding: '8px 10px', cursor: 'pointer' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--text-default)' }}>
                        <input type="radio" name="arrange-mode" checked={mode === m} onChange={() => setMode(m)} style={{ accentColor: 'var(--accent-amber-strong)' }} />{name}
                      </span>
                      <span style={dim}>{sub}</span>
                    </label>
                  ))}
                </div>
                <div style={dim}>{t`It isn't one or the other: you make one arrangement now, and you can make the other any time later from the last step, Ready › Versions of this song. Both are kept.`}</div>
                {made && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span style={label}>{t`Tracks the piano part is made from`}</span>
                    {jobs.map(j => (
                      <div key={j.job} style={{ ...tile, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '64px minmax(0,1fr) 60px', gap: 8, alignItems: 'center', fontSize: 13 }}>
                          <span style={{ color: 'var(--text-muted)' }}>{j.label}</span>
                          <span style={{ color: 'var(--text-default)' }}>{j.ids.length ? j.ids.map(panelName).join(', ') : t`none`}</span>
                          <button data-no-drag="true" style={{ background: 'none', border: 'none', color: 'var(--text-amber)', fontSize: 12, cursor: 'pointer', justifySelf: 'end' }} onClick={() => setPicking(picking === j.job ? null : j.job)}>{picking === j.job ? t`done` : t`change`}</button>
                        </div>
                        {picking === j.job && (
                          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 4 }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '18px minmax(0,1fr) minmax(0,1fr)', gap: 8, alignItems: 'center' }}>
                              <span />
                              <span style={label}>{t`In the Tracks panel`}</span>
                              <span style={label}>{t`Name in the file`}</span>
                            </div>
                            {sources.map(tr => (
                              <label key={tr.index} data-no-drag="true" style={{ display: 'grid', gridTemplateColumns: '18px minmax(0,1fr) minmax(0,1fr)', gap: 8, alignItems: 'center', fontSize: 12, color: 'var(--text-default)', cursor: 'pointer' }}>
                                <input type="checkbox" checked={j.ids.includes(tr.index)} onChange={e => pick(j.job, tr.index, e.target.checked)} style={{ accentColor: 'var(--accent-amber-strong)' }} />
                                <span>{panelName(tr.index)}</span>
                                <span style={{ color: 'var(--text-dim)' }}>{fileName(tr.index) ? t`in the file: ${fileName(tr.index)}` : ''}</span>
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <div style={title}>{p.why === 'messy' ? t`The piano's notes need cleaning up` : t`Which tracks are the piano?`}</div>
                <div style={text}>{t`Orfeo has chosen for you, with its reason under each track. Change any of them.`}</div>
                {candidates.map(tr => {
                  const role: Role = staged.role[tr.index] ?? 'piano'
                  const why = check.suggestions.find(s => s.kind === 'leave-out' && s.track === tr.index)
                  return (
                    <div key={tr.index} style={{ ...tile, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 120px auto', gap: 10, alignItems: 'center' }}>
                        <span style={{ fontSize: 13, color: 'var(--text-default)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name(tr.index)}</span>
                        <WhereItPlays index={tr.index} />
                        <span style={{ display: 'flex', gap: 4 }}>
                          {(['piano', 'out'] as const).map(r => (
                            <button key={r} data-no-drag="true" onClick={() => setRole(tr.index, r)}
                              style={{ ...plainBtn, padding: '2px 8px', fontSize: 11, ...(role === r ? { border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: 'var(--text-amber)', fontWeight: 700 } : {}) }}>
                              {r === 'piano' ? t`Piano part` : t`Leave out`}
                            </button>
                          ))}
                        </span>
                      </div>
                      {why && <span style={dim}>{suggestionText(why, p.name)}</span>}
                    </div>
                  )
                })}
                {organs.length > 0 && <div style={dim}>{organs.length === 1 ? t`${p.name(organs[0].index)} is an organ: it can be the lesson, or leave it out.` : t`${organs.map(o => p.name(o.index)).join(', ')} are organs: they can be the lesson, or leave them out.`}</div>}
                {joins.map((j, i) => <div key={i} style={dim}>{suggestionText(j, p.name)} {t`(Do this in the Tracks view.)`}</div>)}
                {messy.map((m, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ flex: 1, ...text }}>{problemText(m)}</span>
                    <button data-no-drag="true" style={quietBtn} onClick={() => p.rebuild('easier')}>{p.busy === 'easier' ? t`Arranging…` : t`Simple piano arrangement`}</button>
                  </div>
                ))}
                {guitarPro && <div style={dim}>{problemText(guitarPro)}</div>}
                {pianos.length > 0 && <div style={dim}>{pianos.length === 1 ? t`The piano part: 1 track.` : t`The piano part: ${pianos.length} tracks, played as one piano.`}</div>}
              </>
            )}
          </div>
        </div>
      </Body>
      <Footer note={noPiano
        ? t`The sounds fixed and the piano part arranged, saved as one new version. The song as it came stays as it is.`
        : t`Saved as one new version, split into two hands. The song as it came stays as it is.`}>
        {noPiano
          ? <button data-no-drag="true" style={disabled(amberBtn, !!p.busy || !made)} disabled={!!p.busy || !made} onClick={() => void arrangeNow()}>{p.busy === mode ? t`Arranging…` : t`Arrange for piano →`}</button>
          : <button data-no-drag="true" style={disabled(amberBtn, !!p.busy || pianos.length === 0)} disabled={!!p.busy || pianos.length === 0} onClick={() => void next()}>{p.busy === 'next' ? t`Saving…` : t`Next: the hands →`}</button>}
      </Footer>
    </>
  )
}

// ── 2 · The hands ────────────────────────────────────────────────────────────
function HandsStep(p: ArrangerProps & { count: { total: number } | null; busy: string | null; run: Run; rebuild: Rebuild }) {
  useStore(s => s.handCheckRev)
  const handCheck = useStore(s => s.handCheck)
  const playing = useStore(s => s.playbackState === 'playing')
  const barStarts = useStore(s => s.barStarts)
  const st = currentSongPractice()
  const hands = st && (st.state === 'check' || st.state === 'ready') ? { left: st.left, right: st.right } : null
  const { lh, rh } = handHex()
  const barOf = (time: number) => { let i = 0; while (i + 1 < barStarts.length && barStarts[i + 1] <= time + 1e-6) i++; return i + 1 }
  const unplayable = p.check?.problems.find(x => x.kind === 'unplayable')

  if (!hands) {
    const track = st?.state === 'prepare' ? st.tracks[0] : null
    return (
      <>
        <Body>
          <div style={title}>{t`Split the piano into two hands`}</div>
          <div style={text}>{t`Orfeo reads which hand plays each note: the left hand blue, the right hand pink. Then you listen to the places it isn't sure of.`}</div>
          <div style={{ display: 'flex', gap: 10, fontSize: 13 }}>
            <span style={{ color: lh }}>■ {t`left hand`}</span><span style={{ color: rh }}>■ {t`right hand`}</span>
          </div>
        </Body>
        <Footer note={t`Saved as a new version. The song as it came stays as it is.`}>
          <button data-no-drag="true" style={disabled(amberBtn, !!p.busy || track === null)} disabled={!!p.busy || track === null}
            onClick={() => void p.run('split', () => splitPianoNow(track!))}>{p.busy === 'split' ? t`Splitting…` : t`Split into two hands`}</button>
        </Footer>
      </>
    )
  }

  const places = passagesOf(hands.left)
  const total = Math.max(p.count?.total ?? places.length, places.length)
  const done = total - places.length
  return (
    <>
      <Body>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
          <div style={title}>{t`Listen to the places Orfeo isn't sure of`}</div>
          {total > 0 && <span style={{ ...dim, marginLeft: 'auto' }}>{t`${done} of ${total} done`}</span>}
        </div>
        <div style={text}>{t`Play each place and watch the colours: the left hand blue, the right hand pink. Right? Say so. Wrong? Fix moves the notes to the other hand. Then you listen to the whole song once (step 3).`}</div>
        {places.map((pl, i) => {
          const on = handCheck?.index === i
          return (
            <div key={`${pl.start}`} style={{ ...tile, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto auto', gap: 8, alignItems: 'center', ...(on ? { outline: '1px solid var(--accent-amber-strong)' } : {}) }}>
              <span style={{ fontSize: 13, color: 'var(--text-default)' }}>{barOf(pl.start) === barOf(pl.end) ? t`Bar ${barOf(pl.start)}` : t`Bars ${barOf(pl.start)}–${barOf(pl.end)}`}</span>
              <button data-no-drag="true" style={plainBtn} onClick={() => { if (!on) showPlace(hands.left, i); togglePassagePlay() }}>{on && playing ? t`Pause` : t`▶ Play`}</button>
              <button data-no-drag="true" style={quietBtn} onClick={() => { if (!on) showPlace(hands.left, i); confirmPlace() }}>{t`The hands are right`}</button>
              <button data-no-drag="true" style={plainBtn} onClick={() => { if (!on) showPlace(hands.left, i); p.onFix(hands.left) }}>{t`Fix`}</button>
            </div>
          )
        })}
        {unplayable && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ flex: 1, ...text }}>{problemText(unplayable)}</span>
            <button data-no-drag="true" style={quietBtn} onClick={() => void p.rebuild('easier')}>{p.busy === 'easier' ? t`Arranging…` : t`Simple piano arrangement`}</button>
          </div>
        )}
      </Body>
      <Footer note={t`Saying they're right changes nothing in the song. When every place is done, you listen through once.`}>
        <button data-no-drag="true" style={amberBtn} onClick={() => useStore.getState().setLessonArranger({ folded: true })}>{t`Listen place by place`}</button>
      </Footer>
    </>
  )
}

// ── 3 · Listen ───────────────────────────────────────────────────────────────
// The window says what to do; the listening happens in the strip over the roll
// (ListenBar.tsx › ListenThroughBar), where Approve appears once you've reached
// the end
function ListenStep(p: ArrangerProps & { busy: string | null; run: Run; hands: { left: number; right: number } }) {
  const midi: any = useStore(s => s.midi)
  useListenThrough(s => s.reached)
  const end = songListenEnd()
  const reached = reachedNow()
  const heard = heardThrough(reached, end)
  const { lh, rh } = handHex()
  return (
    <>
      <Body>
        <div style={title}>{t`Listen to the lesson once`}</div>
        <div style={text}>{midi?._arranged
          ? t`Orfeo arranged this piano part and chose a hand for every note. Listen to it once, from the start to the end, or scroll through it, and watch which hand plays what.`
          : t`Every place Orfeo wasn't sure of is checked. Now listen to the whole song once, from the start to the end, or scroll through it, and watch which hand plays what.`}</div>
        <div style={{ display: 'flex', gap: 10, fontSize: 13 }}>
          <span style={{ color: lh }}>■ {t`left hand`}</span><span style={{ color: rh }}>■ {t`right hand`}</span>
        </div>
        <div style={dim}>{t`While you listen, the arranger folds into a small strip over the piano roll. Approve the hands appears there once you've reached the end.`}</div>
        {reached > 0.5 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ width: 160, height: 4, borderRadius: 2, background: 'var(--bg-tile)', overflow: 'hidden' }}>
              <span style={{ display: 'block', height: '100%', width: `${Math.round(heardShare(reached, end) * 100)}%`, background: 'var(--accent-amber-strong)' }} />
            </span>
            <span style={dim}>{heard ? t`Heard to the end` : t`${Math.round(heardShare(reached, end) * 100)} % heard`}</span>
          </div>
        )}
      </Body>
      <Footer note={t`Listening changes nothing in the song. Approve saves the hands into this version, and it becomes a lesson.`}>
        <button data-no-drag="true" style={heard ? plainBtn : amberBtn} onClick={startListening}>{reached > 0.5 && !heard ? t`▶ Listen on` : t`▶ Listen through`}</button>
        {heard && (
          <button data-no-drag="true" style={disabled(amberBtn, !!p.busy)} disabled={!!p.busy}
            onClick={() => void p.run('approve', () => approveArrangerHands(p.hands.left, p.hands.right))}>{p.busy === 'approve' ? t`Saving…` : t`Approve the hands`}</button>
        )}
      </Footer>
    </>
  )
}

// ── 4 · Ready ────────────────────────────────────────────────────────────────
// What used to be the floating "A lesson now" card lives here now (16. 12.):
// the warning that the hands are Orfeo's best guess, how to fix one, what
// practice mode can do, and the song's other versions, made or opened.
function ReadyStep(p: ArrangerProps & { busy: string | null; rebuild: Rebuild; onCheckAgain: () => void }) {
  const midi: any = useStore(s => s.midi)
  const song = String(midi?.fileName ?? '').replace(/\.(mid|midi|kar)$/i, '').replace(/_ORFEO_(v\d+|IMPORTED)$/i, '')
  const arranged: ArrangeMode | undefined = midi?._arranged?.mode
  const timing = p.timing
  const meter = p.check?.problems.find(x => x.kind === 'meter') as Extract<Problem, { kind: 'meter' }> | undefined
  const current: VersionKind = arranged ?? 'written'
  // the song's versions on disk, so one already made opens instead of being made again
  const [kinds, setKinds] = useState<VersionPick>({})
  useEffect(() => {
    let stale = false
    void readVersions(() => stale).then(k => { if (k) setKinds(k) })
    return () => { stale = true }
  }, [midi])
  const [opening, setOpening] = useState(false)
  const openIt = async (path: string) => {
    if (opening) return
    setOpening(true)
    const from = useStore.getState().lessonArranger.from
    try { await openSongByPath(path) } finally { setOpening(false) }
    openLessonArranger(from)
  }
  const versions: { kind: VersionKind; label: string; sub: string }[] = [
    { kind: 'written', label: t`Original arrangement`, sub: kinds.written?.noPiano ? t`as the file came, no piano part` : t`as the file came` },
    { kind: 'easier', label: t`Simple piano arrangement`, sub: t`bass line and chords` },
    { kind: 'tune', label: t`Arrangement with the melody on top`, sub: t`the melody over the chords` },
  ]
  const can = [
    t`Practise one hand at a time, or both together (Hands).`,
    t`Let the song wait for you at every note (Wait).`,
    t`Slow it down, and let it speed up as you get it right.`,
    t`Loop a few bars and repeat them.`,
    t`Read it as a score, with suggested fingering (View).`,
    t`Listen back to what you played, note by note.`,
    t`See your progress bar by bar; every run is kept in your practice log.`,
    t`Switch between this song's versions while you practise.`,
  ]
  const before = !!(timing?.tempo || timing?.silentSec || meter)
  return (
    <>
      <Body>
        <div style={title}>{t`${song} is now a piano lesson you can practise!`}</div>
        <div style={{ ...tile, borderLeft: '2px solid var(--accent-amber-strong)', display: 'flex', flexDirection: 'column', gap: 6, padding: '9px 12px' }}>
          <div style={text}>{t`Orfeo split the notes between the hands as well as it could, but it can't be sure every note is in the right hand. Some notes may need moving to the other hand, and checking that is up to you.`}</div>
          <div style={dim}>{t`How: in practice mode, click the pencil at the top (Edit the lesson). The Note & Lesson editor opens with both hands in colour. Select the notes in the wrong hand, right-click and choose Assign to Left Hand or Assign to Right Hand, then Save the lesson.`}</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button data-no-drag="true" style={amberBtn} onClick={p.onStart}>{t`Start practising`}</button>
          {p.onEditLesson && (
            <Tooltip title={t`Edit the lesson`} description={t`Change notes, hands, fingering, tempo and key.`}>
              <button data-no-drag="true" style={quietBtn} onClick={p.onEditLesson}>{t`✎ Edit the lesson`}</button>
            </Tooltip>
          )}
        </div>

        <span style={{ ...label, marginTop: 6 }}>{t`Versions of this song`}</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8 }}>
          {versions.map(v => {
            const file = kinds[v.kind]
            const busyHere = p.busy === v.kind
            return (
              <div key={v.kind} style={{ ...tile, display: 'flex', flexDirection: 'column', gap: 4, ...(v.kind === current ? { outline: '1px solid var(--accent-amber-strong)' } : {}) }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-default)' }}>{v.label}</span>
                <span style={dim}>{v.sub}</span>
                {v.kind === current
                  ? <span style={{ fontSize: 12, color: 'var(--status-success)' }}>{t`open now, a lesson`}</span>
                  : file
                    ? <button data-no-drag="true" style={{ ...quietBtn, alignSelf: 'flex-start' }} disabled={opening || !!p.busy} onClick={() => void openIt(file.path)}>
                        {file.ready || v.kind === 'written' ? t`Open it` : t`Open it (not a lesson yet)`}
                      </button>
                    : v.kind === 'written'
                      ? <span style={dim}>{t`File info › Open the original`}</span>
                      : <button data-no-drag="true" style={{ ...quietBtn, alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 5 }} disabled={!!p.busy} onClick={() => void p.rebuild(v.kind as ArrangeMode)}>
                          <Wand2 size={12} />{busyHere ? t`Arranging…` : t`Make it`}
                        </button>}
              </div>
            )
          })}
        </div>

        <span style={{ ...label, marginTop: 6 }}>{t`In practice mode you can`}</span>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', columnGap: 24, rowGap: 4, ...text, fontSize: 12 }}>
          {can.map((x, i) => <li key={i}>{x}</li>)}
        </ul>
        <div style={dim}>{t`A good order for a new song: the right hand alone, then the left, then both together, slowly at first.`}</div>

        {before && <span style={{ ...label, marginTop: 6 }}>{t`Before you practise`}</span>}
        {timing?.silentSec ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ flex: 1, ...text }}>{t`The song starts with ${timing.silentSec} seconds of silence before the music.`}</span>
            <button data-no-drag="true" style={quietBtn} onClick={p.onSkipSilence}>{t`Skip it`}</button>
          </div>
        ) : null}
        {timing?.tempo && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ flex: 1, ...text }}>{warningText(timing.tempo)}</span>
            <button data-no-drag="true" style={quietBtn} onClick={p.onTapAlong}>{t`Tap along`}</button>
          </div>
        )}
        {meter && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ flex: 1, ...text }}>{problemText(meter)}</span>
            <button data-no-drag="true" style={quietBtn} onClick={() => p.onFixMeter(meter)}>{t`Use the drums' beat`}</button>
          </div>
        )}
      </Body>
      <Footer note={before ? t`These never stop you practising.` : undefined}>
        {/* a one-hand lesson has no second hand to check */}
        {currentSongPractice()?.state !== 'one-hand' && <button data-no-drag="true" style={plainBtn} onClick={p.onCheckAgain}>{t`Check the hands again`}</button>}
        <button data-no-drag="true" style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--text-muted)', textDecoration: 'underline', textUnderlineOffset: 2 }}
          onClick={() => useStore.getState().setMidiEditorOpen(false)}>{t`Later`}</button>
      </Footer>
    </>
  )
}
