import { useEffect } from 'react'
import { ListMusic, X } from 'lucide-react'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { libraryDisplayName } from '../../utils/libraryNames'
import { openQueueAt } from '../../utils/queueControl'
import { useQueueView, useShownQueue } from '../../practice/queueViewState'
import { usePractice, prepareFromPractice, startTrial, trialHands, leavePractice } from '../../practice/practiceMode'
import { reasonText } from './PracticeButton'
import { songTitle } from '../../utils/songTitle'
import { useSongVersions, hasVersionSwitch, switchVersion, VERSION_KINDS, type VersionKind } from '../../practice/songVersions'
import { AMBER, featLabel, UNDER_HEADER, useDragAnywhere } from './practiceBar'

// ── Practice mode with no song ready to practise open: pick one from the
// practice queue (also in the header's Playlist). Says why the open song can't
// be practised, when one is open. ─────────────────────────────────────────────
export default function PracticePickSong() {
  const songReady = usePractice(s => s.songReady)
  const notReady = usePractice(s => s.notReady)
  const paths = useStore(s => s.queue.paths)
  const index = useStore(s => s.queue.index)
  // the songs of the playlist's view (Lessons, or To prepare): the same ones the Playlist shows
  const view = useQueueView()
  const shown = useShownQueue(view)
  const songFirst = useStore(s => s.librarySongFirst)
  const open = useStore(s => s.midi?.fileName ?? null)
  // a song that isn't a lesson can still be tried as it is (its piano or keyboard part)
  const canTry = !!open && notReady !== null && notReady !== 'no-keyboard' && notReady !== 'off' && notReady !== 'editing' && !!trialHands()
  const { off, dragProps } = useDragAnywhere('pick-a-song')
  // another version of this song that is ready (practice/songVersions.ts): one click back to it
  const versions = useSongVersions()
  const readyOthers = hasVersionSwitch(versions) ? VERSION_KINDS.filter(k => k !== versions.current && versions.kinds[k]?.ready) : []
  const practiseOther: Record<VersionKind, string> = { written: t`Practise it as written`, easier: t`Practise the easier version`, tune: t`Practise the version with the tune` }
  // × or Esc: out of practice mode, back to the song in plain playback. The card
  // shows only when nothing here can be played, so staying would leave an empty
  // practice screen (25. 11., the user: a dropped song with no piano, no way out)
  useEffect(() => {
    if (songReady) return
    const onKey = (e: KeyboardEvent) => {
      // not while a tour, a menu or a dialog takes the Esc
      if (e.key !== 'Escape' || e.defaultPrevented || useStore.getState().tourActive || document.querySelector('[aria-modal="true"]')) return
      e.preventDefault(); leavePractice()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [songReady])
  if (songReady) return null
  return (
    <div {...dragProps} role="dialog" aria-label={t`Pick a song to practise`} className="orfeo-modal-glow app-no-drag" style={{
      position: 'fixed', top: UNDER_HEADER + 40 + off.y, left: `calc(50% + ${off.x}px)`, transform: 'translateX(-50%)', cursor: 'grab', zIndex: 950, width: 440,
      maxHeight: `calc(100vh - ${UNDER_HEADER + 200}px)`, overflowY: 'auto', boxSizing: 'border-box', padding: '14px 0 8px',
      background: 'var(--bg-tooltip)', border: '1px solid var(--accent-amber-strong)', borderRadius: 'var(--radius-md)',
      '--_modal-shadow': 'var(--elevation-popover)',
    } as React.CSSProperties}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px 8px' }}>
        <ListMusic size={18} strokeWidth={1.6} color={AMBER} />
        <span style={featLabel}>{t`Pick a song to practise`}</span>
        <button onClick={() => leavePractice()} aria-label={t`Leave practice mode`} title={t`Leave practice mode (Esc)`} style={{ marginLeft: 'auto', background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}><X size={14} /></button>
      </div>
      {open && notReady && (
        <div style={{ padding: '0 16px 10px', fontSize: 12, lineHeight: 1.45, color: 'var(--text-muted)' }}>
          {(() => {
            const title = songTitle(open)
            return notReady === 'no-piano' ? t`This song (${title}) has no piano part yet.`
              : notReady === 'too-many' ? t`This song (${title}) has several piano tracks, and a lesson is one piano split into a left and a right hand.`
              : notReady === 'messy' ? t`In this song (${title}) the piano's notes are doubled, or repeat faster than a hand can play.`
              : notReady === 'prepare' ? t`In this song (${title}) the piano isn't split into two hands yet.`
              : notReady === 'check' ? t`In this song (${title}) Orfeo has split the piano into two hands, but nobody has checked them yet.`
              : <>{t`${title} can't be practised yet.`} {reasonText(notReady)}</>
          })()}
          {((notReady !== 'prepare' && notReady !== 'check' && !canTry)
            || canTry
            || (notReady === 'prepare' || notReady === 'check' || notReady === 'no-piano' || notReady === 'too-many' || notReady === 'messy')) && (
            <ul style={{ margin: '6px 0 0', paddingLeft: 16, display: 'grid', rowGap: 2 }}>
              {notReady !== 'prepare' && notReady !== 'check' && !canTry && (
                <li>{t`Play it outside practice mode: back to the Playback Editor, where the song simply plays.`}</li>
              )}
              {canTry && (
                <li>{t`Try it as it is: play it now with Orfeo's guess at the hands. Nothing is kept.`}</li>
              )}
              {(notReady === 'prepare' || notReady === 'check' || notReady === 'no-piano' || notReady === 'too-many' || notReady === 'messy') && (
                <li>{t`Make it a lesson: opens the Lesson arranger, which takes you through it step by step.`}</li>
              )}
            </ul>
          )}
          {notReady !== 'prepare' && notReady !== 'check' && !canTry && (
            <div style={{ marginTop: 8 }}>
              <button onClick={() => leavePractice()}
                style={{
                  padding: '4px 12px', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                  border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: AMBER,
                }}>{t`Play it outside practice mode`}</button>
            </div>
          )}
          {(notReady === 'prepare' || notReady === 'check' || notReady === 'no-piano' || notReady === 'too-many' || notReady === 'messy' || canTry) && (
            <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {canTry && (
                <button onClick={() => { startTrial() }}
                  title={t`Play it now with Orfeo's guess at the hands: both hands, no score, nothing kept. Afterwards Orfeo says what makes it a lesson.`}
                  style={{
                    padding: '4px 12px', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                    border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: AMBER,
                  }}>{t`Try it as it is`}</button>
              )}
              {(notReady === 'prepare' || notReady === 'check' || notReady === 'no-piano' || notReady === 'too-many' || notReady === 'messy') && <button onClick={() => { prepareFromPractice() }}
                style={{
                  padding: '4px 12px', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600,
                  cursor: 'pointer', border: 'none',
                  background: AMBER, color: 'var(--text-near-black)',
                }}>{t`Make it a lesson`}</button>}
            </div>
          )}
          {readyOthers.length > 0 && (
            <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {readyOthers.map(k => (
                <button key={k} onClick={() => { void switchVersion(k) }}
                  style={{
                    padding: '4px 12px', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                    border: '1px solid var(--accent-amber-strong)', background: 'var(--accent-amber-subtle)', color: AMBER,
                  }}>{practiseOther[k]}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {paths.length === 0 && (
        <div style={{ padding: '0 16px 10px', fontSize: 13, color: 'var(--text-default)' }}>{reasonText('no-queue')}</div>
      )}
      {paths.length > 0 && shown.length === 0 && (
        <div style={{ padding: '0 16px 10px', fontSize: 13, lineHeight: 1.45, color: 'var(--text-default)' }}>
          {view === 'lessons'
            ? t`No lessons in your playlist yet. Open the Playlist: add the songs ready to practise, or pick one under To prepare and approve its hands.`
            : t`Nothing to prepare: every song in your playlist is a lesson.`}
        </div>
      )}
      {shown.map((i, at) => { const path = paths[i]; return (
        <button key={path} onClick={() => void openQueueAt(i, false)}
          style={{
            display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '7px 16px', border: 'none', textAlign: 'left',
            background: 'none', cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 13,
            color: i === index ? AMBER : 'var(--text-default)',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-tile)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'none' }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)', minWidth: 18, textAlign: 'right' }}>{at + 1}</span>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {libraryDisplayName(path.split(/[\\/]/).pop() ?? path, songFirst)}
          </span>
        </button>
      ) })}
    </div>
  )
}
