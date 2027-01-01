import { Star, Heart, X } from 'lucide-react'
import { useSupportNote, requestStoreReview, closeSupportNote } from '../hooks/useSupportNote'
import Tooltip from './Tooltip'
import { t } from '../utils/i18n'
import { DragGrip } from './DragGrip'
import { useDragAnywhere } from './Practice/practiceBar'
import { DISCORD_URL, REDDIT_URL } from './Settings/defs/community'

// ── "Enjoying Orfeo?" — a small note in the corner every 5th launch (see
// hooks/useSupportNote.ts), switchable in Settings › Appearance.
//   Store build: offers the Store's own review window — Rate Orfeo · Later ·
//     Don't show again; rating or "Don't show again" ends it for good.
//   Every other build: Review · Sponsor · Reddit · Discord, and "Disable for
//     30 days"; the × waits for the next 5th launch. ─────────────────────
const REVIEW_URL = 'https://alternativeto.net/software/orfeo/about/'
const SPONSOR_URL = 'https://ko-fi.com/squarebow'

// Reddit's logo (Simple Icons, CC0) — Lucide has no brand icons
function RedditIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 0C5.373 0 0 5.373 0 12c0 3.314 1.343 6.314 3.515 8.485l-2.286 2.286C.775 23.225 1.097 24 1.738 24H12c6.627 0 12-5.373 12-12S18.627 0 12 0Zm4.388 3.199c1.104 0 1.999.895 1.999 1.999 0 1.105-.895 2-1.999 2-.946 0-1.739-.657-1.947-1.539v.002c-1.147.162-2.032 1.15-2.032 2.341v.007c1.776.067 3.4.567 4.686 1.363.473-.363 1.064-.58 1.707-.58 1.547 0 2.802 1.254 2.802 2.802 0 1.117-.655 2.081-1.601 2.531-.088 3.256-3.637 5.876-7.997 5.876-4.361 0-7.905-2.617-7.998-5.87-.954-.447-1.614-1.415-1.614-2.538 0-1.548 1.255-2.802 2.803-2.802.645 0 1.239.218 1.712.585 1.275-.79 2.881-1.291 4.64-1.365v-.01c0-1.663 1.263-3.034 2.88-3.207.188-.911.993-1.595 1.959-1.595Zm-8.085 8.376c-.784 0-1.459.78-1.506 1.797-.047 1.016.64 1.429 1.426 1.429.786 0 1.371-.369 1.418-1.385.047-1.017-.553-1.841-1.338-1.841Zm7.406 0c-.786 0-1.385.824-1.338 1.841.047 1.017.634 1.385 1.418 1.385.785 0 1.473-.413 1.426-1.429-.046-1.017-.721-1.797-1.506-1.797Zm-3.703 4.013c-.974 0-1.907.048-2.77.135-.147.015-.241.168-.183.305.483 1.154 1.622 1.964 2.953 1.964 1.33 0 2.47-.81 2.953-1.964.057-.137-.037-.29-.184-.305-.863-.087-1.795-.135-2.769-.135Z" />
    </svg>
  )
}

// Discord's logo (Simple Icons, CC0)
function DiscordIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
    </svg>
  )
}

const btn = (primary: boolean): React.CSSProperties => ({
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  padding: '6px 12px',
  borderRadius: 'var(--radius-sm)',
  fontSize: 'var(--text-sm)',
  cursor: 'pointer',
  border: primary ? 'none' : '1px solid var(--text-inactive)',
  background: primary ? 'var(--accent-fill)' : 'transparent',
  color: primary ? 'var(--text-on-fill)' : 'var(--text-default)',
  fontWeight: primary ? 600 : 400,
  fontFamily: 'var(--font-ui)',
  whiteSpace: 'nowrap',
})

export function SupportNote() {
  const open = useSupportNote((s) => s.noteOpen)
  const store = useSupportNote((s) => s.preview?.store ?? s.store)
  const { off, dragProps } = useDragAnywhere('support-note')
  if (!open) return null
  const visit = (url: string) => { closeSupportNote('later'); window.electronAPI.openExternal(url) }
  return (
    <div
      {...dragProps}
      className="app-no-drag orfeo-modal-glow"
      role="dialog"
      aria-label={t`Enjoying Orfeo?`}
      style={{
        position: 'fixed', right: 24 - off.x, bottom: 32 - off.y, zIndex: 9900, width: store ? 340 : 400,
        background: 'var(--bg-modal)', border: '1px solid var(--border2)',
        borderRadius: 'var(--radius-lg)', padding: '14px 16px',
        '--_modal-shadow': 'var(--elevation-popover)', fontFamily: 'var(--font-ui)', cursor: 'grab',
      } as React.CSSProperties}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: 'var(--text-amber)', fontFamily: 'var(--font-ui)', fontSize: 'var(--text-sm)', fontWeight: 600 }}>
          <DragGrip />
          <Star size={13} strokeWidth={1.5} />
          {t`Enjoying Orfeo?`}
        </div>
        {!store && (
          <Tooltip title={t`Close`} oneLine placement="top">
            <button onClick={() => closeSupportNote('later')} aria-label={t`Close`}
              style={{ display: 'flex', background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: 'var(--text-muted)' }}>
              <X size={14} strokeWidth={1.5} />
            </button>
          </Tooltip>
        )}
      </div>
      {store ? (
        <>
          <div style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)', fontWeight: 400, lineHeight: 1.55 }}>
            {t`Orfeo is here to make your musical journey a little more enjoyable, one note at a time. A rating in the Microsoft Store helps other musicians find it, and it only takes a moment.`}
          </div>
          {/* long words in some languages: the last button moves to a second line */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
            <button style={btn(true)} onClick={() => void requestStoreReview()}>{t`Rate Orfeo`}</button>
            <button style={btn(false)} onClick={() => closeSupportNote('later')}>{t`Later`}</button>
            <button style={btn(false)} onClick={() => closeSupportNote('never')}>{t`Don't show again`}</button>
          </div>
        </>
      ) : (
        <>
          <div style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)', fontWeight: 400, lineHeight: 1.55 }}>
            {t`Orfeo is here to make your musical journey a little more enjoyable, one note at a time. It's free and made by one musician. Here's how you can help it grow.`}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 14 }}>
            <button style={btn(true)} onClick={() => visit(REVIEW_URL)}><Star size={13} strokeWidth={1.75} />{t`Review`}</button>
            <button style={btn(false)} onClick={() => visit(SPONSOR_URL)}><Heart size={13} strokeWidth={1.75} />{t`Sponsor`}</button>
            <button style={btn(false)} onClick={() => visit(REDDIT_URL)}><RedditIcon />{t`Reddit`}</button>
            <button style={btn(false)} onClick={() => visit(DISCORD_URL)}><DiscordIcon />{t`Discord`}</button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
            <button onClick={() => closeSupportNote('snooze')}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', textDecoration: 'underline', textUnderlineOffset: 2 }}
              onMouseEnter={e => e.currentTarget.style.color = 'var(--text-amber)'}
              onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}>
              {t`Disable for 30 days`}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
