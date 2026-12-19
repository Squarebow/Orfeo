import { inView, viewIndexes, stepInView, nextInView, restoreQueueViews, type SongKind } from './queueView'

export function runQueueViewTest(): number {
  console.group('[queueView] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

  // which songs each view shows
  check(inView('all', 'cant') && inView('all', undefined), 'All shows every song')
  check(inView('songs', 'prepare') && inView('songs', 'cant') && inView('songs', undefined) && !inView('songs', 'lesson'), 'Songs: everything that is no lesson yet')
  check(inView('lessons', 'lesson') && !inView('lessons', 'prepare') && !inView('lessons', undefined), 'Lessons: only songs ready to practise')
  check(inView('prepare', 'prepare') && inView('prepare', undefined) && !inView('prepare', 'lesson') && !inView('prepare', 'cant'),
    'To prepare: songs that can become lessons, and songs not read yet; never lessons or songs with no piano')

  const kinds: Record<string, SongKind> = { a: 'lesson', b: 'prepare', c: 'lesson', d: 'cant', e: 'lesson' }
  const paths = ['a', 'b', 'c', 'd', 'e']
  const kindOf = (p: string) => kinds[p]
  const lessons = viewIndexes(paths, 'lessons', kindOf)
  check(eq(lessons, [0, 2, 4]), `lessons in playlist order, got ${lessons}`)
  check(eq(viewIndexes(paths, 'prepare', kindOf), [1]), 'to prepare')
  check(eq(viewIndexes(paths, 'songs', kindOf), [1, 3]), 'songs: the rest, so every song is in one tab')
  check(eq(viewIndexes(paths, 'all', kindOf), [0, 1, 2, 3, 4]), 'all')

  // the arrows: through the shown songs, going round
  check(stepInView({ paths, index: 0 }, lessons, 1) === 2, 'next lesson skips the song to prepare')
  check(stepInView({ paths, index: 4 }, lessons, 1) === 0, 'after the last lesson, the first')
  check(stepInView({ paths, index: 0 }, lessons, -1) === 4, 'before the first lesson, the last')
  check(stepInView({ paths, index: -1 }, lessons, 1) === 0 && stepInView({ paths, index: -1 }, lessons, -1) === 4, 'nothing played yet: first or last')
  check(stepInView({ paths, index: 1 }, lessons, 1) === 2 && stepInView({ paths, index: 1 }, lessons, -1) === 0, 'from a song not shown: the nearest shown one that way')
  check(stepInView({ paths, index: 3 }, [0, 2], 1) === 0, 'from past the last shown one: round to the first')
  check(stepInView({ paths, index: 2 }, [2], 1) === null, 'one shown song, already open: nowhere to go')
  check(stepInView({ paths, index: 0 }, [], 1) === null, 'nothing shown: nowhere to go')

  // the end of a song: the next shown one, no going round
  check(nextInView({ paths, index: 0 }, lessons, 1) === 2, 'the next lesson after this one')
  check(nextInView({ paths, index: 4 }, lessons, 1) === null, 'the last lesson: the playlist is done')
  check(nextInView({ paths, index: 1 }, lessons, 1) === 2, 'from a song to prepare: the next lesson')

  // kept between starts
  check(eq(restoreQueueViews({ playback: 'lessons', practice: 'prepare' }), { playback: 'lessons', practice: 'prepare' }), 'kept views come back')
  check(eq(restoreQueueViews(undefined), { playback: 'songs', practice: 'lessons' }), 'nothing kept: Songs in playback, Lessons in practice')
  check(eq(restoreQueueViews({ playback: 'prepare', practice: 'all' }), { playback: 'songs', practice: 'lessons' }), 'a view that does not belong to the mode: its default')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
