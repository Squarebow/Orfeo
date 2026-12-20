import { useStore } from '../store'
import { liveHandColor } from './liveHandColor'
import { HAND_LH_CSS, HAND_RH_CSS, practicePartHand, trackColorAsDrawn } from '../utils/handColors'

// The piano you'd play shows its hands by itself (handColouredTracks.ts); every
// other keyboard keeps its own colour. No switch since 25. 11.
export function runLiveHandColorTest(): number {
  console.group('[liveHandColor] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const before = useStore.getState()
  const base = '#6ec6ff'
  const notes = (n: number) => Array.from({ length: n }, (_, i) => ({ midi: 60, time: i, duration: 1, velocity: 1, hand: (i % 2 ? 'L' : 'R') as 'L' | 'R', trackIndex: 0 }))
  const piano = { index: 0, notes: notes(80), group: 'piano', isDrum: false, program: 0 }
  const organ = { index: 1, notes: notes(80).map(n => ({ ...n, trackIndex: 1 })), group: 'organ', isDrum: false, program: 16 }
  useStore.setState({
    midi: { ...(before.midi ?? {}), tracks: [piano, organ] } as any,
    tracks: [{ index: 0, color: base, group: 'piano', isDrum: false, program: 0 }, { index: 1, color: base, group: 'organ', isDrum: false, program: 16 }] as any,
    noteEditorActive: false,
  })
  check(liveHandColor({ hand: 'L', trackIndex: 0 }, base, false) === HAND_LH_CSS, 'the piano: left hand colour')
  check(liveHandColor({ hand: 'R', trackIndex: 0 }, base, false) === HAND_RH_CSS, 'the piano: right hand colour')
  check(trackColorAsDrawn('#f5d000', [{ hand: 'R' }, { hand: 'R' }]) === HAND_RH_CSS && trackColorAsDrawn('#cb636c', [{ hand: 'L' }]) === HAND_LH_CSS, 'the track list shows a hand track in its hand colour')
  check(trackColorAsDrawn('#f5d000', [{ hand: 'R' }, { hand: 'L' }]) === '#f5d000' && trackColorAsDrawn('#f5d000', [{}]) === '#f5d000' && trackColorAsDrawn('#f5d000', undefined) === '#f5d000', 'any other track keeps its own colour')
  check(liveHandColor({ hand: 'L', trackIndex: 1 }, base, false) === base, 'an organ beside it: its own colour')
  check(liveHandColor({ hand: 'L', trackIndex: 1 }, base, true) === HAND_LH_CSS, 'a one-hand track keeps its hand colour anywhere')
  check(liveHandColor({ trackIndex: 0 }, base, false) === base, 'a note with no hand keeps the track colour')
  check(liveHandColor({ hand: 'L' }, base, false) === base, 'a note from no track: its own colour')
  // no piano: the keyboard part shows its hands
  useStore.setState({ midi: { ...(before.midi ?? {}), tracks: [organ] } as any })
  check(liveHandColor({ hand: 'R', trackIndex: 1 }, base, false) === HAND_RH_CSS, 'no piano: the organ shows its hands')
  // practice mode: the part's hand on a one-hand track; each note's own hand on a part holding both
  check(practicePartHand('R', { hand: 'L' }, true) === 'R', 'practice, one-hand track: the hand of the part')
  check(practicePartHand('R', { hand: 'L' }, false) === 'L', 'practice, both hands in one track: each note shows its own hand, like the keys')
  check(practicePartHand('L', {}, false) === 'L', 'practice, a note with no hand: the hand of the part')
  check(practicePartHand(undefined, { hand: 'L' }, false) === undefined, 'not your part: no override')
  // practice mode with four pianos: the part's keys light in the hand colours, the band's don't
  useStore.setState({ practiceActive: true, tracks: [{ index: 0, color: base, practicePart: true, practiceHand: 'R' }, { index: 1, color: base }] as any })
  check(liveHandColor({ hand: 'L', trackIndex: 0 }, base, false) === HAND_LH_CSS, 'practice: a part with both hands lights each note in its own hand')
  check(liveHandColor({ trackIndex: 0 }, base, false) === HAND_RH_CSS, "practice: a note with no hand takes the part's")
  check(liveHandColor({ hand: 'L', trackIndex: 0 }, base, true) === HAND_RH_CSS, 'practice: a one-hand part keeps the hand it asks for')
  check(liveHandColor({ trackIndex: 1 }, base, false) === base, 'practice: the band keeps its own colour')
  useStore.setState({ practiceActive: before.practiceActive })
  useStore.setState({ midi: before.midi, tracks: before.tracks, noteEditorActive: before.noteEditorActive })

  console.log(`liveHandColor: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
