// ── The Lesson arranger — one tool that makes any song a lesson (2.0) ───────
// The Playback Editor's other body (its header switch: Tracks | Lesson
// arranger), same window, same size. It reads the song, opens on the step this
// song needs and shows only that step:
//   The piano part  which tracks are the piano (merged into one, split into
//                   the hands); sounds that are wrong; Arrange for piano when
//                   the song has none
//   The hands       split; the places Orfeo isn't sure of, in a strip over the roll
//   Listen          the whole song once, in a strip over the roll; Approve
//   Ready           start practising, other versions, Edit the lesson
// The steps shown are only the ones this song goes through, numbered from 1
// (practice/lessonArranger.ts › arrangerFlow; 17. 12., the user's 2nd test).
// Opening it saves nothing. Plan: Obsidian "Practice mode/Lesson arranger - plan.md".
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import Tooltip from '../Tooltip'
import { currentSongCheck, currentSongPractice } from '../../practice/practiceMode'
import { arrangerStep, arrangerFlow, stepNumber, wrongSounds, channelSound, oneHandOnly, NOTHING_STAGED, type Role, type Staged } from '../../practice/lessonArranger'
import type { SongCheck, Problem } from '../../practice/songCheck'
import type { TimingCheck } from '../../practice/timingCheck'
import type { ArrangeMode } from '../../practice/arranger'
import { madeFrom } from '../../practice/arranger'
import { arrangeBytes } from '../../practice/arrangeSong'
import type { PartRole } from '../../practice/partRoles'
import { rebuildAndSave } from '../../practice/rebuildSave'
import { splitPianoNow } from '../../practice/handsSave'
import { guessHands } from '../../practice/pianoSet'
import { heldNotes } from '../../utils/choppedNotes'
import { startHandsCheck, showPlace, approveArrangerHands, checkHandsAgain, useSongPlaces, useArrangerPretend, openLessonArranger } from '../../practice/arrangerHands'
import { allChecked, toGo } from '../../practice/handPlaces'
import { suggestionText, problemText } from '../MidiEditor/LessonCheck'
import { warningText } from '../Transport/TempoWarning'
import { getGMName } from '../../utils/gmInstruments'
import { trackLabel, trackHandWords } from '../../utils/trackLabel'
import { Wand2, WandSparkles, Piano, Play } from 'lucide-react'
import { readVersions, readAllVersions, pianoAlone, type VersionKind, type VersionPick } from '../../practice/songVersions'
import { openSongByPath } from '../../utils/queueControl'
import { reachedNow, songListenEnd, heardThrough, heardShare, useListenThrough, playWhenStripOpens } from '../../practice/listenThrough'
import HandLines, { NoteLines, NOTE_LINES_W } from './HandLines'
import { cardTitle, cardText, cardNote, cardSection, optionHead, btnMain, btnLit, btnSecond, btnSmall, btnPlain, btnLink, off } from './cardStyles'

export interface ArrangerProps {
  /** what Orfeo found in the song as saved (practice/songCheck.ts) */
  check: SongCheck | null
  timing: TimingCheck | null
  /** a track's name as the song gives it */
  name: (index: number) => string
  /** step 1's save: the sounds and the tracks left out, in one new version;
   *  merge: the piano tracks kept become one piano (notes played twice at once made one) */
  savePart: (staged: Staged, merge: boolean) => Promise<boolean>
  onTapAlong: () => void
  onSkipSilence: () => void
  onFixMeter: (p: Extract<Problem, { kind: 'meter' }>) => void
  /** Fix notes: the Note Editor on the place looped now */
  onFix: (track: number) => void
  onStart: () => void
  onEditLesson?: () => void
}

const tile = { background: 'var(--bg-tile)', borderRadius: 4, padding: '9px 12px' } as const
const soundName = (program: number) => getGMName(program).toLowerCase()

/** A track as the Tracks panel names it, with its number; the file's own name
 *  (often "M #2" or a person's name) only beside it, dimmed (17. 12.) */
export function usePanelNames() {
  const midi = useStore(s => s.midi)
  const tracks = useStore(s => s.tracks)
  return useMemo(() => ({
    panel: (i: number) => {
      const ts = tracks.find(x => x.index === i)
      const label = [trackHandWords(ts), trackLabel(ts)].filter(Boolean).join(' · ') || t`Track`
      return t`${label} · track ${i + 1}`
    },
    file: (i: number) => {
      const own = (midi?.tracks.find(x => x.index === i)?.name ?? '').trim()
      return own && own !== trackLabel(tracks.find(x => x.index === i)) ? own : ''
    },
  }), [midi, tracks])
}

