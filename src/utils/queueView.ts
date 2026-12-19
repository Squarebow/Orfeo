import type { QueueState } from './practiceQueue'

// ── One playlist, two views (6. 12. 2026, the user: "one playlist, adapted to
// the mode"). The playlist is one list of songs; a filter at its top decides
// which of them you see, and the arrows, the end of a song and the Pick a song
// card follow what you see:
//   playback mode: Songs (default) | Lessons
//   practice mode: Lessons (default) | To prepare
// A lesson is a song ready to practise. To prepare: a song that can become a
// lesson but isn't one yet (a song Orfeo hasn't read yet counts here too, so
// it never goes missing). A song with no piano part, or notes no lesson can
// be made of, shows only under Songs. Songs holds what isn't a lesson yet (19.
// 12., the user: "we don't need to show the ready made lessons in the all tab"),
// so each song is in one tab. 'all' is the playlist without tabs, as in 1.8. ───────────────────────────────────────

export type QueueView = 'all' | 'songs' | 'lessons' | 'prepare'
export type SongKind = 'lesson' | 'prepare' | 'cant'
export interface QueueViews { playback: 'songs' | 'lessons'; practice: 'lessons' | 'prepare' }
export const DEFAULT_QUEUE_VIEWS: QueueViews = { playback: 'songs', practice: 'lessons' }

export function inView(view: QueueView, kind: SongKind | undefined): boolean {
  if (view === 'all') return true
  if (view === 'songs') return kind !== 'lesson'
  if (view === 'lessons') return kind === 'lesson'
  return kind !== 'lesson' && kind !== 'cant'
}

/** The places in the playlist of the songs this view shows, in playlist order */
export function viewIndexes(paths: string[], view: QueueView, kindOf: (path: string) => SongKind | undefined): number[] {
  const out: number[] = []
  paths.forEach((p, i) => { if (inView(view, kindOf(p))) out.push(i) })
  return out
}

/** Next (+1) or previous (-1) song this view shows, going round at either end;
 *  null when there's nowhere else to go. From a song the view doesn't show,
 *  the nearest shown one in that direction. */
export function stepInView(q: QueueState, shown: number[], dir: 1 | -1): number | null {
  if (shown.length === 0) return null
  const at = shown.indexOf(q.index)
  if (at === -1) {
    if (q.index < 0) return dir === 1 ? shown[0] : shown[shown.length - 1]
    const ahead = dir === 1 ? shown.find(i => i > q.index) : [...shown].reverse().find(i => i < q.index)
    return ahead ?? (dir === 1 ? shown[0] : shown[shown.length - 1])
  }
  if (shown.length === 1) return null
  return shown[(at + dir + shown.length) % shown.length]
}

/** The song after (+1) or before (-1) the current one that this view shows,
 *  without going round; null at either end (the end-of-song card) */
export function nextInView(q: QueueState, shown: number[], dir: 1 | -1): number | null {
  if (dir === -1 && q.index <= 0) return null
  const i = dir === 1 ? shown.find(k => k > q.index) : [...shown].reverse().find(k => k < q.index)
  return i ?? null
}

/** Saved views, checked */
export function restoreQueueViews(saved: unknown): QueueViews {
  const v = (saved && typeof saved === 'object' ? saved : {}) as Partial<Record<keyof QueueViews, unknown>>
  return {
    playback: v.playback === 'lessons' ? 'lessons' : 'songs',
    practice: v.practice === 'prepare' ? 'prepare' : 'lessons',
  }
}
