import type { CSSProperties } from 'react'
import { BookOpen, GitBranch, Languages, MessageCircle, MessagesSquare, UsersRound } from 'lucide-react'
import { t } from '../../../utils/i18n'
import { OptionBtn } from '../controls'
import type { SettingDef } from '../types'
import { useShareHands, shareMyHands, stopSharing } from '../../../practice/shareHands'
import { WEBLATE } from './language'

export const REDDIT_URL = 'https://www.reddit.com/r/Orfeo_Piano/'
export const DISCORD_URL = 'https://discord.gg/EhtMQRgYKh'
export const GITHUB_URL = 'https://github.com/Squarebow/Orfeo'
export const MANUAL_URL = 'https://orfeo.cc/docs'
export const WEBLATE_ENGAGE = 'https://hosted.weblate.org/engage/orfeo/'

const actionBtn: CSSProperties = {
  padding: '5px 14px', borderRadius: 4, cursor: 'pointer', whiteSpace: 'nowrap',
  border: '1px solid var(--border2)', background: 'var(--bg-modal)', color: 'var(--text-inactive)',
  fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', fontWeight: 600,
}

const linkBtn: CSSProperties = {
  background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text-amber)',
  fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)', textAlign: 'left', minWidth: 0,
}

// ── Help translate: one button to Weblate, and the invitation line from the Language page ──
function HelpTranslateControl() {
  const open = (url: string) => window.electronAPI.openExternal(url)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 5 }}>
      <button type="button" onClick={() => open(WEBLATE_ENGAGE)} style={actionBtn}
        onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent-amber-strong)' }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border2)' }}>
        {t`Translate on Weblate`}
      </button>
      <div style={{ fontSize: 11, color: 'var(--text-faint)', fontFamily: 'var(--font-ui)', lineHeight: 1.45 }}>
        {t`Your language isn't listed?`}{' '}
        <button type="button" onClick={() => open(WEBLATE)} style={linkBtn}>{t`Start it on Weblate ↗`}</button>
      </div>
    </div>
  )
}

// ── Join the community: four equal tiles, in one row or two by two
// when the card is narrow (.community-tiles in index.css) ──
const TILES = [
  { name: t`GitHub`, line: t`Report a problem, ask for a feature, see what's being built.`, url: GITHUB_URL, Icon: GitBranch },
  { name: t`Reddit`, line: t`Questions, tips and songs, with other players.`, url: REDDIT_URL, Icon: MessagesSquare },
  { name: t`Discord`, line: t`Quick questions, ideas and a chat with other players.`, url: DISCORD_URL, Icon: MessageCircle },
  { name: t`User manual`, line: t`How everything works, step by step.`, url: MANUAL_URL, Icon: BookOpen },
]

const tile: CSSProperties = {
  display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4,
  background: 'var(--bg-row)', border: '1px solid var(--border2)', borderRadius: 'var(--radius-md)',
  padding: '10px 12px', color: 'var(--text-default)', fontSize: 'var(--text-xs)', fontFamily: 'var(--font-ui)',
  textAlign: 'left', cursor: 'pointer', height: '100%', boxSizing: 'border-box',
}

function JoinCommunityControl() {
  const open = (url: string) => window.electronAPI.openExternal(url)
  return (
    <div style={{ containerType: 'inline-size' }}>
      <div className="community-tiles">
        {TILES.map(({ name, line, url, Icon }) => (
          <button key={name} type="button" onClick={() => open(url)} style={tile}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent-amber-strong)' }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border2)' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-amber)', fontWeight: 600 }}>
              <Icon size={13} strokeWidth={1.5} style={{ flexShrink: 0 }} />{name}
            </span>
            <span style={{ color: 'var(--text-faint)', lineHeight: 1.45 }}>{line}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Save hands from the Library (Dev Tools since 20. 12., hidden from players for 2.0):
// the button, what it found, where it went ──
export function ShareHandsPanel() {
  const s = useShareHands()
  const found = s.staves + s.named + s.orfeo
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
      <div style={{ display: 'flex', gap: 'var(--space-1)' }}>
        {s.running
          ? <OptionBtn active={false} onClick={stopSharing}>Stop</OptionBtn>
          : <OptionBtn active={false} onClick={() => { void shareMyHands() }}>Save the hands</OptionBtn>}
      </div>
      {s.running && <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{`Looking through your Library: ${s.done} of ${s.total} songs, ${found} with two hands so far.`}</div>}
      {!s.running && s.savedTo && (
        <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
          {`${found} songs saved (${s.orfeo} you prepared in Orfeo, ${s.staves} with two staves, ${s.named} with a track for each hand), ${s.sizeKb} KB:`}
          <div style={{ fontFamily: 'var(--font-mono)', wordBreak: 'break-all', color: 'var(--text-default)' }}>{s.savedTo}</div>
        </div>
      )}
      {!s.running && s.cancelled && <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>Nothing saved.</div>}
      {!s.running && !s.savedTo && !s.cancelled && s.total > 0 && found === 0 && <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>No song in your Library has its piano as two hands yet.</div>}
    </div>
  )
}

export const COMMUNITY_DEFS: SettingDef[] = [
  { id: 'helpTranslate', icon: Languages, kind: 'choice', Control: HelpTranslateControl },
  { id: 'joinCommunity', icon: UsersRound, kind: 'choice', Control: JoinCommunityControl },
]
