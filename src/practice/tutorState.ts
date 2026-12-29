import { create } from 'zustand'
import { FIRST_CHOICES, startRound, type Round, type TutorAnswers, type TutorChoices } from './tutor'

// ── The Tutor's state, on its own (like reviewState.ts) so the listening, the
// key lights and the fingering can ask "is the Tutor open?" without importing it ──

interface Tutor {
  open: boolean
  test: boolean            // opened from Dev Tools: nothing kept
  choices: TutorChoices
  round: Round
  answers: TutorAnswers    // what the next note is picked by
}
export const useTutor = create<Tutor>(() => ({ open: false, test: false, choices: FIRST_CHOICES, round: startRound(null), answers: {} }))
export const tutorOpen = () => useTutor.getState().open
