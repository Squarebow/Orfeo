import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Piano, Spotlight, Hand, History, FoldVertical, Hourglass, Ear, EarOff, Check, Layers, Columns3, SixteenthNotes, SquareAxisHorizontal, type LucideIcon } from 'lucide-react'
import { closeTutor, openTutor, useTutor } from '../../practice/tutorSession'
import { useStore } from '../../store'
import { useMidiSettings } from '../../store/midiSettings'
import { detectChord, localizeChord } from '../../utils/chordDetection'
import { getNoteName } from '../../utils/noteNames'
import { useToPlay } from '../../practice/practiceLights'
import { chordForKeyboard, type ShownChord } from '../../practice/chordForKeyboard'
import { lockChord } from '../../utils/lockChord'
import { modelName } from '../../utils/midiDeviceNames'
import { t } from '../../utils/i18n'
import Tooltip from '../Tooltip'
import MidiIcon from '../MidiIcon'
import { ContextMenu, ContextMenuItem, ContextMenuDivider, useMenuDismiss } from '../ContextMenu'
import { usePractice, setHearMine, fixHandsFromPractice, type PracticeWay, type PracticeHand, type PracticeView } from '../../practice/practiceMode'
import { levelName, levelMood, levelTip } from '../../practice/levelNames'
import { useSession } from '../../practice/session'
import { RAMP_ROUNDS, RAMP_START, RAMP_STEP } from '../../practice/take'
import { useListen } from '../../practice/listen'
import { useSongVersions, hasVersionSwitch, switchVersion, VERSION_KINDS, type VersionKind } from '../../practice/songVersions'
import { AMBER, barIcon, featLabel, featValue, toolBtn, BarPop, PopItem, popHeading, PopDivider, HandMarks, Reserve, useCompact } from './practiceBar'

// ── Practice mode's footer, between the piano roll and the keyboard ──────────
// Left: how you play (MODE), which hands, and the waiting. Centre: the chord
// to play next and the chord in the keys you hold. Right: the view, the playbar, and the
// keyboard you play on. Each choice opens upwards, all in one panel.

// The name of a set of notes: a chord's name, a single note's name, or nothing
function useChordName(notes: number[] | Set<number>, settle = 0): string {
  const naming = useStore(s => s.noteNaming)
  const accidentals = useStore(s => s.accidentals)
  const style = useStore(s => s.chordNamingStyle)
  const [name, setName] = useState('')
  const key = [...notes].sort((a, b) => a - b).join()
  useEffect(() => {
    const id = setTimeout(() => {
      const list = key ? key.split(',').map(Number) : []
      const nn = naming === 'sargam' || naming === 'hidden' ? 'english' : naming
      if (!list.length) { setName(''); return }
      const raw = list.length >= 2 ? detectChord(new Set(list)) : null
      setName(raw ? (localizeChord(raw, nn, accidentals, style) ?? raw) : getNoteName(list[0], nn, accidentals))
    }, settle)
    return () => clearTimeout(id)
  }, [key, naming, accidentals, style, settle])
  return name
}