export default function LessonArranger(props: ArrangerProps) {
  const midi = useStore(s => s.midi)
  // Dev Tools › Lesson arranger cases: a pretend fault on the open song
  const pretend = useArrangerPretend(s => s.pretend)
  const names = usePanelNames()
  const p: ArrangerProps = useMemo(() => {
    if (!pretend || !props.check) return { ...props, name: names.panel }
    if (pretend === 'chopped') return { ...props, name: names.panel, check: { ...props.check, chopped: props.check.pianos } }
    const fake: Problem = pretend === 'messy' ? { kind: 'stacked', share: 0.4 } : pretend === 'unplayable' ? { kind: 'unplayable', share: 0.3, tracks: [] } : { kind: 'guitar-pro' }
    return { ...props, name: names.panel, check: { ...props.check, problems: [...props.check.problems, fake] } }
  }, [props, pretend, names])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // the original of a song with a lesson already made: that lesson is offered
  // first (17. 12., with or without a piano); "Make it" on the original goes on
  const others = useOtherVersions()
  const [makeNew, setMakeNew] = useState(false)
  // chopped notes are joined in whatever step saves next, unless the tick is taken out
  const [asWritten, setAsWritten] = useState(false)
  useEffect(() => { setError(null); setMakeNew(false); setAsWritten(false) }, [midi])
  const st = useMemo(() => currentSongPractice(), [midi])
  const list = useSongPlaces()
  const where = !midi || !st || !p.check ? null : pretend === 'messy' ? { step: 1 as const, why: 'messy' as const } : arrangerStep(st, p.check)
  const step = where ? where.step : 0
  // the steps this song goes through: read once when the arranger opens on it
  const storedFlow = useStore(s => s.lessonArranger.flow)
  const flow = storedFlow ?? (where ? arrangerFlow(where, !!(midi as any)?._arranged) : [1, 2, 3, 4])
  useEffect(() => {
    if (!storedFlow && where) useStore.getState().setLessonArranger({ flow: arrangerFlow(where, !!(midi as any)?._arranged) })
  }, [storedFlow, where?.step])   // eslint-disable-line react-hooks/exhaustive-deps
  // the hands read afresh, the places already said right taken back
  const hands = st && (st.state === 'check' || st.state === 'ready') ? { left: st.left, right: st.right } : null
  const [read, setRead] = useState(false)
  useEffect(() => {
    if (step !== 2 || !hands) { setRead(false); return }
    const c = startHandsCheck(hands.left, hands.right)
    setRead(true)
    if (toGo(c) > 0) showPlace(hands.left, c.at)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [midi, step, hands?.left, hands?.right])
  if (!midi || !st || !p.check || !where) return <Frame flow={flow} step={0}><div style={cardNote}>{t`Open a song first.`}</div></Frame>
  // Listen: the hands are there and nothing is left to check place by place
  const listen = step === 2 && !!hands && read && toGo(list) === 0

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
    if (r.ok) { useStore.setState({ currentTime: 0 }); useStore.getState().setLessonArranger({ listening: true, folded: false, flow: [1, 3, 4] }); return true }
    return r.why === 'no-notes' ? t`Nothing to arrange from: Orfeo found no tune, chords or bass in this song.` : r.why === 'no-song' ? t`Save the song first.` : false
  })

  const isOriginal = !(midi as any)._arranged && !/_ORFEO_v\d+/i.test((midi as any)._filePath ?? '')
  const isLesson = st.state === 'ready' || st.state === 'one-hand'
  if (isOriginal && !isLesson && !makeNew && Object.keys(others).length > 0) {
    const noPiano = st.state === 'cant' && st.reason === 'no-piano'
    return (
      <Frame flow={flow} step={0} error={error}>
        <MadeAlready {...p} kinds={others} noPiano={noPiano} busy={busy} rebuild={rebuild} onMakeWritten={() => setMakeNew(true)} />
      </Frame>
    )
  }

  return (
    <Frame flow={flow} step={listen ? 3 : step} error={error}>
      {step === 1 && <PianoPartStep {...p} asWritten={asWritten} setAsWritten={setAsWritten} why={(where as any).why} busy={busy} run={run} rebuild={rebuild} />}
      {step === 2 && !listen && <HandsStep {...p} asWritten={asWritten} setAsWritten={setAsWritten} flow={flow} busy={busy} run={run} rebuild={rebuild} />}
      {listen && <ListenStep {...p} busy={busy} run={run} hands={hands!} />}
      {step === 4 && <ReadyStep {...p} busy={busy} run={run} rebuild={rebuild} onCheckAgain={checkHandsAgain} />}
    </Frame>
  )
}

/** Fold the arranger into the Listen strip, from the start if nothing's been heard yet */
export function startListening(): void {
  if (reachedNow() < 0.5) useStore.setState({ currentTime: 0 })
  playWhenStripOpens()
  useStore.getState().setLessonArranger({ listening: true, folded: false })
}

// ── The frame: the song's steps on top, the step's body, its footer ──
const STEP_NAMES: Record<number, string> = { 1: t`The piano part`, 2: t`The hands`, 3: t`Listen`, 4: t`Ready` }
export const stepName = (id: number) => STEP_NAMES[id] ?? ''
// a message about the last action shows in the footer, in place of its note:
// the step names above never move (17. 12.: it squeezed them onto two lines)
const ErrorCtx = createContext<string | null>(null)
function Frame({ flow, step, error, children }: { flow: number[]; step: number; error?: string | null; children: ReactNode }) {
  return (
    <ErrorCtx.Provider value={error ?? null}>
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-ui)' }}>
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 14, padding: '11px 20px', borderBottom: '1px solid var(--bg-tile)', fontSize: 14 }}>
        {flow.map((id, i) => (
          <span key={id} style={{ display: 'contents' }}>
            {i > 0 && <span style={{ color: 'var(--text-dimmest)' }}>—</span>}
            <span style={{ whiteSpace: 'nowrap', fontWeight: step === id ? 700 : 400, color: step === id ? 'var(--text-amber)' : 'var(--text-muted)' }}>{t`${stepNumber(flow, id)} · ${stepName(id)}`}</span>
          </span>
        ))}
      </div>
      {children}
    </div>
    </ErrorCtx.Provider>
  )
}

function Body({ children }: { children: ReactNode }) {
  return <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>{children}</div>
}
function Footer({ note, children }: { note?: string; children?: ReactNode }) {
  const error = useContext(ErrorCtx)
  return (
    <div style={{ flexShrink: 0, padding: '11px 20px', borderTop: '1px solid var(--border)', background: 'var(--bg-modal-header)', display: 'flex', alignItems: 'center', gap: 12 }}>
      {error
        ? <span role="alert" style={{ flex: 1, ...cardText, fontWeight: 600, color: 'var(--text-amber)' }}>{error}</span>
        : <span style={{ flex: 1, ...cardNote }}>{note}</span>}
      {children}
    </div>
  )
}

/** Long notes written as rows of short ones (utils/choppedNotes.ts): joined in
 *  the save this step makes anyway, ticked unless you say otherwise. One line,
 *  the same size either way, never a step of its own (19. 12., the user). */
interface Chopped { asWritten: boolean; setAsWritten: (v: boolean) => void }
function ChoppedOffer({ asWritten, setAsWritten }: Chopped) {
  return (
    <label data-no-drag="true" style={{ ...tile, display: 'grid', gridTemplateColumns: '20px minmax(0,1fr)', gap: 8, alignItems: 'start', cursor: 'pointer' }}>
      <input type="checkbox" checked={!asWritten} onChange={e => setAsWritten(!e.target.checked)} style={{ accentColor: 'var(--accent-amber-strong)', marginTop: 4 }} />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ ...cardText, fontWeight: 700, color: 'var(--text-amber)' }}>{t`Join the chopped notes`}</span>
        <span style={cardNote}>{t`The long notes in this file are chopped into rows of very short ones, faster than any hand can repeat a key. Joined, each row is one held note.`}</span>
      </span>
    </label>
  )
}

/** Where in the song a track plays, and how busily: the Tracks view's thin
 *  lines, one per note (19. 12., the user: the solid bars didn't say much) */
function WhereItPlays({ index }: { index: number }) {
  const midi = useStore(s => s.midi)
  return <NoteLines notes={midi?.tracks.find(x => x.index === index)?.notes ?? []} duration={midi?.duration ?? 0} />
}

