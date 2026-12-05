// ── Make it easier — the Playback Editor's offer to rebuild the piano part ───
// Under the Lesson check: the arranger (practice/rebuildSave.ts) rebuilds the
// song's own piano part easier to play, or with the song's tune on top of the
// right hand; a song with no piano gets one built from the band. Saved as a new
// version, opened in place, its hands to check and approve like any prepared
// song. The song as written is never changed: the Library's right-click opens it.
import { useState, type CSSProperties } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { t } from '../../utils/i18n'
import Tooltip from '../Tooltip'
import type { ArrangeMode } from '../../practice/arranger'

export default function RebuildOffer({ hasPiano, arranged, originalName, onRebuild }: {
  /** the Lesson check found a piano part to rebuild from */
  hasPiano: boolean
  /** the open song is itself a rebuild: how it was made */
  arranged?: ArrangeMode
  originalName?: string
  /** rebuild and save; resolves with an error message, or null when done */
  onRebuild: (mode: ArrangeMode) => Promise<string | null>
}) {
  const [open, setOpen] = useState(!!arranged)
  const [busy, setBusy] = useState<ArrangeMode | null>(null)
  const [error, setError] = useState<string | null>(null)
  const line: CSSProperties = { fontFamily: 'var(--font-ui)', fontSize: 12, lineHeight: 1.4, color: 'var(--text-default)' }
  const btn = (on: boolean): CSSProperties => ({
    flexShrink: 0, padding: '2px 10px', borderRadius: 4, border: '1px solid var(--accent-amber-strong)',
    background: on ? 'var(--accent-amber-active-bg)' : 'var(--accent-amber-subtle)', color: 'var(--text-amber)', fontWeight: on ? 700 : 400,
    fontSize: 11, fontFamily: 'var(--font-ui)', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
  })
  const run = async (mode: ArrangeMode) => {
    if (busy) return
    setBusy(mode); setError(null)
    const e = await onRebuild(mode).catch(() => t`Could not rebuild this song.`)
    setBusy(null); setError(e)
  }
  const how = arranged === 'easier' ? t`easier to play` : t`with the tune on top`
  return (
    <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--bg-tile)', background: 'var(--bg-modal-header)', flexShrink: 0 }}>
      <button data-no-drag="true" onClick={() => setOpen(o => !o)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', padding: 0, cursor: 'pointer', width: '100%' }}>
        {open ? <ChevronDown size={12} color="var(--text-muted)" /> : <ChevronRight size={12} color="var(--text-muted)" />}
        <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>{t`Make it easier`}</span>
        <span style={{ fontSize: 11, fontFamily: 'var(--font-ui)', color: arranged ? 'var(--text-amber)' : 'var(--text-dim)' }}>
          {arranged ? t`rebuilt, ${how}` : hasPiano ? t`rebuild the piano part` : t`build a piano part from the band`}
        </span>
      </button>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8, paddingLeft: 18 }}>
          <div style={line}>
            {arranged
              ? t`This is the piano part rebuilt ${how}${originalName ? t` from “${originalName}”` : ''}. The song as written is unchanged: right-click this version in the Library and choose Open the original. Rebuild again to try the other way, always from the song as written.`
              : hasPiano
                ? t`Rebuilds the song's own piano part so it's easier to play: at most three keys at once in each hand, no stretch past an octave, the same note never doubled. Saved as a new version; the song as written stays as it is.`
                : t`This song has no piano part. Orfeo builds one from the band: the bass in the left hand, the chords in the right, and with the tune, the tune on top. Saved as a new version; the song as written stays as it is.`}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Tooltip title={t`Easier to play`}
              description={hasPiano || arranged
                ? t`The piano part, thinned to what two hands play comfortably: the right hand keeps its top notes, the left hand keeps its bass.`
                : t`The bass and the chords only: an accompaniment to play along with the song.`}>
              <button data-no-drag="true" style={btn(arranged === 'easier')} disabled={!!busy} onClick={() => void run('easier')}>
                {busy === 'easier' ? t`Rebuilding…` : t`Easier to play`}
              </button>
            </Tooltip>
            <Tooltip title={t`With the tune on top`}
              description={t`The song's tune (the singer, or the lead instrument) on top of the right hand, the piano's chords underneath. Where the piano already plays the tune, nothing is added.`}>
              <button data-no-drag="true" style={btn(arranged === 'tune')} disabled={!!busy} onClick={() => void run('tune')}>
                {busy === 'tune' ? t`Rebuilding…` : t`With the tune on top`}
              </button>
            </Tooltip>
            {error && <span style={{ ...line, color: 'var(--text-amber)' }}>{error}</span>}
          </div>
        </div>
      )}
    </div>
  )
}
