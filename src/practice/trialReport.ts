// ── Why a song isn't a lesson yet, in words (Try it as it is) ───────────────
// After trying a song as it is, the trial card (PracticeTrialCard.tsx) says
// what's missing, what that holds back, what the Lesson check found, and what
// to do, with the button that does it.
import { useStore } from '../store'
import { t } from '../utils/i18n'
import { currentSongPractice, currentSongCheck } from './practiceMode'
import { problemText, suggestionText } from '../components/MidiEditor/LessonCheck'

export interface TrialReport {
  /** what the song is, as a lesson sees it */
  why: string
  /** what Orfeo's Lesson check found, as it says it */
  found: string[]
  /** the next step */
  todo: string
  /** which button does it */
  action: 'prepare' | 'lesson-check' | null
  /** the piano is split already: the button checks the hands */
  checking?: boolean
}

export function trialReport(): TrialReport | null {
  const s = useStore.getState()
  const st = currentSongPractice()
  if (!s.midi || !st || st.state === 'ready' || st.state === 'one-hand') return null
  const plain = (i: number) => {
    const ts = s.tracks.find(x => x.index === i)
    return (ts?.trackName || s.midi?.tracks.find(x => x.index === i)?.name || t`track ${i + 1}`).trim()
  }
  // tracks with the same name are told apart by their number in the Tracks panel
  const name = (i: number) => {
    const n = plain(i)
    return s.tracks.some(x => x.index !== i && plain(x.index) === n) ? `${n} (${t`track ${i + 1}`})` : n
  }
  let why: string
  let todo: string
  let action: TrialReport['action']
  if (st.state === 'prepare') {
    why = st.tracks.length === 1
      ? (st.passages > 0
        ? t`The piano is one track with both hands in it, so Orfeo guessed which hand plays each note, and isn't sure in ${st.passages} places.`
        : t`The piano is one track with both hands in it: Orfeo is sure of its guess, but nobody has checked it yet.`)
      : t`The piano comes as two parts that aren't the two hands, so Orfeo guessed the hands across both.`
    todo = t`Click Make it a lesson to open the Lesson arranger: it splits the piano into your two hands, you listen to the places Orfeo isn't sure of, then Approve. You come back here, at this bar.`
    action = 'prepare'
  } else if (st.state === 'check') {
    why = !st.split
      ? (st.passages > 0
        ? t`The piano comes as two tracks, one for each hand, but nobody has listened to them here yet, and Orfeo isn't sure in ${st.passages} places.`
        : t`The piano comes as two tracks, one for each hand, but nobody has listened to them here yet.`)
      : st.passages > 0
        ? t`Orfeo split the piano into its two hands, but nobody has checked them yet, and it isn't sure in ${st.passages} places.`
        : t`Orfeo split the piano into its two hands and is sure of its guess, but nobody has checked it yet.`
    todo = t`Click Make it a lesson to open the Lesson arranger: it takes you through the places Orfeo isn't sure of, you fix any note in the wrong hand, then Approve. You come back here, at this bar.`
    action = 'prepare'
  } else if (st.reason === 'too-many') {
    why = t`This song has ${st.pianos} piano tracks. A lesson is exactly two: the piano's left hand and right hand.`
    todo = t`Click Make it a lesson to open the Lesson arranger: it suggests which piano parts to keep and which to leave out. Change any, then on to the hands.`
    action = 'prepare'
  } else if (st.reason === 'messy') {
    why = t`The piano's notes are doubled, or repeated faster than a hand can play, all the way through: the file itself is faulty.`
    todo = t`Click Make it a lesson to open the Lesson arranger: it can arrange the piano part afresh, easier to play, with clean notes.`
    action = 'prepare'
  } else {
    why = t`There's no piano part in this song: you're trying its keyboard part instead.`
    todo = t`Click Make it a lesson to open the Lesson arranger: it can give a track the piano sound, or arrange the song for piano from the band.`
    action = 'prepare'
  }
  const check = currentSongCheck()
  const found = check ? [...(check.chopped?.length ? [t`Long notes are chopped into rows of short ones. The Lesson arranger joins them into held notes.`] : []), ...check.problems.map(problemText), ...check.suggestions.map(x => suggestionText(x, name))].slice(0, 5) : []
  return { why, found, todo, action, checking: st.state === 'check' }
}
