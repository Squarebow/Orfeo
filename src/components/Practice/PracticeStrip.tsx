import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Piano, Hand, History, MonitorUp, FoldVertical, Hourglass, Volume2, VolumeX, Check, Layers } from 'lucide-react'
import { useStore } from '../../store'
import { useMidiSettings } from '../../store/midiSettings'
import { detectChord, localizeChord } from '../../utils/chordDetection'
import { getNoteName } from '../../utils/noteNames'
import { useToPlay } from '../../practice/practiceLights'
import { modelName } from '../../utils/midiDeviceNames'
import { t } from '../../utils/i18n'
import Tooltip from '../Tooltip'
import MidiIcon from '../MidiIcon'
import { usePractice, setHearMine, fixHandsFromPractice, type PracticeWay, type PracticeHand, type PracticeView } from '../../practice/practiceMode'
import { useSession } from '../../practice/session'
import { RAMP_ROUNDS, RAMP_START, RAMP_STEP } from '../../practice/take'
import { useListen } from '../../practice/listen'
import { useSongVersions, hasVersionSwitch, switchVersion, VERSION_KINDS, type VersionKind } from '../../practice/songVersions'
import { AMBER, barIcon, featLabel, featValue, toolBtn, BarPop, PopItem, popHeading, PopDivider, HandMarks, Reserve } from './practiceBar'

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

// The centre of the footer: the chord your part plays next (as the keys light
// up) beside the chord in the keys you're holding
function Chords() {
  // the song's chord (steady through fast runs), or every note of your part (Settings › Practice)
  const shows = useStore(s => s.toPlayShows)
  const toPlayNotes = useChordName(useToPlay(s => s.notes))
  const songChord = useToPlay(s => s.chord)
  // the song's chords come already named the player's way (as the chord display shows them)
  const toPlay = shows === 'notes' ? toPlayNotes : songChord ?? ''
  // read a moment after the last key change, so a rolled chord doesn't flicker
  const youPlay = useChordName(useStore(s => s.midiHeldKeys), 40)
  const name = (v: string, colour: string) => (
    <span style={{ fontFamily: 'var(--font-ui)', fontSize: 20, fontWeight: 700, color: colour, minWidth: 72, textAlign: 'left', whiteSpace: 'nowrap' }}>{v || '—'}</span>
  )
  return (
    <div data-tour="practice-chords" style={{ justifySelf: 'center', display: 'flex', alignItems: 'center', gap: 28 }}>
      <Tooltip title={t`To play`} description={shows === 'notes' ? t`The notes your part plays next, as its keys light up (a chord's name, or a single note's).
Settings › Practice: Chords, for the song's chords instead.` : t`The song's chord where your next notes are, as the chord display reads it.
Settings › Practice: Every note, for each note of your part.`} placement="top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={featLabel}>{t`To play:`}</span>{name(toPlay, AMBER)}
        </div>
      </Tooltip>
      <Tooltip title={t`You play`} description={t`The chord in the keys you're holding on your keyboard right now.`} placement="top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={featLabel}>{t`You play:`}</span>{name(youPlay, 'var(--text-active)')}
        </div>
      </Tooltip>
    </div>
  )
}