/** A track's name as the Tracks panel has it, the file's own name dimmed beside it */
function TrackName({ index }: { index: number }) {
  const n = usePanelNames()
  const own = n.file(index)
  return (
    // the whole name, wrapping if it must, never cut off: rows of the same
    // sound ("Acoustic Grand Piano") only differ by the number and the file's
    // own name (17. 12.: every row read "Acoustic Grand …")
    <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, overflowWrap: 'anywhere' }}>
      <span style={cardText}>{n.panel(index)}</span>
      {own && <span style={{ ...cardNote, fontSize: 13, lineHeight: 1.35 }}>{t`in the file: ${own}`}</span>}
    </span>
  )
}

type Run = (what: string, job: () => Promise<boolean | string | null>) => Promise<void>
type Rebuild = (mode: ArrangeMode, choices?: { programs?: Record<number, number>; leaveOut?: number[]; roles?: Record<number, PartRole>; asWritten?: boolean }) => Promise<void>

/** The lesson versions already made of the open original (never the open
 *  file, never the original itself), read again with every song */
function useOtherVersions(): VersionPick {
  const midi = useStore(s => s.midi)
  const [others, setOthers] = useState<VersionPick>({})
  useEffect(() => {
    let stale = false
    setOthers({})
    void readAllVersions(() => stale).then(r => {
      if (!r) return
      const made: VersionPick = {}
      for (const [k, f] of Object.entries(r.others)) if (f && f.n > 0) made[k as VersionKind] = f
      setOthers(made)
    })
    return () => { stale = true }
  }, [midi])
  return others
}

/** The song's versions on disk (as written, Simple piano, Melody on top), read again with every song */
/** The open song is piano alone: no Simple piano or Melody on top to make */
function usePianoAlone(): boolean {
  const midi: any = useStore(s => s.midi)
  const tracks = useStore(s => s.tracks)
  return useMemo(() => !!midi && pianoAlone(tracks, i => midi.tracks.find((x: any) => x.index === i)?.notes.length ?? 0), [midi, tracks])
}
const PIANO_ALONE_NOTE = () => t`Simple piano and Melody on top are arranged from other instruments, for a song with a band or many tracks. This song is piano alone, so its lesson is its own piano part.`

function useVersions(): VersionPick {
  const midi = useStore(s => s.midi)
  const [kinds, setKinds] = useState<VersionPick>({})
  useEffect(() => {
    let stale = false
    setKinds({})
    void readVersions(() => stale).then(k => { if (k) setKinds(k) })
    return () => { stale = true }
  }, [midi])
  return kinds
}

/** After a split: two hands to check go straight on to the places, in the
 *  strip over the roll; anything else says why, never folds away into nothing
 *  (17. 12.: a split that came out messy left the arranger blank) */
function afterSplit(): true | string {
  const st = currentSongPractice()
  if (st?.state === 'check' || st?.state === 'ready') { useStore.getState().setLessonArranger({ folded: true }); return true }
  return t`The piano is split, but its notes are still doubled or too fast for two hands. Go back to the piano part and leave out another track, or make a Simple piano arrangement.`
}

