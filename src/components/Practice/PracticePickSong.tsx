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
import { cardText, cardSection, cardDivider, btnMain, btnSecond, btnSmall } from '../LessonArranger/cardStyles'
import { DragGrip } from '../DragGrip'
import { openTutor } from '../../practice/tutorSession'

// ── Practice mode with no song ready to practise open: pick one from the
// practice queue (also in the header's Playlist). Says why the open song can't
// be practised, when one is open. ─────────────────────────────────────────────
export default function PracticePickSong() {
  const songReady = usePractice(s => s.songReady)
  const notReady = usePractice(s => s.notReady)
  const paths = useStore(s => s.queue.paths)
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
  const practiseOther: Record<VersionKind, string> = { written: t`Practise the original`, easier: t`Practise the Simple piano version`, tune: t`Practise the Melody on top version` }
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
      position: 'fixed', top: UNDER_HEADER + 40 + off.y, left: `calc(50% + ${off.x}px)`, transform: 'translateX(-50%)', cursor: 'grab', zIndex: 950, width: 540,
      maxHeight: `calc(100vh - ${UNDER_HEADER + 200}px)`, overflowY: 'auto', boxSizing: 'border-box', padding: '14px 0 8px',
      background: 'var(--bg-tooltip)', border: '1px solid var(--accent-amber-strong)', borderRadius: 'var(--radius-md)',
      '--_modal-shadow': 'var(--elevation-popover)',
    } as React.CSSProperties}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px 8px' }}>
        <DragGrip />
        <ListMusic size={18} strokeWidth={1.6} color={AMBER} />
        <span style={{ ...featLabel, fontSize: 13 }}>{t`Pick a song to practise`}</span>
        <button onClick={() => leavePractice()} aria-label={t`Leave practice mode`} title={t`Leave practice mode (Esc)`} style={{ marginLeft: 'auto', background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}><X size={14} /></button>
      </div>
      {open && notReady && (() => {
        const title = songTitle(open)
        const lesson = notReady === 'prepare' || notReady === 'check' || notReady === 'no-piano' || notReady === 'too-many' || notReady === 'messy'
        const outside = notReady !== 'prepare' && notReady !== 'check' && !canTry
        // the reason in one sentence, its fact in bold (17. 12., the user)
        const why = notReady === 'no-piano' ? <>{t`This song (${title}) `}<b>{t`has no piano part yet`}</b>.</>
          : notReady === 'too-many' ? <>{t`This song (${title}) `}<b>{t`has several piano tracks`}</b>{t`, and a lesson is one piano split into a left and a right hand.`}</>
          : notReady === 'messy' ? <>{t`In this song (${title}) `}<b>{t`the piano's notes are doubled`}</b>{t`, or repeat faster than a hand can play.`}</>
          : notReady === 'prepare' ? <>{t`In this song (${title}) `}<b>{t`the piano isn't split into two hands yet`}</b>.</>
          : notReady === 'check' ? <>{t`In this song (${title}) Orfeo has split the piano into two hands, but `}<b>{t`nobody has checked them yet`}</b>.</>
          : <>{t`${title} can't be practised yet.`} {reasonText(notReady)}</>
        const buttons = [
          outside && <button key="out" onClick={() => leavePractice()} style={btnSecond}>{t`Play in Playback Editor`}</button>,
          canTry && <button key="try" onClick={() => { startTrial() }} title={t`Play it now with Orfeo's guess at the hands: both hands, no score, nothing kept. Afterwards Orfeo says what makes it a lesson.`} style={btnSecond}>{t`Play it as it is`}</button>,
          lesson && <button key="lesson" onClick={() => { prepareFromPractice() }} style={btnMain}>{t`Make it a lesson`}</button>,
        ].filter(Boolean)
        return (
          <div style={{ padding: '0 18px 12px', display: 'grid', rowGap: 10 }}>
            <div style={cardText}>{why}</div>
            <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', rowGap: 3, ...cardText }}>
              {outside && <li><b>{t`Play in Playback Editor`}</b>{t`: outside practice mode, where the song simply plays.`}</li>}
              {canTry && <li><b>{t`Play it as it is`}</b>{t`: both hands now, with Orfeo's guess at the hands. Nothing is kept.`}</li>}
              {lesson && <li><b>{t`Make it a lesson`}</b>{t`: opens the Lesson arranger, which takes you through it step by step.`}</li>}
            </ul>
            {/* the buttons in one row, all the same size */}
            {buttons.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: `repeat(${buttons.length}, minmax(0,1fr))`, gap: 10 }}>{buttons}</div>}
            {readyOthers.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${readyOthers.length}, minmax(0,1fr))`, gap: 10 }}>
                {readyOthers.map(k => <button key={k} onClick={() => { void switchVersion(k) }} style={btnSecond}>{practiseOther[k]}</button>)}
              </div>
            )}
            <div style={cardDivider} />
          </div>
        )
      })()}
      {paths.length > 0 && <div style={{ ...cardSection, color: 'var(--text-default)', marginTop: 0, padding: '0 18px 6px' }}>{t`Songs you can practise as lessons`}</div>}
      {paths.length === 0 && (
        <div style={{ padding: '0 18px 10px', ...cardText }}>{reasonText('no-queue')}</div>
      )}
      {paths.length > 0 && shown.length === 0 && (
        <div style={{ padding: '0 18px 10px', ...cardText }}>
          {view === 'lessons'
            ? t`No lessons in your playlist yet. Open the Playlist: add the songs ready to practise, or pick one under To prepare and approve its hands.`
            : t`Nothing to prepare: every song in your playlist is a lesson.`}
        </div>
      )}
      {shown.map((i, at) => { const path = paths[i]; return (
        <button key={path} onClick={() => void openQueueAt(i, false)}
          style={{
            display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '7px 16px', border: 'none', textAlign: 'left',
            background: 'none', cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 14,
            color: 'var(--text-default)',   // white, the open song too: only the card's icon and title are amber (the user)
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-tile)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'none' }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)', minWidth: 18, textAlign: 'right' }}>{at + 1}</span>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {libraryDisplayName(path.split(/[\\/]/).pop() ?? path, songFirst)}
          </span>
        </button>
      ) })}
      <div style={{ ...cardDivider, margin: '6px 18px' }} />
      <button onClick={() => openTutor()} style={{ ...btnSmall, margin: '4px 18px 8px' }}>{t`Learn to read notes with the Tutor`}</button>
    </div>
  )
}