export default function PracticeStrip() {
  const playbar = useStore(s => s.practicePlaybar)
  const fingerHints = useStore(s => s.fingerHints)
  const { way, hand, waitOn, level, view, onlyHand, ramp, hearMine, trial } = usePractice()
  const streak = useSession(s => s.ramp.streak)
  const set = usePractice.setState
  const [open, setOpen] = useState<'' | 'mode' | 'hands' | 'version' | 'view' | 'midi'>('')
  const refs = { mode: useRef<HTMLButtonElement>(null), hands: useRef<HTMLButtonElement>(null), version: useRef<HTMLButtonElement>(null), view: useRef<HTMLButtonElement>(null), midi: useRef<HTMLButtonElement>(null) }
  const toggle = (n: typeof open) => setOpen(o => (o === n ? '' : n))
  // ── The left side keeps to its third of the bar: where its words don't fit
  // (a narrow window, Speed up's count on), the labels go and the icons and
  // values stay; each still names itself on hover ──
  const leftRef = useRef<HTMLDivElement>(null)
  // 0: everything; 1: no labels; 2: also Speed up's count short and Wait as its icon
  const [compact, setCompact] = useState<0 | 1 | 2>(0)
  // something changed what's there, or the room for it: the words first, again
  // (before the measuring below, so the measuring has the last word)
  useLayoutEffect(() => { setCompact(0) }, [way, ramp, waitOn, hearMine, onlyHand, hand, trial, streak])
  useLayoutEffect(() => {
    const el = leftRef.current
    if (el && compact < 2 && el.scrollWidth > el.clientWidth + 1) setCompact(c => (c < 2 ? (c + 1) as 1 | 2 : c))
  })
  useEffect(() => {
    const el = leftRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setCompact(0))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const close = () => setOpen('')

  // ── The three ways of playing ──
  const ways: Record<PracticeWay, { name: string; tip: string }> = {
    practise: { name: t`Play along`, tip: t`Play with the song, one hand or both, at any tempo, with or without the metronome. Turn on Wait and the song waits for your notes, so you learn at your own pace.` },
    wait: { name: t`Wait for me`, tip: t`Both hands. The song waits for every note at its own tempo, so you can learn it at your own pace.` },
    perform: { name: t`Performance`, tip: t`Both hands. The song keeps going, as on stage. Three levels, from any tempo with a metronome to the song's own tempo with nothing else.` },
  }
  const levels: [1 | 2 | 3, string][] = [
    [1, t`Metronome and any tempo`],
    [2, t`No metronome, at most 20 % slower`],
    [3, t`The song's own tempo, nothing else`],
  ]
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
    easier: t`Not made yet. Leave practice mode, open the Playback Editor and choose Make it easier › Easier to play.`,
    tune: t`Not made yet. Leave practice mode, open the Playback Editor and choose Make it easier › With the tune on top.`,
  }
  // ── Views ──
  const views: Record<PracticeView, { name: string; tip: string }> = {
    roll: { name: t`Piano roll`, tip: t`The notes fall onto the keyboard.` },
    split: { name: t`Split`, tip: t`The score above, the piano roll below it, half and half.` },
    score: { name: t`Score`, tip: t`The notes written out, a page at a time.` },
  }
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
        <Tooltip title={ways[way].name} description={ways[way].tip + '\n' + t`Click to choose how you play.`} placement="top" disabled={open === 'mode'}>
          <button ref={refs.mode} data-tour="practice-mode" onClick={() => toggle('mode')} style={toolBtn()} aria-label={t`Mode`} aria-expanded={open === 'mode'}>
            <Piano {...barIcon} />
            {!compact && <span style={featLabel}>{t`Mode:`}</span>}
            <Reserve options={[ways.practise.name, t`Performance ${3}`].map((x, i) => <span key={i} style={featValue}>{x}</span>)}>
              <span style={featValue}>{way === 'perform' ? t`Performance ${level}` : ways[way].name}</span>
            </Reserve>
          </button>
        </Tooltip>
        {open === 'mode' && (
          <BarPop anchor={refs.mode.current} up width={320} onClose={close} label={t`Mode`}>
            <div style={popHeading}>{t`How you play`}</div>
            {/* two ways: Play along (with Wait, it's what Wait for me was) and Performance */}
            {(['practise', 'perform'] as PracticeWay[]).map(id => (
              <PopItem key={id} on={way === id} disabled={trial && id === 'perform'} onClick={() => { set({ way: id }); if (id !== 'perform') close() }}
                hint={trial && id === 'perform' ? t`Performance is for a song that's a lesson: its hands checked and kept as two tracks.` : ways[id].tip}>
                {id === 'practise' ? t`Play along & Wait for me` : ways[id].name}
              </PopItem>
            ))}
            {way === 'perform' && (
              <>
                <PopDivider />
                <div style={popHeading}>{t`Level`}</div>
                {levels.map(([n, tip]) => (
                  <PopItem key={n} on={level === n} onClick={() => { set({ level: n }); close() }} hint={tip}>{t`Level ${n}`}</PopItem>
                ))}
              </>
            )}
            {way === 'practise' && (
              <>
                <PopDivider />
                <PopItem on={ramp} onClick={() => set({ ramp: !ramp })}
                  hint={t`Starts at ${RAMP_START} % of the song's tempo and goes up ${RAMP_STEP} % after every ${RAMP_ROUNDS} clean times round the loop (or through the song), up to the song's own tempo. Clean: nothing missed, at most one stray key, and the song never kept waiting. Off again: back to the speed you had.`}>
                  <History size={14} color={AMBER} />
                  <span style={{ flex: 1 }}>{t`Speed up`}</span>
                  <MiniSwitch on={ramp} />
                </PopItem>
              </>
            )}
          </BarPop>
        )}

        <Tooltip title={t`Hands`} placement="top" disabled={open === 'hands'}
          description={(trial ? t`Trying it as it is: both hands, with Orfeo's guess at which hand plays what. A lesson lets you play one hand alone.`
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
          <BarPop anchor={refs.hands.current} up width={230} onClose={close} label={t`Hands`}>
            <div style={popHeading}>{t`Hands`}</div>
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
                  hint={t`Where both hands play the same key, or the left hand reaches over the right, those notes move an octave apart: the right hand's up, the left hand's down. Only while you practise this rebuilt version; the song itself never changes.`}>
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
            description={hearMine ? t`Your part plays quietly with you, as a guide.\nClick to play it on your own.` : t`Only you play your part.\nClick to hear it quietly with you, as a guide.`}>
            <button data-tour="practice-mine" onClick={() => setHearMine(!hearMine)} style={toolBtn()} aria-pressed={hearMine} aria-label={t`My part`}>
              {hearMine ? <Volume2 {...barIcon} /> : <VolumeX {...barIcon} />}
              {!compact && <span style={featLabel}>{t`My part`}</span>}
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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 14, minWidth: 0 }}>
        {showVersions && versions.current && (
          <Tooltip title={t`Version`} placement="top" disabled={open === 'version'}
            description={t`Which version of the song you practise: as written, or rebuilt by Orfeo. Click to choose.`}>
            <button ref={refs.version} data-tour="practice-version" onClick={() => toggle('version')} style={toolBtn()} aria-label={t`Version`} aria-expanded={open === 'version'}>
              <Layers {...barIcon} />
              <Reserve options={VERSION_KINDS.map(k => <span key={k} style={featValue}>{versionName[k]}</span>)}>
                <span style={featValue}>{versionName[versions.switching ?? versions.current]}</span>
              </Reserve>
            </button>
          </Tooltip>
        )}
        {open === 'version' && showVersions && (
          <BarPop anchor={refs.version.current} up align="right" width={280} onClose={close} label={t`Version`}>
            <div style={popHeading}>{t`Version`}</div>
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
            <div style={{ padding: '4px 14px 8px', fontSize: 11, lineHeight: 1.4, color: 'var(--text-dim)' }}>
              {t`Each is its own file. Switching keeps your place and your loop.`}
            </div>
          </BarPop>
        )}

        <Tooltip title={views[view].name} description={views[view].tip + '\n' + t`Click to change the view.`} placement="top" disabled={open === 'view'}>
          <button ref={refs.view} data-tour="practice-view" onClick={() => toggle('view')} style={toolBtn()} aria-label={t`View`} aria-expanded={open === 'view'}>
            <MonitorUp {...barIcon} />
            <span style={featLabel}>{t`View:`}</span>
            <span style={featValue}>{views[view].name}</span>
          </button>
        </Tooltip>
        {open === 'view' && (
          <BarPop anchor={refs.view.current} up align="right" width={250} onClose={close} label={t`View`}>
            <div style={popHeading}>{t`View`}</div>
            {(['roll', 'score', 'split'] as PracticeView[]).map(id => (
              <PopItem key={id} on={view === id} disabled={trial && id !== 'roll'} onClick={() => { set({ view: id }); close() }}
                hint={trial && id !== 'roll' ? t`The score needs the hands checked: it shows once the song is a lesson.` : views[id].tip}>{views[id].name}</PopItem>
            ))}
            {/* the same switch as Settings › Practice › Fingering */}
            <PopDivider />
            <PopItem on={fingerHints} onClick={() => useStore.getState().setFingerHints(!fingerHints)}
              hint={t`Orfeo's finger numbers where you haven't set your own. A suggestion, not the only right way.`}>
              <Hand size={14} color={AMBER} />
              <span style={{ flex: 1 }}>{t`Suggested fingering`}</span>
              <MiniSwitch on={fingerHints} />
            </PopItem>
          </BarPop>
        )}

        {view === 'roll' && (
          <Tooltip title={playbar ? t`Playbar: on` : t`Playbar: off`} placement="top"
            description={t`The line where the notes meet the keys.\nOff, the notes fall straight onto the keyboard.`}>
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

// a small on/off switch inside a choice (Speed up)
function MiniSwitch({ on }: { on: boolean }) {
  return (
    <span aria-hidden style={{ position: 'relative', display: 'inline-block', width: 26, height: 14, borderRadius: 7, flex: 'none', background: on ? 'var(--text-amber)' : 'var(--bg-input)' }}>
      <span style={{ position: 'absolute', top: 2, left: on ? 14 : 2, width: 10, height: 10, borderRadius: '50%', background: on ? 'var(--text-on-amber)' : 'var(--text-default)', transition: 'left .15s' }} />
    </span>
  )
}