// ── The piano part ───────────────────────────────────────────────────────────
function PianoPartStep(p: ArrangerProps & Chopped & { why: 'pianos' | 'no-piano' | 'messy' | 'chopped'; busy: string | null; run: Run; rebuild: Rebuild }) {
  const check = p.check!
  const midi = useStore(s => s.midi)
  const tracks = useStore(s => s.tracks)
  const names = usePanelNames()
  const kinds = useVersions()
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
  const [chosen, setStaged] = useState<Staged>(initial)
  useEffect(() => setStaged(initial), [initial])
  const staged = useMemo((): Staged => ({ ...chosen, asWritten: p.asWritten }), [chosen, p.asWritten])

  // read again with the choices, a moment after the last one (a song with many tracks takes a little while)
  const [live, setLive] = useState<{ check: SongCheck | null; st: ReturnType<typeof currentSongPractice> }>({ check, st: currentSongPractice() })
  useEffect(() => {
    const id = setTimeout(() => setLive({ check: currentSongCheck(staged), st: currentSongPractice(staged) }), 150)
    return () => clearTimeout(id)
  }, [staged, midi])
  const pretendChopped = useArrangerPretend(s => s.pretend === 'chopped')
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
  const messy = ((p.asWritten && live.check) || check).problems.filter(x => x.kind === 'stacked' || x.kind === 'too-fast')
  const guitarPro = check.problems.find(x => x.kind === 'guitar-pro')
  const joins = check.suggestions.filter(s => s.kind === 'join')
  const leaveOuts = check.suggestions.filter(s => s.kind === 'leave-out')
  const merging = check.suggestions.some(s => s.kind === 'merge')

  // Arrange for piano: what it's made from, read from the arranger itself
  const [mode, setMode] = useState<ArrangeMode>('easier')
  const [roles, setRoles] = useState<Record<number, PartRole>>({})
  const [picking, setPicking] = useState<'chords' | 'bass' | 'tune' | null>(null)
  const leaveOut = Object.entries(staged.role).filter(([, r]) => r === 'out').map(([i]) => +i)
  const made = useMemo(() => {
    const raw = ((midi as any)?._unmovedRaw ?? (midi as any)?._raw) as ArrayBuffer | undefined
    if (!noPiano || !raw) return null
    try {
      const r = arrangeBytes(raw, { mode, programs: staged.program, leaveOut, roles, asWritten: p.asWritten })
      return { ...madeFrom(r.arrangement), chopped: r.chopped.length > 0 }
    } catch { return null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noPiano, midi, mode, staged, roles])
  const pick = (job: 'chords' | 'bass' | 'tune', track: number, on: boolean) => {
    const role: PartRole = job === 'tune' ? 'melody' : job
    setRoles(r => ({ ...r, [track]: on ? role : 'colour' }))
  }

  // Next: one new version. More piano parts than two hands, or two parts
  // doubling each other (the same key struck twice at once), become one piano,
  // the doubled notes made one; then the piano is split into the hands. Never a
  // button that does nothing (17. 12.: four pianos, Next did nothing).
  const chopped = noPiano ? !!made?.chopped : pretendChopped || !!(live.check ?? check).chopped?.length
  const next = () => p.run('next', async () => {
    // kept tracks two hands can't play together: said here, nothing saved
    // (17. 12.: keeping both made a split no hand could play, and the hands
    // step offered Split again, round in circles)
    const reading = currentSongCheck(staged)
    const tooMuch = reading?.suggestions.find(s => s.kind === 'leave-out' && s.why === 'too-much')
    if (tooMuch && tooMuch.kind === 'leave-out') {
      const name = trackLabel(useStore.getState().tracks.find(x => x.index === tooMuch.track)) ?? ''
      return t`Two hands can't play all of these tracks together. Leave out ${name} (or another track) and press Next again.`
    }
    // one track kept that is only one hand's notes: no lesson for two hands in
    // it, said before anything is saved (17. 12.: the file's right hand alone)
    const kept = reading?.pianos ?? []
    if (kept.length === 1) {
      const s = useStore.getState()
      const hand = oneHandOnly(s.midi?.tracks.find(x => x.index === kept[0])?.notes ?? [], { rhMaxFingers: s.rhMaxFingers, lhMaxFingers: s.lhMaxFingers })
      const name = trackLabel(s.tracks.find(x => x.index === kept[0])) ?? ''
      if (hand === 'R') return t`${name} is only the right hand's notes, so there's no left hand to split from it. Keep the track with the low notes too, and press Next again.`
      if (hand === 'L') return t`${name} is only the left hand's notes, so there's no right hand to split from it. Keep the track with the high notes too, and press Next again.`
    }
    const before = currentSongPractice(staged)
    const joining = !p.asWritten && !!reading?.chopped?.length
    // hands Orfeo guessed from chopped notes, not approved yet: one held note's
    // pieces can sit in both hands, so it's one piano again and split anew
    const guessedChopped = joining && before?.state === 'check' && before.split
    const merge = guessedChopped || (before?.state === 'cant' && before.reason !== 'no-piano' && before.pianos >= 2)
    const changed = merge || joining || Object.keys(staged.program).length > 0 || Object.values(staged.role).some(r => r !== 'piano')
    if (changed && !(await p.savePart(staged, merge))) return false
    const now = currentSongPractice()
    if (now?.state === 'prepare') {
      const ok = await splitPianoNow(now.tracks[0], { keepVersion: changed, asWritten: p.asWritten })
      // never "nothing was changed" when the piano part was just saved
      if (!ok && changed) return t`The piano part is saved as a new version, but it couldn't be split into two hands. Press Split into two hands to try again.`
      return ok && afterSplit()
    }
    // the two hands to check: straight on to the places, as after a split
    if (now?.state === 'check') return afterSplit()
    if (now && (now.state === 'ready' || now.state === 'one-hand')) return true
    if (now?.state === 'cant' && now.reason === 'no-piano') return true   // the screen offers Arrange for piano
    if (now?.state === 'cant' && now.reason === 'messy') return t`Even as one piano, these notes are doubled or too fast for two hands. Leave out another track, or make a Simple piano arrangement.`
    return t`Two hands can't play all of these together. Leave out another track and press Next again.`
  })
  const arrangeNow = () => p.rebuild(mode, { programs: staged.program, leaveOut, roles, asWritten: p.asWritten })

  const jobs: { job: 'chords' | 'bass' | 'tune'; label: string; ids: number[] }[] = made ? [
    { job: 'chords', label: t`Chords`, ids: made.chords }, { job: 'bass', label: t`Bass`, ids: made.bass },
    ...(mode === 'tune' ? [{ job: 'tune' as const, label: t`Melody`, ids: made.tune }] : []),
  ] : []
  const sources = tracks.filter(tr => !tr.isDrum && !leaveOut.includes(tr.index) && (midi?.tracks.find(x => x.index === tr.index)?.notes.length ?? 0) > 0)


  const narrow = wrong.length > 0 || keysToPiano.length > 0   // two columns: the sounds to fix, then the tracks
  const intro = merging
    ? t`Orfeo reads these ${pianos.length} tracks as one piano part. Next merges them into one piano (notes two tracks play together become one) and splits it into your two hands. Leave out any track that isn't part of it.`
    : leaveOuts.length
      ? t`Orfeo suggests leaving out the tracks marked below, with its reason under each. Change any of them; Next merges the rest into one piano and splits it into your two hands.`
      : t`Choose which tracks are the piano part. Next merges them into one piano and splits it into your two hands.`

  return (
    <>
      <Body>
        <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr) minmax(0,1fr)' : 'minmax(0,1fr)', gap: 20 }}>
          {narrow && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={cardTitle}>{wrong.length + keysToPiano.length === 1 ? t`1 track plays the wrong sound` : t`${wrong.length + keysToPiano.length} tracks play the wrong sound`}</div>
              {/* why, for each kind there is (17. 12.: a harpsichord was said to have "no instrument of its own") */}
              {wrong.length > 0 && <div style={cardText}>{wrong.length === 1
                ? t`It has no instrument of its own, so it plays as a piano. Its name, and its notes, say what it really is.`
                : t`They have no instrument of their own, so they play as a piano. Their names, and their notes, say what they really are.`}</div>}
              {keysToPiano.length > 0 && <div style={cardText}>{t`A harpsichord or a clavinet is a keyboard, but not a piano lesson as it is. With the piano sound it can be the lesson.`}</div>}
              {wrong.map(w => (
                <label key={w.track} data-no-drag="true" style={{ ...tile, display: 'grid', gridTemplateColumns: '20px minmax(0,1fr) minmax(0,1fr)', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                  <input type="checkbox" checked={staged.program[w.track] !== undefined} onChange={e => setProgram(w.track, e.target.checked ? w.program : undefined)} style={{ accentColor: 'var(--accent-amber-strong)' }} />
                  <TrackName index={w.track} />
                  <span style={{ ...cardText, color: 'var(--text-amber)' }}>{t`piano → ${soundName(w.program)}`}</span>
                </label>
              ))}
              {keysToPiano.map(k => (
                <label key={k.track} data-no-drag="true" style={{ ...tile, display: 'grid', gridTemplateColumns: '20px minmax(0,1fr) minmax(0,1fr)', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                  <input type="checkbox" checked={staged.program[k.track] === 0} onChange={e => setProgram(k.track, e.target.checked ? 0 : undefined)} style={{ accentColor: 'var(--accent-amber-strong)' }} />
                  <TrackName index={k.track} />
                  <span style={{ ...cardText, color: 'var(--text-amber)' }}>{k.keys === 'harpsichord' ? t`harpsichord → piano` : t`clavinet → piano`}</span>
                </label>
              ))}
              <div style={cardNote}>{t`Untick a track if it really is a piano. The new sounds play once you press the button below.`}</div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, ...(narrow ? { borderLeft: '1px solid var(--border)', paddingLeft: 20 } : {}) }}>
            {noPiano ? (
              <>
                {(wrong.length > 0) && <div style={cardText}>{t`With those fixed, this song has no piano part.`}</div>}
                <div style={cardTitle}>{t`Arrange the song for piano`}</div>
                <div style={cardText}>{t`This song wasn't written for piano and has no piano track, so Orfeo can write a piano part for both hands from the band's instruments. The band keeps playing along with you.`}{candidates.length === 0 && sources.length > 0 && <> {t`If one of the band's tracks really is a piano part, there's no need to arrange: give that track a piano sound in the Tracks view instead.`}</>}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 14, margin: '8px 0 4px' }}>
                  {([
                    ['easier', t`Simple piano arrangement`, t`The left hand plays the bass line, the right hand the chords. A plain, steady accompaniment, and the easier one to play.`],
                    ['tune', t`Arrangement with the melody on top`, t`The right hand plays the melody over the chords, the left hand the bass. Sounds closest to the song, and takes a little more practice.`],
                  ] as const).map(([m, name, sub]) => (
                    <label key={m} data-no-drag="true" style={{ display: 'flex', flexDirection: 'column', gap: 6, border: `1px solid ${mode === m ? 'var(--accent-amber-strong)' : 'var(--border)'}`, background: mode === m ? 'var(--accent-amber-subtle)' : 'transparent', borderRadius: 4, padding: '11px 13px', cursor: 'pointer' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8, ...optionHead }}>
                        <input type="radio" name="arrange-mode" checked={mode === m} onChange={() => setMode(m)} style={{ accentColor: 'var(--accent-amber-strong)' }} />{name}
                      </span>
                      <span style={cardText}>{sub}</span>
                    </label>
                  ))}
                </div>
                {chopped && <ChoppedOffer asWritten={p.asWritten} setAsWritten={p.setAsWritten} />}
                <div style={cardNote}>{t`It isn't one or the other: you make one arrangement now, and you can make the other any time later from the last step, Ready › Versions of this song. Both are kept.`}</div>
                {made && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span style={{ ...cardSection, marginTop: 18 }}>{t`Tracks the piano part is made from`}</span>
                    {jobs.map(j => (
                      <div key={j.job} style={{ ...tile, display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '80px minmax(0,1fr) 60px', gap: 10, alignItems: 'center' }}>
                          <span style={{ ...cardText, fontWeight: 700, color: 'var(--text-amber)' }}>{j.label}</span>
                          <span style={cardText}>{j.ids.length ? j.ids.map(names.panel).join(', ') : t`none`}</span>
                          <button data-no-drag="true" style={{ background: 'none', border: 'none', color: 'var(--text-amber)', fontSize: 13, cursor: 'pointer', justifySelf: 'end' }} onClick={() => setPicking(picking === j.job ? null : j.job)}>{picking === j.job ? t`done` : t`change`}</button>
                        </div>
                        {picking === j.job && (
                          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 5 }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '18px minmax(0,1fr) minmax(0,1fr)', gap: 10, alignItems: 'center' }}>
                              <span />
                              <span style={{ ...cardSection, marginTop: 0, fontSize: 11 }}>{t`In the Tracks panel`}</span>
                              <span style={{ ...cardSection, marginTop: 0, fontSize: 11, color: 'var(--text-muted)' }}>{t`Name in the file`}</span>
                            </div>
                            {sources.map(tr => (
                              <label key={tr.index} data-no-drag="true" style={{ display: 'grid', gridTemplateColumns: '18px minmax(0,1fr) minmax(0,1fr)', gap: 10, alignItems: 'center', cursor: 'pointer' }}>
                                <input type="checkbox" checked={j.ids.includes(tr.index)} onChange={e => pick(j.job, tr.index, e.target.checked)} style={{ accentColor: 'var(--accent-amber-strong)' }} />
                                <span style={{ ...cardText, fontSize: 13 }}>{names.panel(tr.index)}</span>
                                <span style={{ ...cardText, fontSize: 13, color: 'var(--text-dim)' }}>{names.file(tr.index)}</span>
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
                <div style={cardTitle}>{p.why === 'messy' ? t`The piano's notes need cleaning up` : t`Which tracks are the piano?`}</div>
                <div style={cardText}>{intro}</div>
                {chopped && <ChoppedOffer asWritten={p.asWritten} setAsWritten={p.setAsWritten} />}
                {candidates.map(tr => {
                  const role: Role = staged.role[tr.index] ?? 'piano'
                  const why = leaveOuts.find(s => s.track === tr.index)
                  return (
                    <div key={tr.index} style={{ ...tile, display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {/* beside the sounds to fix there's half the window: the picture goes under the name */}
                      <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr) auto' : `minmax(0,1fr) ${NOTE_LINES_W}px auto`, columnGap: 14, rowGap: 6, alignItems: 'center' }}>
                        <TrackName index={tr.index} />
                        <div style={narrow ? { gridColumn: '1 / -1', gridRow: 2, minWidth: 0, overflow: 'hidden' } : undefined}><WhereItPlays index={tr.index} /></div>
                        <span style={{ display: 'flex', gap: 5 }}>
                          {(['piano', 'out'] as const).map(r => (
                            <button key={r} data-no-drag="true" onClick={() => setRole(tr.index, r)}
                              style={{ ...btnPlain, padding: '3px 10px', fontSize: 12, ...(role === r ? { border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: 'var(--text-amber)', fontWeight: 700 } : {}) }}>
                              {r === 'piano' ? t`Piano part` : t`Leave out`}
                            </button>
                          ))}
                        </span>
                      </div>
                      {why && <span style={cardNote}>{suggestionText(why, names.panel)}</span>}
                    </div>
                  )
                })}
                {organs.length > 0 && <div style={cardNote}>{organs.length === 1 ? t`${names.panel(organs[0].index)} is an organ: it can be the lesson, or leave it out.` : t`${organs.map(o => names.panel(o.index)).join(', ')} are organs: they can be the lesson, or leave them out.`}</div>}
                {joins.map((j, i) => <div key={i} style={cardNote}>{suggestionText(j, names.panel)} {t`(Do this in the Tracks view.)`}</div>)}
                {messy.map((m, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ flex: 1, ...cardText }}>{problemText(m)} {t`Next makes the tracks one piano, which plays each doubled note once; if that's not enough:`}</span>
                    <button data-no-drag="true" style={btnSmall} onClick={() => p.rebuild('easier', { asWritten: p.asWritten })}>{p.busy === 'easier' ? t`Arranging…` : t`Simple piano arrangement`}</button>
                  </div>
                ))}
                {guitarPro && <div style={cardNote}>{problemText(guitarPro)}</div>}
                {/* the tracks you keep, as you chose them (17. 12.: it counted Orfeo's suggestion instead) */}
                {(() => { const kept = candidates.filter(tr => staged.role[tr.index] !== 'out').length
                  return kept > 0 && <div style={cardNote}>{kept === 1 ? t`The piano part: 1 track.` : t`The piano part: ${kept} tracks, played as one piano.`}</div> })()}
              </>
            )}
          </div>
        </div>
      </Body>
      <Footer note={noPiano
        ? t`The sounds fixed and the piano part arranged, saved as one new version. The song as it came stays as it is.`
        : t`Saved as one new version, split into two hands. The song as it came stays as it is.`}>
        {noPiano
          ? <button data-no-drag="true" style={off(btnMain, !!p.busy || !made)} disabled={!!p.busy || !made} onClick={() => void arrangeNow()}>{p.busy === mode ? t`Arranging…` : t`Arrange for piano →`}</button>
          : <button data-no-drag="true" style={off(btnMain, !!p.busy || pianos.length === 0)} disabled={!!p.busy || pianos.length === 0} onClick={() => void next()}>{p.busy === 'next' ? t`Saving…` : t`Next: the hands →`}</button>}
      </Footer>
    </>
  )
}

// ── The song as it came, already arranged: play or practise a version ──────
// (17. 12., the user: arranging the same version again makes the same notes)
function MadeAlready(p: ArrangerProps & { kinds: VersionPick; noPiano: boolean; busy: string | null; rebuild: Rebuild; onMakeWritten: () => void }) {
  const [opening, setOpening] = useState(false)
  const alone = usePianoAlone()
  const open = async (path: string, then: 'play' | 'practise') => {
    if (opening) return
    setOpening(true)
    try { await openSongByPath(path) } finally { setOpening(false) }
    if (then === 'practise') p.onStart()
    else useStore.getState().setMidiEditorOpen(false)
  }
  const versions: { kind: VersionKind; label: string; sub: string }[] = [
    // the song's own piano part as a lesson: only a song that has one
    ...(p.noPiano ? [] : [{ kind: 'written' as const, label: t`Original arrangement`, sub: t`The song's own piano part, split into your two hands.` }]),
    { kind: 'easier', label: t`Simple piano arrangement`, sub: t`The left hand plays the bass line, the right hand the chords.` },
    { kind: 'tune', label: t`Arrangement with the melody on top`, sub: t`The right hand plays the melody over the chords, the left hand the bass.` },
  ]
  return (
    <>
      <Body>
        <div style={cardTitle}>{t`This song already has a piano lesson`}</div>
        <div style={cardText}>{p.noPiano
          ? t`This is the song as it came, with no piano part. Orfeo has already arranged it for piano: practise that version, or play it in the Playback Editor. Arranging it again would make the same notes.`
          : t`This is the song as it came. A piano lesson of it is already made: practise it, or play it in the Playback Editor, instead of making it again.`}</div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${versions.length}, minmax(0,1fr))`, gap: 14, marginTop: 6 }}>
          {versions.map(v => {
            const file = p.kinds[v.kind]
            return (
              <div key={v.kind} style={{ ...tile, display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px' }}>
                <span style={optionHead}>{v.label}</span>
                <span style={cardNote}>{v.sub}</span>
                {file ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8, marginTop: 'auto', paddingTop: 4 }}>
                    <button data-no-drag="true" style={off(btnSmall, opening)} disabled={opening} onClick={() => void open(file.path, 'practise')}><Piano size={14} />{file.ready ? t`Practise` : t`Finish it`}</button>
                    <button data-no-drag="true" style={off(btnPlain, opening)} disabled={opening} onClick={() => void open(file.path, 'play')}><Play size={13} />{t`Play`}</button>
                  </div>
                ) : (
                  <button data-no-drag="true" style={{ ...off(btnSmall, !!p.busy || (alone && v.kind !== 'written')), alignSelf: 'flex-start', marginTop: 'auto' }} disabled={!!p.busy || (alone && v.kind !== 'written')} onClick={() => v.kind === 'written' ? p.onMakeWritten() : void p.rebuild(v.kind)}>
                    <Wand2 size={13} />{p.busy === v.kind ? t`Arranging…` : t`Make it`}
                  </button>
                )}
              </div>
            )
          })}
        </div>
        {alone && (!p.kinds.easier || !p.kinds.tune) && <div style={cardNote}>{PIANO_ALONE_NOTE()}</div>}
        {!!p.check?.chopped?.length && <div style={cardNote}>{t`The long notes in this file are chopped into rows of very short ones. Any version you make here joins them into held notes.`}</div>}
      </Body>
      <Footer note={t`The song as it came stays as it is.`}>
        <button data-no-drag="true" style={btnPlain} onClick={() => useStore.getState().setMidiEditorOpen(false)}>{t`Play the original`}</button>
      </Footer>
    </>
  )
}

// ── The hands ────────────────────────────────────────────────────────────────
// Split first; then the places Orfeo isn't sure of are listened to in the strip
// over the roll (ListenBar.tsx). This window only shows when you come back to
// it from the strip (17. 12.: no list of places covering the roll).
function HandsStep(p: ArrangerProps & Chopped & { flow: number[]; busy: string | null; run: Run; rebuild: Rebuild }) {
  const midi = useStore(s => s.midi)
  const list = useSongPlaces()
  const st = currentSongPractice()
  const hands = st && (st.state === 'check' || st.state === 'ready') ? { left: st.left, right: st.right } : null
  const unplayable = p.check?.problems.find(x => x.kind === 'unplayable')
  const duration = midi?.duration ?? 0
  // the hands as the split will make them: chopped notes joined, then read again
  const toSplit = st?.state === 'prepare' ? st.tracks.join() : ''
  const splitPreview = useMemo(() => {
    const parts = toSplit ? toSplit.split(',').map(i => midi?.tracks.find(x => x.index === +i)?.notes ?? []) : []
    if (p.asWritten || !parts.some(ns => heldNotes(ns))) return parts.flat()
    const held = parts.flatMap(ns => (heldNotes(ns) ?? ns).map(n => ({ ...n })))
    const s = useStore.getState()
    guessHands(held, { rhMaxFingers: s.rhMaxFingers, lhMaxFingers: s.lhMaxFingers })
    return held
  }, [midi, toSplit, p.asWritten])

  if (!hands) {
    const track = st?.state === 'prepare' ? st.tracks[0] : null
    const set = st?.state === 'prepare' ? st.tracks : []
    const chopped = !!p.check?.chopped?.length
    const split = () => p.run('split', async () => {
      const ok = await splitPianoNow(track!, { asWritten: p.asWritten })
      return ok && afterSplit()
    })
    return (
      <>
        <Body>
          <div style={cardTitle}>{t`Split the piano into two hands`}</div>
          <div style={cardText}>{set.length > 1
            ? t`The piano comes as two parts that aren't the two hands. Orfeo reads them as one piano and gives each note to a hand: the left hand blue, the right hand pink. Below is its reading, along the whole song.`
            : t`The piano is one track with both hands in it. Orfeo gives each note to a hand: the left hand blue, the right hand pink. Below is its reading, along the whole song.`}</div>
          {chopped && <ChoppedOffer asWritten={p.asWritten} setAsWritten={p.setAsWritten} />}
          <div style={{ marginTop: 6 }}><HandLines notes={splitPreview} duration={duration} /></div>
          <div style={cardNote}>{t`After the split you listen to the places Orfeo isn't sure of, one by one, in a small strip over the piano roll.`}</div>
        </Body>
        <Footer note={t`Saved as a new version. The song as it came stays as it is.`}>
          <button data-no-drag="true" style={off(btnMain, !!p.busy || track === null)} disabled={!!p.busy || track === null} onClick={() => void split()}>{p.busy === 'split' ? t`Splitting…` : t`Split into two hands`}</button>
        </Footer>
      </>
    )
  }

  const places = (list?.places ?? []).filter(x => !x.done)
  const total = list?.places.length ?? 0
  const done = total - places.length
  const notes = [hands.left, hands.right].flatMap(i => midi?.tracks.find(x => x.index === i)?.notes ?? [])
  return (
    <>
      <Body>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', alignItems: 'baseline', gap: 12 }}>
          <div style={cardTitle}>{t`Listen to the places Orfeo isn't sure of`}</div>
          {total > 0 && <span style={cardNote}>{t`${done} of ${total} done`}</span>}
        </div>
        <div style={cardText}>{t`Orfeo split the piano into your two hands, the left hand blue, the right hand pink. In ${places.length === 1 ? t`1 place` : t`${places.length} places`} it isn't sure: listen to each in the strip over the piano roll. `}<b>{t`The hands are right`}</b>{t` moves on to the next place; `}<b>{t`Fix notes`}</b>{t` opens the note editor on that place.`}</div>
        <div style={{ marginTop: 6 }}><HandLines notes={notes} duration={duration} places={places} current={list ? places.indexOf(list.places[list.at]) : -1} /></div>
        {unplayable && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ flex: 1, ...cardText }}>{problemText(unplayable)}</span>
            <button data-no-drag="true" style={btnSmall} onClick={() => void p.rebuild('easier')}>{p.busy === 'easier' ? t`Arranging…` : t`Simple piano arrangement`}</button>
          </div>
        )}
      </Body>
      <Footer note={t`Saying they're right changes nothing in the song. When every place is done, you can approve the hands, or listen to the whole song first (step ${stepNumber(p.flow, 3)}).`}>
        <button data-no-drag="true" style={btnMain} onClick={() => useStore.getState().setLessonArranger({ folded: true })}>{t`Listen place by place`}</button>
      </Footer>
    </>
  )
}

