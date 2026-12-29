import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react'
import { GraduationCap, Minus, Plus, X } from 'lucide-react'
import { useStore } from '../../store'
import { useMidiSettings } from '../../store/midiSettings'
import { t } from '../../utils/i18n'
import { isTextEntry } from '../../utils/keyTarget'
import { simAvailable } from '../../utils/midiSimulator'
import { resolveSa } from '../../utils/noteNames'
import { drawSystem, lineLayout } from '../../notation/draw'
import type { Spelled } from '../../notation/spelling'
import { OUTERMOST, ROUND, noteBar, noteId, spellKey, stepRange, writtenName, type TutorNote } from '../../practice/tutor'
import { anotherRound, closeTutor, setTutorChoices, showNote, useTutor } from '../../practice/tutorSession'
import { AMBER, UNDER_HEADER, featLabel, useDragAnywhere } from './practiceBar'
import { btnMain, btnSecond, cardDivider, cardText } from '../LessonArranger/cardStyles'
import { OptionBtn, Switch } from '../Settings/controls'
import { DragGrip } from '../DragGrip'
import TutorTestRow from './TutorTestRow'

// ── Tutor: Orfeo shows a note, you play it ───────────────────────────────────
// A small card in practice mode, no song needed. The rules are in practice/tutor.ts,
// the listening in practice/tutorSession.ts. Every line keeps its room, so
// nothing moves while you play.

const WIDTH = 460
const NAMED = 6   // missed notes named at the end: what fits in two lines
// the staff: paper and ink as on the score, both staves always there
const PAPER = '#e8e7e4', INK = '#13131c', DIM = '#7c7c86'
const SCALE = 1.1, HEAD = 58, BAR = 150, PAGE_W = HEAD + BAR + 12
const PAGE = lineLayout(OUTERMOST, { chords: false, pedal: false, textScale: SCALE })

function Staff({ note }: { note: TutorNote | null }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!ref.current) return
    try {
      drawSystem(ref.current, [noteBar(note)], {
        width: PAGE_W, fifths: 0, showTime: () => false, tieIn: { R: [], L: [] }, pedalIn: false, page: PAGE, head: HEAD, barWidth: BAR,
        chords: 'off', pedal: false, fingering: false, barNumbers: 'off', textScale: SCALE, ink: INK, dim: DIM, chordInk: INK, font: 'sans-serif',
      })
    } catch (e) { console.error('[tutor] could not draw the note', e) }
  }, [note])
  return (
    <div className="tutor-staff" style={{ background: PAPER, borderRadius: 4, height: PAGE.height * SCALE + 8, display: 'grid', justifyContent: 'center', overflow: 'hidden', paddingTop: 4, boxSizing: 'border-box' }}>
      <style>{`.tutor-staff svg text { fill: ${INK}; }`}</style>
      <div style={{ width: PAGE_W * SCALE }}>
        <div ref={ref} style={{ width: PAGE_W, height: PAGE.height, transform: `scale(${SCALE})`, transformOrigin: '0 0' }} />
      </div>
    </div>
  )
}

const row: CSSProperties = { display: 'grid', gridTemplateColumns: '92px minmax(0,1fr)', columnGap: 10, alignItems: 'center' }
const rowName: CSSProperties = { fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--text-default)' }
const Row = ({ name, children }: { name: string; children: ReactNode }) => <div style={row}><span style={rowName}>{name}</span>{children}</div>

function Stepper({ value, what, down, up }: { value: string; what: string; down?: () => void; up?: () => void }) {
  const btn = (go: (() => void) | undefined, label: string, icon: ReactNode) => (
    <button onClick={go} disabled={!go} aria-label={label} title={label} style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, borderRadius: 4, border: '1px solid var(--border)',
      background: 'transparent', color: 'var(--text-amber)', cursor: go ? 'pointer' : 'default', opacity: go ? 1 : 0.35 }}>{icon}</button>
  )
  return (
    <span style={{ display: 'inline-grid', gridTemplateColumns: '24px 58px 24px', alignItems: 'center' }}>
      {btn(down, t`${what}: a note lower`, <Minus size={12} />)}
      <span style={{ textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: 14, color: 'var(--text-bright)', whiteSpace: 'nowrap' }}>{value}</span>
      {btn(up, t`${what}: a note higher`, <Plus size={12} />)}
    </span>
  )
}