// Where you are, in bars (19. 12.: from the header to here, beside the chord)
function BarCount() {
  const total = useStore(s => s.barStarts.length)
  const bar = useStore(s => {
    let lo = 0, hi = s.barStarts.length
    while (lo < hi) { const m = (lo + hi) >> 1; if (s.barStarts[m] <= s.currentTime + 1e-6) lo = m + 1; else hi = m }
    return Math.max(1, lo)
  })
  return (
    <Tooltip title={t`Bar ${bar} of ${total}`} description={t`Where you are in the song, counted in bars.`} placement="top">
      <div data-practice-bar style={{ background: 'var(--bg-tile)', borderRadius: 4, height: 28, boxSizing: 'border-box', padding: '0 9px', display: 'flex', alignItems: 'center', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-base)', lineHeight: 1 }}>
        <span style={{ color: 'var(--topbar-bar-number)', fontWeight: 700, minWidth: `${Math.max(2, String(total).length)}ch`, textAlign: 'right' }}>{bar}</span>
        <span style={{ color: 'var(--topbar-bar-total)' }}>|{total}</span>
      </div>
    </Tooltip>
  )
}

// The centre of the footer: one chord, the one your part plays next (as the
// keys light up) or the one in the keys you're holding. Right-click chooses
// which, and shows the chord on the keyboard to go through its inversions
function Chords() {
  const which = useStore(s => s.footerChord)
  // the song's chord (steady through fast runs), or every note of your part (Settings › Practice)
  const shows = useStore(s => s.toPlayShows)
  const toPlayNotes = useChordName(useToPlay(s => s.notes))
  const songChord = useToPlay(s => s.chord)
  // the song's chords come already named the player's way (as the chord display shows them)
  const toPlay = shows === 'notes' ? toPlayNotes : songChord ?? ''
  // read a moment after the last key change, so a rolled chord doesn't flicker
  const youPlay = useChordName(useStore(s => s.midiHeldKeys), 40)
  const name = which === 'toPlay' ? toPlay : youPlay
  const label = which === 'toPlay' ? t`To play:` : t`You play:`
  const playing = useStore(s => s.playbackState === 'playing')
  const anchor = useRef<HTMLDivElement>(null)
  // the chord as it was when the menu opened (the keys you hold may be let go before you choose)
  const [menu, setMenu] = useState<{ x: number; y: number; chord: ShownChord | null } | null>(null)
  const what = which === 'youPlay' ? t`The chord in the keys you're holding.`
    : shows === 'notes' ? t`What your part plays next.` : t`The song's chord where your next notes are.`
  return (
    <div data-tour="practice-chords" style={{ justifySelf: 'center', display: 'flex', alignItems: 'center', gap: 20 }}>
      <BarCount />
      <Tooltip title={which === 'toPlay' ? t`To play` : t`You play`} placement="top" disabled={!!menu}
        description={what + ' ' + (playing ? t`Pause, then right-click to show it on the keyboard.` : t`Right-click to show it on the keyboard.`)}>
        <div ref={anchor} style={{ display: 'flex', alignItems: 'center', gap: 10, height: 34 }}
          onContextMenu={e => {
            e.preventDefault()
            const r = e.currentTarget.getBoundingClientRect()
            setMenu({ x: r.left, y: r.top - 6, chord: chordForKeyboard(which) })
          }}>
          <Reserve options={[t`To play:`, t`You play:`].map((x, i) => <span key={i} style={featLabel}>{x}</span>)} align="end"><span style={featLabel}>{label}</span></Reserve>
          <span style={{ fontFamily: 'var(--font-ui)', fontSize: 20, fontWeight: 700, color: 'var(--text-active)', minWidth: 96, textAlign: 'left', whiteSpace: 'nowrap' }}>{name || '—'}</span>
        </div>
      </Tooltip>
      {menu && <ChordMenu {...menu} which={which} playing={playing} onClose={() => setMenu(null)} />}
    </div>
  )
}

function ChordMenu({ x, y, chord, which, playing, onClose }: { x: number; y: number; chord: ShownChord | null; which: 'toPlay' | 'youPlay'; playing: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useMenuDismiss(true, ref, onClose)
  const item = (v: 'toPlay' | 'youPlay', label: string) => (
    <ContextMenuItem on={which === v} onClick={() => { useStore.getState().setFooterChord(v); onClose() }}>
      <Check size={11} style={{ visibility: which === v ? 'visible' : 'hidden', flexShrink: 0 }} />
      {label}
    </ContextMenuItem>
  )
  return (
    <ContextMenu ref={ref} x={x} y={y} up minWidth={170} ariaLabel={t`Chord`} className="app-no-drag">
      {item('toPlay', t`To play`)}
      {item('youPlay', t`You play`)}
      <ContextMenuDivider />
      <ContextMenuItem disabled={!chord || playing} onClick={() => { if (chord) lockChord(chord.notes, chord.name, chord.inversion); onClose() }}>
        <Piano size={11} style={{ flexShrink: 0 }} />{t`Show chord on the keyboard`}
      </ContextMenuItem>
    </ContextMenu>
  )
}


export default function PracticeStrip() {
  const playbar = useStore(s => s.practicePlaybar)
  const tutor = useStore(s => s.practiceTutor)
  const tutoring = useTutor(s => s.open)
  const fingerHints = useStore(s => s.fingerHints)
  const { way, hand, waitOn, level, view, onlyHand, ramp, hearMine, trial } = usePractice()
  const streak = useSession(s => s.ramp.streak)
  const set = usePractice.setState
  const [open, setOpen] = useState<'' | 'mode' | 'hands' | 'version' | 'view' | 'midi'>('')
  const refs = { mode: useRef<HTMLButtonElement>(null), hands: useRef<HTMLButtonElement>(null), version: useRef<HTMLButtonElement>(null), view: useRef<HTMLButtonElement>(null), midi: useRef<HTMLButtonElement>(null) }
  const fingersOnKeys = useStore(s => s.practiceFingering) && fingerHints
  const fingersOnScore = useStore(s => s.scoreOptions.fingering) && fingerHints
  const toggle = (n: typeof open) => setOpen(o => (o === n ? '' : n))
  const [leftRef, compact] = useCompact([way, ramp, waitOn, hearMine, onlyHand, hand, trial, streak])
  const close = () => setOpen('')

  // ── The three ways of playing ──
  // "Wait" as it looks in the footer: its hourglass and its name, in amber
  const waitWord = <span style={{ color: AMBER, whiteSpace: 'nowrap' }}><Hourglass size={11} strokeWidth={1.8} style={{ verticalAlign: '-1.5px', marginRight: 3 }} />{t`Wait`}</span>
  const ways: Record<PracticeWay, { name: string; icon: LucideIcon; tip: ReactNode }> = {
    practise: { name: t`Play along`, icon: Piano, tip: <>{t`Play with the song, one hand or both, at any tempo, with or without the metronome. Turn on`} {waitWord} {t`and the song waits for your notes, so you learn at your own pace.`}</> },
    wait: { name: t`Wait for me`, icon: Piano, tip: t`Both hands. The song waits for every note at its own tempo, so you can learn it at your own pace.` },
    perform: { name: t`Spotlight`, icon: Spotlight, tip: t`Both hands. The song keeps going, as on stage. Three levels: Apprentice, Maestro and Virtuoso, from any tempo with a metronome to the song's own tempo with nothing else.` },
  }
  const WayIcon = ways[way].icon
  // ── Hands: in Play along only; the other two ways are both hands ──
  const handName: Record<PracticeHand, string> = { L: t`Left`, R: t`Right`, B: t`Both` }
  const shownHand: PracticeHand = onlyHand ?? (way === 'practise' ? hand : 'B')
  // trying a song as it is: both hands only (the hands are Orfeo's guess)
  const handsChoice = way === 'practise' && !onlyHand && !trial
  // a song Orfeo rebuilt: the hands can be moved apart where they meet (practice/handsApart.ts)
  const rebuilt = useStore(s => !!s.midi?._arranged)
  const apart = useStore(s => s.handsApart)
  const moved = useStore(s => s.midi?._handsApart ?? 0)
  // notes of your part beyond your keyboard's keys (practice/listen.ts)
  const reach = useListen(s => s.reach)
  const octaveIn = useStore(s => s.octaveIn)
  const movedIn = useStore(s => s.midi?._octaveIn ?? 0)
  const naming = useStore(s => s.noteNaming)
  const accidentals = useStore(s => s.accidentals)
  const beyond = reach ? reach.L.below + reach.L.above + reach.R.below + reach.R.above : 0
  const keyName = (m: number) => getNoteName(m, naming === 'sargam' || naming === 'hidden' ? 'english' : naming, accidentals) + (Math.floor(m / 12) - 1)
  const reachLines = !reach ? [] : ([
    [reach.L.below, t`left-hand`, 'below'], [reach.L.above, t`left-hand`, 'above'],
    [reach.R.below, t`right-hand`, 'below'], [reach.R.above, t`right-hand`, 'above'],
  ] as [number, string, 'below' | 'above'][]).filter(([n]) => n > 0).map(([n, hand, where]) =>
    where === 'below'
      ? (n === 1 ? t`1 ${hand} note is below it.` : t`${n} ${hand} notes are below it.`)
      : (n === 1 ? t`1 ${hand} note is above it.` : t`${n} ${hand} notes are above it.`))
  const handsOpens = handsChoice || !!onlyHand || rebuilt || beyond > 0
  // ── Version: the song as written, or rebuilt by Orfeo (practice/songVersions.ts) ──
  const versions = useSongVersions()
  const showVersions = hasVersionSwitch(versions)
  // the Lesson arranger's names, short (16. 12.)
  const versionName: Record<VersionKind, string> = { written: t`Original`, easier: t`Simple piano`, tune: t`Melody on top` }
  const versionTip: Record<VersionKind, string> = {
    written: t`The original arrangement, as the file came.`,
    easier: t`Simple piano arrangement: the left hand plays the bass line, the right hand the chords.`,
    tune: t`Arrangement with the melody on top: the right hand plays the melody over the chords.`,
  }
  const notMade: Record<VersionKind, string> = {
    written: t`The song as written isn't in its folder any more.`,
    easier: t`Not made yet. Leave practice mode, open the Playback Editor and choose Lesson arranger › Simple piano arrangement.`,
    tune: t`Not made yet. Leave practice mode, open the Playback Editor and choose Lesson arranger › Arrangement with the melody on top.`,
  }
  // ── Views ──
  const views: Record<PracticeView, { name: string; icon: LucideIcon; tip: string }> = {
    roll: { name: t`Piano roll`, icon: Columns3, tip: t`The notes fall onto the keyboard.` },
    split: { name: t`Split`, icon: SquareAxisHorizontal, tip: t`The score above, the piano roll below it, half and half.` },
    score: { name: t`Score`, icon: SixteenthNotes, tip: t`The notes written out, a page at a time.` },
  }
  const ViewIcon = views[view].icon
  const [rightRef, compactRight] = useCompact([view, showVersions, versions.current, tutor])
  // ── Keyboards ──
  const allDevices = useMidiSettings(s => s.devices)
  const devices = allDevices.filter(d => d.connected)
  const activeDevice = useMidiSettings(s => s.activeDevice)
  const listenMode = useMidiSettings(s => s.listenMode)
  const selected = useMidiSettings(s => s.selectedDevices)
  const connected = useStore(s => s.midiDeviceConnected)
  const deviceName = useStore(s => s.midiDeviceName)
  const playOn = (key: string | null) => {
    const m = useMidiSettings.getState()
    if (key === null) m.set({ listenMode: 'all' })
    else { m.set({ listenMode: 'selected', selectedDevices: [key] }); useMidiSettings.setState({ activeDevice: key }) }
    close()
  }

  return (
    <div data-practice-strip style={{
      height: 48, flexShrink: 0, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', alignItems: 'center',
      padding: '0 20px', boxSizing: 'border-box', background: 'var(--bg-deep)', borderTop: '1px solid var(--state-hover-bg)',
    }}>
      {/* ── Left: mode, hands, wait ── */}
      <div ref={leftRef} style={{ display: 'flex', alignItems: 'center', gap: compact === 2 ? 8 : compact ? 12 : 18, minWidth: 0 }}>
        <Tooltip title={way === 'perform' ? `${ways[way].name} · ${levelName(level)}` : ways[way].name} body={ways[way].tip} placement="top" disabled={open === 'mode'}>
          <button ref={refs.mode} data-tour="practice-mode" onClick={() => toggle('mode')} style={toolBtn()} aria-label={t`Mode`} aria-expanded={open === 'mode'}>
            <WayIcon {...barIcon} />
            {!compact && <span style={featLabel}>{t`Mode:`}</span>}
            {/* in Spotlight its icon and the level's name: no wider than Play along, so nothing moves */}
            <Reserve options={[ways.practise.name, ...[1, 2, 3].map(levelName)].map((x, i) => <span key={i} style={featValue}>{x}</span>)}>
              <span style={featValue}>{way === 'perform' ? levelName(level) : ways[way].name}</span>
            </Reserve>
          </button>
        </Tooltip>
        {open === 'mode' && (
          <BarPop anchor={refs.mode.current} up width={340} onClose={close} label={t`Mode`}>
            <div style={popHeading}>{t`How you play`}</div>
            {/* two ways: Play along (with Wait, it's what Wait for me was) and Spotlight (its id stays 'perform') */}
            {(['practise', 'perform'] as PracticeWay[]).map(id => {
              const Icon = ways[id].icon
              return <PopItem key={id} on={way === id} disabled={trial && id === 'perform'} onClick={() => { set({ way: id }); if (id !== 'perform') close() }}
                hint={trial && id === 'perform' ? t`Spotlight is for a song that's a lesson: its hands checked and kept as two tracks.` : ways[id].tip}>
                <Icon size={14} color={AMBER} />{ways[id].name}
              </PopItem>
            })}
            {way === 'perform' && (
              <>
                <PopDivider />
                <div style={popHeading}>{t`Level`}</div>
                <LevelRow level={level} onPick={n => { set({ level: n }); close() }} />
              </>
            )}
            {way === 'practise' && (
              <>
                <PopDivider />
                <PopItem on={ramp} onClick={() => set({ ramp: !ramp })}
                  hint={t`Starts at ${RAMP_START} % of the song's tempo and goes up ${RAMP_STEP} % after every ${RAMP_ROUNDS} clean times round the loop (or through the song), up to the song's own tempo.`}>
                  <History size={14} color={AMBER} />
                  <span style={{ flex: 1 }}>{t`Speed up`}</span>
                  <MiniSwitch on={ramp} />
                </PopItem>
              </>
            )}
          </BarPop>
        )}

        <Tooltip title={t`Hands you play`} placement="top" disabled={open === 'hands'}
          description={(trial ? t`Not a lesson yet: both hands, with Orfeo's guess at which hand plays what. A lesson lets you play one hand alone.`
            : onlyHand ? t`The song's piano is for one hand only.`
            : handsChoice ? t`Which hand you play; Orfeo plays the other. Click to choose.`
            : t`${ways[way].name} is always both hands.`) + (beyond > 0 ? '\n' + t`Some notes of your part are beyond your keyboard: click to see them.` : '')}>
          <button ref={refs.hands} data-tour="practice-hands" onClick={() => handsOpens && toggle('hands')} style={toolBtn(!handsOpens)} aria-label={t`Hands`} aria-expanded={open === 'hands'}>
            <Hand {...barIcon} />
            {!compact && <span style={featLabel}>{t`Hands:`}</span>}
            <Reserve options={[handName.L, handName.R, handName.B].map((x, i) => <span key={i} style={featValue}>{x}</span>)}>
              <span style={featValue}>{handName[shownHand]}</span>
            </Reserve>
            <Reserve options={[<HandMarks key="b" hand="B" />]}><HandMarks hand={shownHand} /></Reserve>
            {beyond > 0 && !octaveIn && <span aria-hidden style={{ width: 6, height: 6, borderRadius: '50%', background: AMBER, flex: 'none' }} />}
          </button>
        </Tooltip>
        {open === 'hands' && (
          <BarPop anchor={refs.hands.current} up width={230} onClose={close} label={t`Hands you play`}>
            <div style={popHeading}>{t`Hands you play`}</div>
            {onlyHand ? (
              <>
                <div style={{ padding: '4px 14px 8px', fontSize: 12, lineHeight: 1.4, color: 'var(--text-muted)' }}>
                  {onlyHand === 'L' ? t`The song's piano is for the left hand only.` : t`The song's piano is for the right hand only.`}
                </div>
                <PopItem onClick={() => { close(); fixHandsFromPractice() }} hint={t`If some notes are clearly for the other hand, check the hands in the MIDI Editor; saving then gives each hand its own track.`}>
                  {t`Two hands? Edit`}
                </PopItem>
              </>
            ) : handsChoice ? (['L', 'R', 'B'] as PracticeHand[]).map(h => (
              <PopItem key={h} on={hand === h} onClick={() => { set({ hand: h }); close() }}>
                <HandMarks hand={h} />{h === 'L' ? t`Left hand` : h === 'R' ? t`Right hand` : t`Both hands`}
              </PopItem>
            )) : (
              <div style={{ padding: '4px 14px 8px', fontSize: 12, lineHeight: 1.4, color: 'var(--text-muted)' }}>{t`${ways[way].name} is always both hands.`}</div>
            )}
            {beyond > 0 && reach && (
              <>
                <PopDivider />
                <div style={{ padding: '4px 14px 6px', fontSize: 12, lineHeight: 1.4, color: 'var(--text-muted)' }}>
                  {t`Your keyboard goes from ${keyName(reach.low)} to ${keyName(reach.high)}.`} {reachLines.join(' ')}
                </div>
                <PopItem on={octaveIn} onClick={() => useStore.getState().setOctaveIn(!octaveIn)}
                  hint={t`Those notes move an octave higher or lower, where your keys reach: the falling notes, the sound and the lit keys. Only while you practise; the song itself never changes. Off: Orfeo doesn't wait for them.`}>
                  <Hand size={14} color={AMBER} />
                  <span style={{ flex: 1 }}>{t`Play them an octave in`}</span>
                  <MiniSwitch on={octaveIn} />
                </PopItem>
                {octaveIn && movedIn > 0 && (
                  <div style={{ padding: '0 14px 8px', fontSize: 11, lineHeight: 1.4, color: 'var(--text-dim)' }}>
                    {movedIn === 1 ? t`1 note moved an octave in.` : t`${movedIn} notes moved an octave in.`}
                  </div>
                )}
              </>
            )}
            {rebuilt && (
              <>
                <PopDivider />
                <PopItem on={apart} onClick={() => useStore.getState().setHandsApart(!apart)}
                  hint={t`Your hands don't get in each other's way: where they would meet on the same keys, one of them plays an octave away. Your song stays as it is.`}>
                  <Hand size={14} color={AMBER} />
                  <span style={{ flex: 1 }}>{t`Hands apart`}</span>
                  <MiniSwitch on={apart} />
                </PopItem>
                {apart && (
                  <div style={{ padding: '0 14px 8px', fontSize: 11, lineHeight: 1.4, color: 'var(--text-dim)' }}>
                    {moved === 0 ? t`The hands never meet in this song: nothing to move.` : moved === 1 ? t`1 note moved.` : t`${moved} notes moved.`}
                  </div>
                )}
              </>
            )}
          </BarPop>
        )}

        {way === 'practise' && (
          <Tooltip title={hearMine ? t`My part: heard` : t`My part: silent`} placement="top"
            description={hearMine ? t`Orfeo plays your part quietly with you, as a guide.` : t`Only you play your part. Click to hear it quietly with you.`}>
            <button data-tour="practice-mine" onClick={() => setHearMine(!hearMine)} style={toolBtn()} aria-pressed={hearMine} aria-label={t`My part`}>
              {hearMine ? <Ear {...barIcon} /> : <EarOff {...barIcon} />}
              <span style={featValue}>{t`My part`}</span>
            </button>
          </Tooltip>
        )}

        {way === 'practise' && (
          <Tooltip title={waitOn ? t`Wait: on` : t`Wait: off`} placement="top"
            description={t`On, the song stops at your next notes and waits until you've played them. Off, it keeps going.`}>
            <button data-tour="practice-wait" onClick={() => set({ waitOn: !waitOn })} style={{ ...toolBtn(), ...(compact === 2 ? { opacity: waitOn ? 1 : 0.45 } : {}) }} aria-pressed={waitOn} aria-label={t`Wait`}>
              <Hourglass {...barIcon} />
              {!compact && <span style={featLabel}>{t`Wait:`}</span>}
              {compact < 2 && (
                <Reserve options={[t`On`, t`Off`].map((x, i) => <span key={i} style={featValue}>{x}</span>)}>
                  <span style={featValue}>{waitOn ? t`On` : t`Off`}</span>
                </Reserve>
              )}
            </button>
          </Tooltip>
        )}
        {/* Speed up on: its clean rounds so far */}
        {way === 'practise' && ramp && (
          <Tooltip title={t`Speed up`} placement="top"
            description={t`Clean rounds at this speed: ${streak} of ${RAMP_ROUNDS}. After ${RAMP_ROUNDS}, the speed goes up ${RAMP_STEP} %.`}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <History {...barIcon} />
              <span style={featValue}>{compact === 2 ? `${streak}/${RAMP_ROUNDS}` : t`${streak} of ${RAMP_ROUNDS}`}</span>
            </span>
          </Tooltip>
        )}
      </div>

      <Chords />

      {/* ── Right: view, playbar, keyboard ── */}
      <div ref={rightRef} style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: compactRight ? 8 : 14, minWidth: 0 }}>
        {showVersions && versions.current && (
          <Tooltip title={t`Version`} placement="top" disabled={open === 'version'}
            description={t`Which version of the song you practise: as written, or arranged by Orfeo.`}>
            <button ref={refs.version} data-tour="practice-version" onClick={() => toggle('version')} style={toolBtn()} aria-label={t`Version`} aria-expanded={open === 'version'}>
              <Layers {...barIcon} />
              {!compactRight && <span style={featLabel}>{t`Version:`}</span>}
              <Reserve options={VERSION_KINDS.map(k => <span key={k} style={featValue}>{versionName[k]}</span>)}>
                <span style={featValue}>{versionName[versions.switching ?? versions.current]}</span>
              </Reserve>
            </button>
          </Tooltip>
        )}
        {open === 'version' && showVersions && (
          <BarPop anchor={refs.version.current} up align="right" width={280} onClose={close} label={t`Version of the song`}>
            <div style={popHeading}>{t`Version of the song`}</div>
            {VERSION_KINDS.map(k => {
              const f = versions.kinds[k]
              return (
                <PopItem key={k} on={versions.current === k} disabled={!f}
                  onClick={() => { close(); void switchVersion(k) }}
                  hint={!f ? notMade[k] : f.ready || versions.current === k ? versionTip[k] : versionTip[k] + ' ' + t`Its hands aren't approved yet: practice mode says what to do once it's open.`}>
                  {versionName[k]}
                </PopItem>
              )
            })}
          </BarPop>
        )}

        <Tooltip title={views[view].name} description={views[view].tip} placement="top" disabled={open === 'view'}>
          <button ref={refs.view} data-tour="practice-view" onClick={() => toggle('view')} style={toolBtn()} aria-label={t`View`} aria-expanded={open === 'view'}>
            <ViewIcon {...barIcon} />
            {!compactRight && <span style={featLabel}>{t`View:`}</span>}
            {compactRight < 2 && <span style={featValue}>{views[view].name}</span>}
          </button>
        </Tooltip>
        {open === 'view' && (
          <BarPop anchor={refs.view.current} up align="right" width={250} onClose={close} label={t`View`}>
            <div style={popHeading}>{t`View`}</div>
            {(['roll', 'score', 'split'] as PracticeView[]).map(id => {
              const Icon = views[id].icon
              return <PopItem key={id} on={view === id} disabled={trial && id !== 'roll'} onClick={() => { set({ view: id }); close() }}
                hint={trial && id !== 'roll' ? t`The score needs the hands checked: it shows once the song is a lesson.` : views[id].tip}>
                <Icon size={14} color={view === id ? AMBER : 'var(--text-muted)'} />{views[id].name}
              </PopItem>
            })}
            {/* where the finger numbers show (Settings › Practice › Fingering has the same two) */}
            <PopDivider />
            <div style={popHeading}>{t`Suggested fingering`}</div>
            <PopItem on={fingersOnKeys} onClick={() => { useStore.getState().setPracticeFingering(!fingersOnKeys); if (!fingersOnKeys) useStore.getState().setFingerHints(true) }}>
              <span style={{ flex: 1 }}>{t`Show on keyboard`}</span><MiniSwitch on={fingersOnKeys} />
            </PopItem>
            <PopItem on={fingersOnScore} onClick={() => { const s = useStore.getState(); s.setScoreOptions({ fingering: !fingersOnScore }); if (!fingersOnScore) s.setFingerHints(true) }}>
              <span style={{ flex: 1 }}>{t`Show on notation`}</span><MiniSwitch on={fingersOnScore} />
            </PopItem>
            <div style={{ padding: '4px 14px 8px', fontFamily: 'var(--font-ui)', fontSize: 11, letterSpacing: 'normal', lineHeight: 1.4, color: 'var(--text-muted)' }}>
              {t`Orfeo's finger numbers where you haven't set your own. A suggestion, not the only right way.`}
            </div>
          </BarPop>
        )}

        {tutor && (
          <Tooltip title={t`Tutor`} placement="top" description={t`Learn to read notes: Orfeo shows one, you play it on your keyboard.`}>
            <button onClick={() => { close(); if (tutoring) closeTutor(); else openTutor() }} style={toolBtn()} aria-pressed={tutoring}>
              <span style={{ ...featValue, ...(tutoring ? { color: AMBER } : {}) }}>{t`Tutor`}</span>
            </button>
          </Tooltip>
        )}

        {view === 'roll' && (
          <Tooltip title={playbar ? t`Playbar: on` : t`Playbar: off`} placement="top"
            description={t`The line where the notes meet the keys. Off, the notes fall straight onto the keyboard.`}>
            <button onClick={() => useStore.getState().setPracticePlaybar(!playbar)} style={{ ...toolBtn(), opacity: playbar ? 1 : 0.45 }} aria-pressed={playbar} aria-label={t`Playbar`}>
              <FoldVertical {...barIcon} />
            </button>
          </Tooltip>
        )}

        <Tooltip title={connected ? modelName(activeDevice || deviceName) : t`No connected keyboards`} placement="top" disabled={open === 'midi'}
          description={devices.length > 1 ? t`Click to choose the keyboard you play on.` : t`The keyboard you play on.`}>
          <button ref={refs.midi} data-tour="practice-midi" onClick={() => toggle('midi')} style={toolBtn()} aria-label={t`Your keyboard`} aria-expanded={open === 'midi'}>
            <MidiIcon size={22} color={connected ? AMBER : 'var(--topbar-midi-off)'} />
          </button>
        </Tooltip>
        {open === 'midi' && (
          <BarPop anchor={refs.midi.current} up align="right" width={260} onClose={close} label={t`Your keyboard`}>
            <div style={popHeading}>{t`Play on`}</div>
            {devices.length > 1 && (
              <PopItem on={listenMode === 'all'} onClick={() => playOn(null)} hint={t`Whichever you play.`}>{t`Every keyboard`}</PopItem>
            )}
            {devices.map(d => (
              <PopItem key={d.key} on={listenMode === 'selected' ? selected.includes(d.key) : devices.length === 1 || d.key === activeDevice} onClick={() => playOn(d.key)}>
                <Check size={12} style={{ visibility: (listenMode === 'selected' ? selected.includes(d.key) : devices.length === 1) ? 'visible' : 'hidden' }} />
                {modelName(d.key) || d.name}
              </PopItem>
            ))}
            <PopDivider />
            <PopItem onClick={() => { close(); useStore.getState().openSettingsWindow('midi') }}>{t`MIDI keyboard settings`}</PopItem>
          </BarPop>
        )}
      </div>
    </div>
  )
}

