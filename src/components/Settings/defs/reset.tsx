import { useState } from 'react'
import { RotateCcw, Trash2, AppWindow } from 'lucide-react'
import type { SettingDef } from '../types'
import { Switch, ButtonRow, OptionBtn } from '../controls'
import { t } from '../../../utils/i18n'
import { confirmSongAway } from '../../../utils/unsavedPrompt'
import { LIBRARY_PARTS, type LibraryPart } from '../../../utils/resetPrefs'

// ── Settings › Reset (utils/resetPrefs.ts): every option back to how a new
// install starts. Your Library, tags, favourites, tapped tempos, playlist and
// practice history stay; the measured keyboards stay unless ticked. Orfeo
// reloads at once. ──────────────────────────────────────────────────────────

const LANGUAGE_KEY = 'orfeo-language'   // utils/i18n.ts: the language, read before the settings load

const btn = (danger = false): React.CSSProperties => ({
  padding: '5px 14px', borderRadius: 4, cursor: 'pointer', whiteSpace: 'nowrap',
  border: `1px solid ${danger ? 'var(--status-error-hover)' : 'var(--border2)'}`,
  background: danger ? 'var(--status-error-banner-bg)' : 'var(--bg-modal)',
  color: danger ? 'var(--status-error-hover)' : 'var(--text-inactive)',
  fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', fontWeight: 600,
})
const note: React.CSSProperties = { margin: 0, fontSize: 11, lineHeight: 1.45, color: 'var(--text-muted)', fontFamily: 'var(--font-ui)' }

function ResetSettingsControl() {
  const [keyboards, setKeyboards] = useState(false)
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState(false)
  const reset = async () => {
    if (!(await confirmSongAway(t`Save your changes before resetting the settings?`, t`Reset Without Saving`, t`Save All & Reset`))) return
    try { localStorage.removeItem(LANGUAGE_KEY) } catch { /* none kept */ }
    const ok = await window.electronAPI.resetSettings({ keyboards })
    if (!ok) setFailed(true)
  }
  return (
    <div style={{ display: 'grid', rowGap: 8 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-xs)', color: 'var(--text-default)', fontFamily: 'var(--font-ui)', cursor: 'pointer' }}>
        <Switch value={keyboards} onChange={setKeyboards} label={t`Forget my keyboards too`} />
        {t`Forget my keyboards too`}
      </label>
      {!asking ? (
        <ButtonRow gap={6}>
          <button onClick={() => { setAsking(true); setFailed(false) }} style={btn()}>{t`Reset settings…`}</button>
        </ButtonRow>
      ) : (
        <>
          <p style={note}>
            {keyboards
              ? t`Every option and your keyboards go back to how Orfeo starts. What you made with your songs stays. Orfeo reloads at once.`
              : t`Every option goes back to how Orfeo starts. What you made with your songs, and your keyboards, stay. Orfeo reloads at once.`}
          </p>
          <ButtonRow gap={6}>
            <button onClick={() => void reset()} style={btn(true)}>{t`Reset now`}</button>
            <button onClick={() => setAsking(false)} style={btn()}>{t`Cancel`}</button>
          </ButtonRow>
        </>
      )}
      {failed && <p style={{ ...note, color: 'var(--status-error-hover)' }}>{t`The settings couldn't be reset. Nothing changed.`}</p>}
    </div>
  )
}

export const RESET_DEFS: SettingDef[] = [
  { id: 'resetSettings', icon: RotateCcw, kind: 'choice', Control: ResetSettingsControl },
]

// ── Dev Tools (plain strings, not translated) ───────────────────────────────

const devBox: React.CSSProperties = { marginTop: 4, padding: 8, border: '1px dashed var(--border2)', borderRadius: 4, fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', display: 'grid', rowGap: 6 }

const PART_NAMES: Record<LibraryPart, string> = {
  folder: 'The Library folder, hidden songs and everything Orfeo has read in it (hands, keys, lyrics)',
  marks: 'Tags, favourites and the edit history',
  playlist: 'The playlist',
  tempos: 'Tapped tempos and tempo warnings',
  practice: 'Practice history',
}

/** Reset Library: forgets the parts ticked, on this setup's own memory. A copy goes to "Reset backups" first. */
export function ResetLibraryPanel() {
  const [parts, setParts] = useState<LibraryPart[]>([...LIBRARY_PARTS])
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState(false)
  const toggle = (p: LibraryPart) => setParts(ps => ps.includes(p) ? ps.filter(x => x !== p) : LIBRARY_PARTS.filter(x => x === p || ps.includes(x)))
  const reset = async () => {
    if (!(await confirmSongAway('Save your changes before resetting the Library?', 'Reset Without Saving', 'Save All & Reset'))) return
    if (!(await window.electronAPI.resetLibrary(parts))) setFailed(true)
  }
  return (
    <div style={devBox}>
      <div>Tick what Orfeo forgets. Orfeo reloads at once.</div>
      {LIBRARY_PARTS.map(p => (
        <label key={p} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', color: 'var(--text-default)' }}>
          <Switch value={parts.includes(p)} onChange={() => toggle(p)} label={PART_NAMES[p]} />{PART_NAMES[p]}
        </label>
      ))}
      {!asking ? (
        <ButtonRow gap={6}>
          <button disabled={!parts.length} onClick={() => { setAsking(true); setFailed(false) }} style={{ ...btn(true), opacity: parts.length ? 1 : 0.45 }}>Reset Library…</button>
        </ButtonRow>
      ) : (
        <>
          <div style={{ color: 'var(--status-error-hover)' }}>This is your real setup when run in your everyday window. Forget {parts.length === LIBRARY_PARTS.length ? 'all of it' : `${parts.length} of ${LIBRARY_PARTS.length} parts`}?</div>
          <ButtonRow gap={6}>
            <button onClick={() => void reset()} style={btn(true)}>Forget now</button>
            <button onClick={() => setAsking(false)} style={btn()}>Cancel</button>
          </ButtonRow>
        </>
      )}
      {failed && <div style={{ color: 'var(--status-error-hover)' }}>The reset failed. Nothing was forgotten.</div>}
    </div>
  )
}

/** A second Orfeo window that starts like a new install (its own empty memory, every time) */
export function FreshWindowPanel() {
  const [opened, setOpened] = useState(false)
  return (
    <div style={devBox}>
      <div>Songs it saves still go into the Library folder on disk.</div>
      <ButtonRow gap={6}>
        <OptionBtn active={false} onClick={() => { void window.electronAPI.devFreshWindow().then(() => setOpened(true)) }}>Open a fresh-install window</OptionBtn>
      </ButtonRow>
      {opened && <div>Opening… it takes a few seconds. Close it like any window when you're done.</div>}
    </div>
  )
}
export const RESET_DEV_ICONS = { library: Trash2, fresh: AppWindow }