function Card() {
  const { choices, round, test } = useTutor()
  const naming = useStore(s => s.noteNaming)
  const flats = useStore(s => s.accidentals) === 'flat'
  const script = useStore(s => s.sargam.script)
  const sa = useStore(s => resolveSa(s.sargam.sa, s.detectedKey))
  const connected = useMidiSettings(s => s.devices.some(d => d.connected && !d.virtual))
  const { off, dragProps } = useDragAnywhere('tutor')
  const name = (s: Spelled) => writtenName(s, naming, { sa, script })
  // a key you pressed, named the way you're practising
  const keyName = (midi: number) => name(spellKey(midi, choices.signs === 'sharps' ? 'sharp' : choices.signs === 'flats' ? 'flat' : flats ? 'flat' : 'sharp'))

  // Esc closes the Tutor and nothing behind it (first in line, before the song's own Esc)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || isTextEntry(e.target)) return
      const s = useStore.getState()
      if (s.settingsWindowOpen || s.tourActive || document.querySelector('[aria-modal="true"], [role="menu"]')) return
      e.preventDefault(); e.stopImmediatePropagation(); closeTutor()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const { note, state, pressed } = round
  const done = state === 'done'
  const missed = useMemo(() => [...new Map(round.missed.map(n => [noteId(n), n])).values()], [round.missed])
  const range = choices.ranges[choices.clef]
  const move = (end: 'low' | 'high', by: 1 | -1) => {
    const next = stepRange(choices.clef, range, end, by)
    return next === range ? undefined : () => setTutorChoices({ ranges: { ...choices.ranges, [choices.clef]: next } })
  }

  // the big line: the note's name once it may be seen; the small one: what happened
  let big: string, small = ''
  if (done) {
    big = t`${round.right} of ${ROUND} right`
    const names = missed.slice(0, NAMED).map(n => name(n.spelled)).join(', '), more = missed.length - NAMED
    small = !missed.length ? t`Every note at the first try.` : more > 0 ? t`Worth another look: ${names} and ${more} more` : t`Worth another look: ${names}`
  } else if (!connected) {
    big = t`Connect your keyboard`
    small = t`The Tutor listens to a USB keyboard. The round waits for it.`
  } else if (!note) {
    big = t`Nothing to play here`
    small = t`Your keyboard doesn't have these notes. Choose others below.`
  } else {
    big = state === 'right' || round.shown || choices.showName ? name(note.spelled) : t`Play this note`
    if (state === 'right') small = t`Right.`
    else if (round.chord) small = t`One key at a time.`
    else if (pressed !== null && pressed % 12 === note.midi % 12) small = pressed < note.midi ? t`Right name. This one is higher up the keyboard.` : t`Right name. This one is lower down the keyboard.`
    else if (pressed !== null) small = t`You pressed ${keyName(pressed)}.`
    else if (round.shown) small = t`Its key is lit on the on-screen keyboard.`
  }

  return (
    <div {...dragProps} role="dialog" aria-label={t`Tutor`} className="orfeo-modal-glow app-no-drag" style={{
      position: 'fixed', top: UNDER_HEADER + 12 + off.y, left: `calc(50% + ${off.x}px)`, transform: 'translateX(-50%)', cursor: 'grab', zIndex: 402, width: WIDTH,
      maxHeight: `calc(100vh - ${UNDER_HEADER + 24}px)`, overflowY: 'auto', boxSizing: 'border-box', padding: '12px 16px 14px', display: 'grid', rowGap: 10,
      background: 'var(--bg-modal)', border: '1px solid var(--accent-amber-strong)', borderRadius: 'var(--radius-md)',
      '--_modal-shadow': 'var(--elevation-popover)',
    } as CSSProperties}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', columnGap: 12, alignItems: 'center' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <DragGrip />
          <GraduationCap size={18} strokeWidth={1.6} color={AMBER} />
          <span style={{ ...featLabel, fontSize: 13 }}>{t`Tutor`}</span>
        </span>
        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>{t`Note ${round.n} of ${ROUND}`}</span>
        <button onClick={closeTutor} aria-label={t`Close the Tutor`} title={t`Close (Esc)`} style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}><X size={14} /></button>
      </div>

      <div style={{ opacity: connected || done ? 1 : 0.45 }}><Staff note={done ? null : note} /></div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 150px', columnGap: 12, alignItems: 'center' }}>
        <div aria-live="polite">
          <div style={{ fontFamily: 'var(--font-ui)', fontSize: 20, fontWeight: 700, lineHeight: '28px', height: 28, whiteSpace: 'nowrap', color: state === 'right' || done ? AMBER : 'var(--text-bright)' }}>{big}</div>
          <div style={{ ...cardText, lineHeight: '20px', height: 40, overflow: 'hidden' }}>{small}</div>
        </div>
        {done
          ? <button onClick={anotherRound} style={btnMain}>{t`Another round`}</button>
          : <button onClick={showNote} disabled={!note || state !== 'ask' || round.shown || !connected}
              title={t`Shows the note's name and lights its key. It comes back more often after that.`}
              style={{ ...btnSecond, opacity: !note || round.shown || !connected ? 0.45 : 1 }}>{t`Show me`}</button>}
      </div>

      <div style={{ ...cardDivider, margin: 0 }} />

      <div style={{ display: 'grid', rowGap: 8 }}>
        <Row name={t`Clef`}>
          <div style={{ display: 'flex', gap: 6 }}>
            {([['treble', t`Treble`], ['bass', t`Bass`], ['both', t`Both`]] as const).map(([k, label]) => (
              <OptionBtn key={k} active={choices.clef === k} onClick={() => { if (choices.clef !== k) setTutorChoices({ clef: k }) }}>{label}</OptionBtn>
            ))}
          </div>
        </Row>
        <Row name={t`Black keys`}>
          <div style={{ display: 'flex', gap: 6 }}>
            {([['naturals', t`None`], ['sharps', t`Sharps`], ['flats', t`Flats`], ['both', t`Both`]] as const).map(([k, label]) => (
              <OptionBtn key={k} active={choices.signs === k} onClick={() => { if (choices.signs !== k) setTutorChoices({ signs: k }) }}>{label}</OptionBtn>
            ))}
          </div>
        </Row>
        <Row name={t`Range`}>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto auto minmax(0,1fr)', columnGap: 18, alignItems: 'center' }}>
            <Stepper what={t`Lowest note`} value={keyName(range.low)} down={move('low', -1)} up={move('low', 1)} />
            <Stepper what={t`Highest note`} value={keyName(range.high)} down={move('high', -1)} up={move('high', 1)} />
          </div>
        </Row>
        <Row name={t`Show names`}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Switch value={choices.showName} onChange={v => setTutorChoices({ showName: v })} label={t`Show each note's name from the start`} />
            <span style={{ ...rowName, color: 'var(--text-muted)' }}>{t`from the start`}</span>
          </span>
        </Row>
      </div>
      {test && simAvailable && <TutorTestRow />}
    </div>
  )
}

export default function Tutor() {
  return useTutor(s => s.open) ? <Card /> : null
}