// The three Spotlight levels in one row, with the mood under each name and
// one fixed description area below, so nothing moves while you choose.
function LevelRow({ level, onPick }: { level: 1 | 2 | 3; onPick: (n: 1 | 2 | 3) => void }) {
  const [hovered, setHovered] = useState<number | null>(null)
  const levels = [1, 2, 3] as const
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, padding: '4px 14px 0' }}>
        {levels.map(n => {
          const active = level === n
          const hover = hovered === n
          return (
            <button key={n} role="menuitemradio" aria-checked={active}
              onClick={() => onPick(n)}
              onMouseEnter={() => setHovered(n)} onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(n)} onBlur={() => setHovered(null)}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                padding: '7px 4px', borderRadius: 6, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 12,
                border: `1px solid ${active ? 'var(--accent-amber-active-border)' : 'var(--state-hover-bg)'}`,
                background: active || hover ? 'var(--bg-tile)' : 'none',
              }}>
              <span style={{ fontSize: 12, fontWeight: active ? 600 : 400, whiteSpace: 'nowrap',
                color: active || hover ? AMBER : 'var(--text-default)' }}>{levelName(n)}</span>
              <span style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{levelMood(n)}</span>
            </button>
          )
        })}
      </div>
      <div style={{
        padding: '8px 14px 10px', fontSize: 11, lineHeight: 1.45, color: 'var(--text-muted)', display: 'grid',
      }}>
        {/* all three in one place, kept at the longest one's height in every language */}
        {levels.map(n => <span key={n} aria-hidden={n !== (hovered ?? level)} style={{ gridArea: '1 / 1', minHeight: '2.9em', visibility: n === (hovered ?? level) ? 'visible' : 'hidden' }}>{levelTip(n)}</span>)}
      </div>
    </>
  )
}

// a small on/off switch inside a choice (Speed up)
function MiniSwitch({ on }: { on: boolean }) {
  return (
    <span aria-hidden style={{ position: 'relative', display: 'inline-block', width: 26, height: 14, borderRadius: 7, flex: 'none', background: on ? 'var(--accent-fill)' : 'var(--bg-input)' }}>
      <span style={{ position: 'absolute', top: 2, left: on ? 14 : 2, width: 10, height: 10, borderRadius: '50%', background: on ? 'var(--text-on-amber)' : 'var(--text-default)', transition: 'left .15s' }} />
    </span>
  )
}
