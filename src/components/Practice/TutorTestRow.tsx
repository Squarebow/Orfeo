import { useEffect, useState } from 'react'
import { sim } from '../../utils/midiSimulator'
import { useMidiSettings } from '../../store/midiSettings'
import { pluggedSim } from '../../practice/devPlay'
import { missedLately, type TutorNote } from '../../practice/tutor'
import { useTutor } from '../../practice/tutorSession'

// ── Dev Tools: answers for the Tutor without a keyboard ──────────────────────
// Every button plays the simulated keyboard, so the Tutor hears it as a real
// one. Dev words, not translated; nothing kept (tutorSession.ts, `test`).

const wrong = (n: TutorNote) => n.midi + (n.midi % 12 === 4 || n.midi % 12 === 11 ? 1 : 2)
let unplugged = 's88'

export default function TutorTestRow() {
  const round = useTutor(s => s.round), answers = useTutor(s => s.answers)
  useMidiSettings(s => s.devices)
  const key = pluggedSim()
  const [pupil, setPupil] = useState(false)
  const { note, state, n, slipped } = round
  // the pupil: every fourth note wrong first, then right
  useEffect(() => {
    if (!pupil || !key || !note || state !== 'ask') return
    const id = setTimeout(() => sim.tap(key, n % 4 === 0 && !slipped ? wrong(note) : note.midi), 350)
    return () => clearTimeout(id)
  }, [pupil, key, note, state, n, slipped])
  const btn = (label: string, go: (k: string, n: TutorNote) => void) => (
    <button key={label} disabled={!key || !note} onClick={() => { if (key && note) go(key, note) }}
      style={{ font: 'inherit', padding: '4px 6px', borderRadius: 4, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-amber)', cursor: 'pointer', opacity: key && note ? 1 : 0.4 }}>{label}</button>
  )
  const missed = Object.keys(answers).filter(id => missedLately(answers, id))
  return (
    <div style={{ padding: 8, border: '1px dashed var(--border2)', borderRadius: 4, fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--text-muted)', display: 'grid', rowGap: 6 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 6 }}>
        {btn('Right', (k, x) => sim.tap(k, x.midi))}
        {btn('Wrong', (k, x) => sim.tap(k, wrong(x)))}
        {btn('Other octave', (k, x) => sim.tap(k, x.midi + (x.midi > 72 ? -12 : 12)))}
        {btn('Chord', (k, x) => sim.chord(k, [x.midi, x.midi + 4, x.midi + 7], 90, 300))}
        {btn('Held over', (k, x) => { sim.noteOn(k, wrong(x)); setTimeout(() => sim.tap(k, x.midi), 400); setTimeout(() => sim.noteOff(k, wrong(x)), 2500) })}
        <button onClick={() => setPupil(p => !p)} style={{ font: 'inherit', padding: '4px 6px', borderRadius: 4, border: '1px solid var(--border)', background: pupil ? 'var(--accent-amber-active-bg)' : 'transparent', color: 'var(--text-amber)', cursor: 'pointer' }}>{pupil ? 'Stop the pupil' : 'Pupil plays'}</button>
        <button onClick={() => { if (key) { unplugged = key; sim.unplug(key) } else sim.plug(unplugged) }} style={{ font: 'inherit', padding: '4px 6px', borderRadius: 4, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-amber)', cursor: 'pointer' }}>{key ? 'Unplug' : 'Plug in'}</button>
      </div>
      <div style={{ height: 28, overflow: 'hidden' }}>Test, nothing saved. Coming back three times as often: {missed.join(', ') || 'none'}</div>
    </div>
  )
}
