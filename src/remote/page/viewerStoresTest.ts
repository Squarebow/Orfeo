import { useStore } from '../../store'
import { useWaiting } from '../../practice/listen'
import { usePractice } from '../../practice/practiceMode'
import { lockMirrored, applyMirrored, SongVersions } from './viewerStores'

export function runViewerStoresTest(): number {
  console.group('[tablet viewer] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  lockMirrored()
  applyMirrored('main', { playbackState: 'playing', bpm: 120 })
  applyMirrored('waiting', { holding: false, at: null })
  applyMirrored('practice', { waitOn: true })
  check(useStore.getState().playbackState === 'playing' && usePractice.getState().waitOn === true, 'what the computer sends is shown')

  // the tablet's own copy of a practice engine (Wait, listening) can't change what's shown
  useStore.setState({ playbackState: 'paused' })
  useWaiting.setState({ holding: true, at: 3 })
  check(useStore.getState().playbackState === 'playing', `a local pause is ignored, got ${useStore.getState().playbackState}`)
  check(useWaiting.getState().holding === false, 'a local "waiting" is ignored')
  useStore.setState((s) => ({ playbackState: 'stopped', bpm: s.bpm + 10 }))
  check(useStore.getState().playbackState === 'playing' && useStore.getState().bpm === 120, 'the function form is filtered too')

  // Orfeo's own store functions write past setState: the computer's value comes back at once
  useStore.getState().setBpm(90)
  check(useStore.getState().bpm === 120, `a store function's write is undone, got ${useStore.getState().bpm}`)
  applyMirrored('main', { tracks: [{ index: 0, practicePart: true }] })
  useStore.getState().setTracks?.([{ index: 0 }] as any)
  check((useStore.getState().tracks as any)[0]?.practicePart === true, 'the piano part marked by the computer stays')

  // what belongs to the tablet itself still changes: its clock, the song it fetched, its layout
  useStore.setState({ currentTime: 12.5, keyboardTopY: 300, playbackState: 'paused' })
  check(useStore.getState().currentTime === 12.5 && useStore.getState().keyboardTopY === 300, 'the tablet’s own clock and layout still move')
  useStore.setState({ midi: { fileName: 'x.mid', tracks: [], duration: 0 } as any })
  check((useStore.getState().midi as any)?.fileName === 'x.mid', 'the fetched song is stored')

  // the computer can still change everything
  applyMirrored('main', { playbackState: 'paused' })
  applyMirrored('waiting', { holding: true, at: 4 })
  check(useStore.getState().playbackState === 'paused' && useWaiting.getState().holding, 'the computer’s pause and wait show')

  // ── song versions: a late older one is dropped; a restarted Orfeo counts from 1 again ──
  const v = new SongVersions()
  check(v.accept(1) && v.accept(5), 'newer songs taken')
  check(!v.accept(3), 'a late older one dropped')
  v.hello()   // Orfeo restarted (or the link came back): its count starts over
  check(v.accept(1), 'after a restart, song 1 is taken')
  check(v.wanted(4) && !v.wanted(1), 'a notice for a newer song is wanted, an older one not')

  console.log(`tablet viewer: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
