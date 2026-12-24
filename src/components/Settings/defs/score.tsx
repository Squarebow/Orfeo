import { FileMusic, FileText, MessageSquareText, Divide, Music4, Layers, Footprints, Numbers, Hash, Link2, Music2, ListOrdered } from 'lucide-react'
import { useStore } from '../../../store'
import { Switch, OptionBtn, ButtonRow } from '../controls'
import type { SettingDef } from '../types'
import { t } from '../../../utils/i18n'
import type { ScoreOptions } from '../../../notation/scoreOptions'

// ── Settings › Practice › Score: how practice mode's score is written ──────
// (src/notation/scoreOptions.ts; the score itself: components/Practice/ScoreView.tsx)

function useOpt<K extends keyof ScoreOptions>(k: K): [ScoreOptions[K], (v: ScoreOptions[K]) => void] {
  const v = useStore(s => s.scoreOptions[k])
  return [v, (nv) => useStore.getState().setScoreOptions({ [k]: nv } as Partial<ScoreOptions>)]
}

function Choice<K extends 'source' | 'writing' | 'chords' | 'accidentals' | 'syncopation' | 'barNumbers'>({ k, options }: { k: K; options: [ScoreOptions[K], string][] }) {
  const [v, set] = useOpt(k)
  return <ButtonRow>{options.map(([value, label]) => <OptionBtn key={String(value)} active={v === value} onClick={() => set(value)}>{label}</OptionBtn>)}</ButtonRow>
}
function Toggle({ k, label }: { k: 'triplets' | 'swing' | 'voices' | 'pedal' | 'fingering' | 'clefChanges'; label: string }) {
  const [v, set] = useOpt(k)
  return <Switch value={v} onChange={set} label={label} />
}

export const SCORE_DEFS: SettingDef[] = [
  { id: 'scoreSource', icon: FileText, kind: 'choice',
    Control: () => <Choice k="source" options={[['file', t`As the file has it`], ['orfeo', t`Written by Orfeo`]]} /> },
  { id: 'scoreWriting', icon: FileMusic, kind: 'choice',
    Control: () => <Choice k="writing" options={[['auto', t`Orfeo chooses`], ['full', t`As written`], ['simple', t`Simplified`]]} /> },
  { id: 'scoreChords', icon: MessageSquareText, kind: 'choice',
    Control: () => <Choice k="chords" options={[['off', t`Off`], ['main', t`Main chords`], ['all', t`Every change`]]} /> },
  { id: 'scoreTriplets', icon: Divide, kind: 'switch', Control: () => <Toggle k="triplets" label={t`Triplets`} /> },
  { id: 'scoreSwing', icon: Music4, kind: 'switch', Control: () => <Toggle k="swing" label={t`Swing written straight`} /> },
  { id: 'scoreVoices', icon: Layers, kind: 'switch', Control: () => <Toggle k="voices" label={t`Held notes as a second voice`} /> },
  { id: 'scoreFingering', icon: Numbers, kind: 'switch', Control: () => <Toggle k="fingering" label={t`Finger numbers on the score`} /> },
  { id: 'scorePedal', icon: Footprints, kind: 'switch', Control: () => <Toggle k="pedal" label={t`Pedal marks`} /> },
  { id: 'scoreAccidentals', icon: Hash, kind: 'choice',
    Control: () => <Choice k="accidentals" options={[['harmony', t`By the harmony`], ['sharps', t`Always sharps`], ['flats', t`Always flats`]]} /> },
  { id: 'scoreSyncopation', icon: Link2, kind: 'choice',
    Control: () => <Choice k="syncopation" options={[['common', t`Common syncopations`], ['beats', t`Show every beat`]]} /> },
  { id: 'scoreClefChanges', icon: Music2, kind: 'switch', Control: () => <Toggle k="clefChanges" label={t`Clef changes`} /> },
  { id: 'scoreBarNumbers', icon: ListOrdered, kind: 'choice',
    Control: () => <Choice k="barNumbers" options={[['line', t`Each line`], ['every', t`Every bar`], ['off', t`Off`]]} /> },
]
