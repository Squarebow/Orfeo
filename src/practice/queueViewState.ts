import { useMemo } from 'react'
import { useStore } from '../store'
import { usePractice } from './practiceMode'
import { useHandPrescan, prescanKind } from './handPrescan'
import { viewIndexes, type QueueView, type SongKind } from '../utils/queueView'
import { PRACTICE_PREP_VISIBLE } from '../utils/practiceReadiness'

// ── The playlist's view for the mode you're in (utils/queueView.ts): which of
// its songs show, and which ones the arrows and the end of a song move to.
// Until 2.0 the views come with the rest of practice (dev and test builds);
// elsewhere the playlist shows all its songs, as in 1.8. ────────────────────

/** The view the playlist shows now */
export function currentQueueView(): QueueView {
  if (!PRACTICE_PREP_VISIBLE) return 'all'
  const v = useStore.getState().queueViews
  return usePractice.getState().active ? v.practice : v.playback
}

/** What a playlist song is, as the background reading found (undefined: not read yet) */
export const queueSongKind = (path: string): SongKind | undefined => prescanKind(path)

/** The playlist places of the songs a view shows (now: the current one) */
export function shownQueueIndexes(view: QueueView = currentQueueView()): number[] {
  return viewIndexes(useStore.getState().queue.paths, view, prescanKind)
}

/** The current view, following the mode and the filter */
export function useQueueView(): QueueView {
  const active = usePractice(s => s.active)
  const views = useStore(s => s.queueViews)
  if (!PRACTICE_PREP_VISIBLE) return 'all'
  return active ? views.practice : views.playback
}

/** The playlist places a view shows, kept current as songs are read and the playlist changes */
export function useShownQueue(view: QueueView): number[] {
  const paths = useStore(s => s.queue.paths)
  const kinds = useHandPrescan(s => s.kinds)
  return useMemo(() => viewIndexes(paths, view, prescanKind), [paths, view, kinds])
}

/** Sets the filter of the mode you're in */
export function setCurrentQueueView(view: QueueView): void {
  const s = useStore.getState()
  if (usePractice.getState().active) { if (view === 'lessons' || view === 'prepare') s.setQueueView('practice', view) }
  else if (view === 'songs' || view === 'lessons') s.setQueueView('playback', view)
}