// ── Listen ───────────────────────────────────────────────────────────────────
// The window says what to do; the listening happens in the strip over the roll
// (ListenBar.tsx › ListenThroughBar), where Approve appears at 90 % heard
function ListenStep(p: ArrangerProps & { busy: string | null; run: Run; hands: { left: number; right: number } }) {
  const midi: any = useStore(s => s.midi)
  useListenThrough(s => s.reached)
  const end = songListenEnd()
  const reached = reachedNow()
  const checked = allChecked(useSongPlaces())
  const heard = checked || heardThrough(reached, end)
  const share = checked ? 100 : Math.round(heardShare(reached, end) * 100)
  const notes = [p.hands.left, p.hands.right].flatMap(i => midi?.tracks.find((x: any) => x.index === i)?.notes ?? [])
  return (
    <>
      <Body>
        <div style={cardTitle}>{checked ? t`Every place is checked` : t`Listen to the lesson once`}</div>
        <div style={cardText}>{midi?._arranged
          ? t`Orfeo arranged this piano part and chose a hand for every note. Listen to it once, or scroll through it, and watch which hand plays what.`
          : checked ? t`You've said yes to every place Orfeo wasn't sure of. Approve the hands now, or listen to the whole song first and watch which hand plays what.`
          : t`Nothing is left to check place by place. Now listen to the whole song once, or scroll through it, and watch which hand plays what.`}</div>
        <div style={{ marginTop: 6 }}><HandLines notes={notes} duration={midi?.duration ?? 0} /></div>
        <div style={cardNote}>{checked ? t`While you listen, the arranger folds into a small strip over the piano roll, with Approve the hands in it.` : t`While you listen, the arranger folds into a small strip over the piano roll. Approve the hands appears there once you've heard 90 % of the song.`}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ width: 180, height: 5, borderRadius: 2, background: 'var(--bg-tile)', overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: `${share}%`, background: 'var(--accent-amber-strong)' }} />
          </span>
          <span style={cardText}>{checked ? t`100 % checked` : t`${share} % heard`}</span>
        </div>
      </Body>
      <Footer note={t`Listening changes nothing in the song. Approve saves the hands into this version, and it becomes a lesson.`}>
        <button data-no-drag="true" style={heard ? btnSecond : btnMain} onClick={startListening}>{reached > 0.5 && !heard ? t`▶ Listen on` : t`▶ Listen through`}</button>
        {heard && (
          <button data-no-drag="true" style={off({ ...btnMain, ...btnLit }, !!p.busy)} disabled={!!p.busy}
            onClick={() => void p.run('approve', () => approveArrangerHands(p.hands.left, p.hands.right))}>{p.busy === 'approve' ? t`Saving…` : t`Approve the hands`}</button>
        )}
      </Footer>
    </>
  )
}

// ── Ready ────────────────────────────────────────────────────────────────────
// What used to be the floating "A lesson now" card lives here (16. 12.): the
// warning that the hands are Orfeo's best guess, how to fix one, the song's
// versions, then Start practising / Edit the lesson below them (17. 12.),
// and what practice mode can do.
function ReadyStep(p: ArrangerProps & { busy: string | null; run: Run; rebuild: Rebuild; onCheckAgain: () => void }) {
  const midi: any = useStore(s => s.midi)
  const song = String(midi?.fileName ?? '').replace(/\.(mid|midi|kar)$/i, '').replace(/_ORFEO_(v\d+|IMPORTED)$/i, '')
  const arranged: ArrangeMode | undefined = midi?._arranged?.mode
  const timing = p.timing
  const meter = p.check?.problems.find(x => x.kind === 'meter') as Extract<Problem, { kind: 'meter' }> | undefined
  const current: VersionKind = arranged ?? 'written'
  // the song's versions on disk, so one already made opens instead of being made again
  const kinds = useVersions()
  const alone = usePianoAlone()
  const [opening, setOpening] = useState(false)
  const openIt = async (path: string) => {
    if (opening) return
    setOpening(true)
    const from = useStore.getState().lessonArranger.from
    try { await openSongByPath(path) } finally { setOpening(false) }
    openLessonArranger(from, { keepFlow: true })
  }
  const versions: { kind: VersionKind; label: string; sub: string }[] = [
    { kind: 'written', label: t`Original arrangement`, sub: kinds.written?.noPiano ? t`As the file came, no piano part.` : t`As the file came.` },
    { kind: 'easier', label: t`Simple piano arrangement`, sub: t`Bass line and chords.` },
    { kind: 'tune', label: t`Arrangement with the melody on top`, sub: t`The melody over the chords.` },
  ]
  const can = [
    t`Practise one hand at a time, or both together (Hands).`,
    t`Let the song wait for you at every note (Wait).`,
    t`Slow it down, and let it speed up as you get it right.`,
    t`Loop a few bars and repeat them.`,
    t`Read it as a score, with suggested fingering (View).`,
    t`Listen back to what you played, note by note.`,
    t`See your progress bar by bar; every run is kept under Session.`,
    ...(alone && !kinds.easier && !kinds.tune ? [] : [t`Switch between this song's versions while you practise.`]),
  ]
  const chopped = !!p.check?.chopped?.length
  const before = !!(timing?.tempo || timing?.silentSec || meter || chopped)
  return (
    <>
      <Body>
        <div style={cardTitle}>{t`${song} is now a piano lesson you can practise!`}</div>
        <div style={{ ...tile, borderLeft: '2px solid var(--accent-amber-strong)', display: 'flex', flexDirection: 'column', gap: 6, padding: '11px 14px' }}>
          <div style={cardText}>{t`Orfeo split the notes between the hands as well as it could, but it can't be sure every note is in the right hand. Some notes may need moving to the other hand, and checking that is up to you.`}</div>
          <div style={cardNote}><b>{t`How:`}</b>{t` in practice mode, click the magic wand at the top (Edit the lesson). The Note & Lesson editor opens with both hands in colour. Select the notes in the wrong hand, right-click and choose Assign to Left Hand or Assign to Right Hand, then Save the lesson.`}</div>
        </div>

        <span style={cardSection}>{t`Versions of this song`}</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 10 }}>
          {versions.map(v => {
            const file = kinds[v.kind]
            const busyHere = p.busy === v.kind
            return (
              <div key={v.kind} style={{ ...tile, display: 'flex', flexDirection: 'column', gap: 6, ...(v.kind === current ? { outline: '1px solid var(--accent-amber-strong)' } : {}) }}>
                {/* white, so the buttons and the open version's frame are what's amber (19. 12.) */}
                <span style={{ ...optionHead, color: 'var(--text-bright)' }}>{v.label}</span>
                <span style={cardNote}>{v.sub}</span>
                {v.kind === current
                  ? <span style={{ ...cardText, color: 'var(--status-success)' }}>{t`Open now, a lesson.`}</span>
                  : file
                    ? <button data-no-drag="true" style={{ ...btnSmall, alignSelf: 'flex-start' }} disabled={opening || !!p.busy} onClick={() => void openIt(file.path)}>
                        {file.ready || v.kind === 'written' ? t`Open it` : t`Open it (not a lesson yet)`}
                      </button>
                    : v.kind === 'written'
                      ? <span style={cardNote}>{t`File info › Open the original`}</span>
                      : <button data-no-drag="true" style={{ ...off(btnSmall, !!p.busy || alone), alignSelf: 'flex-start' }} disabled={!!p.busy || alone} onClick={() => void p.rebuild(v.kind as ArrangeMode)}>
                          <Wand2 size={13} />{busyHere ? t`Arranging…` : t`Make it`}
                        </button>}
              </div>
            )
          })}
        </div>
        {alone && (!kinds.easier || !kinds.tune) && <div style={cardNote}>{PIANO_ALONE_NOTE()}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 200px)', gap: 10, marginTop: 8 }}>
          <button data-no-drag="true" style={{ ...btnMain, ...btnLit }} onClick={p.onStart}><Piano size={15} />{t`Start practising`}</button>
          {p.onEditLesson && (
            <Tooltip title={t`Edit the lesson`} description={t`Change notes, hands, fingering, tempo and key.`} wrapperStyle={{ display: 'grid' }}>
              <button data-no-drag="true" style={btnMain} onClick={p.onEditLesson}><WandSparkles size={14} />{t`Edit the lesson`}</button>
            </Tooltip>
          )}
        </div>

        <span style={{ ...cardSection, marginTop: 20 }}>{t`In practice mode you can`}</span>
        <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', columnGap: 28, rowGap: 5, ...cardText }}>
          {can.map((x, i) => <li key={i}>{x}</li>)}
        </ul>

        {before && <span style={cardSection}>{t`Before you practise`}</span>}
        {chopped && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ flex: 1, ...cardText }}>{t`The long notes are chopped into rows of very short ones, faster than any hand can repeat a key.`}</span>
            <button data-no-drag="true" style={off(btnSmall, !!p.busy)} disabled={!!p.busy} onClick={() => void p.run('join', () => p.savePart(NOTHING_STAGED, false))}>{p.busy === 'join' ? t`Joining…` : t`Join them`}</button>
          </div>
        )}
        {timing?.silentSec ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ flex: 1, ...cardText }}>{t`The song starts with ${timing.silentSec} seconds of silence before the music.`}</span>
            <button data-no-drag="true" style={btnSmall} onClick={p.onSkipSilence}>{t`Skip it`}</button>
          </div>
        ) : null}
        {timing?.tempo && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ flex: 1, ...cardText }}>{warningText(timing.tempo)}</span>
            <button data-no-drag="true" style={btnSmall} onClick={p.onTapAlong}>{t`Fix timing`}</button>
          </div>
        )}
        {meter && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ flex: 1, ...cardText }}>{problemText(meter)}</span>
            <button data-no-drag="true" style={btnSmall} onClick={() => p.onFixMeter(meter)}>{t`Use the drums' beat`}</button>
          </div>
        )}
        {/* the good order sits at the bottom, just above the line */}
        <div style={{ flex: 1 }} />
        <div style={cardNote}>{t`A good order for a new song: the right hand alone, then the left, then both together, slowly at first.`}{before ? t` The points above never stop you practising.` : ''}</div>
      </Body>
      <Footer>
        {/* a one-hand lesson has no second hand to check */}
        {currentSongPractice()?.state !== 'one-hand' && <button data-no-drag="true" style={btnPlain} onClick={p.onCheckAgain}>{t`Check the hands again`}</button>}
        <button data-no-drag="true" style={btnLink} onClick={() => useStore.getState().setMidiEditorOpen(false)}>{t`Later`}</button>
      </Footer>
    </>
  )
}
