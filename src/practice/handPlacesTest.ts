import { mergePlaces, nextPlace, toGo, allChecked, type HandPlace } from './handPlaces'

export function runHandPlacesTest(): number {
  console.group('[handPlaces] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  const found = [{ start: 1, end: 2 }, { start: 10.0004, end: 12 }, { start: 20, end: 21 }]
  const first = mergePlaces([], found, [])
  check(first.length === 3 && first.every(p => !p.done), 'the first reading: every place, none done')
  check(mergePlaces([], found, [10000])[1].done, 'a place said right in an earlier session is still ticked')

  // "The hands are right" on the first: the count stays, the next one comes up
  const one: HandPlace[] = first.map((p, i) => ({ ...p, done: i === 0 }))
  check(one.length === 3 && toGo({ places: one, at: 0 }) === 2 && nextPlace(one, 0) === 1, 'one done: still 3 places, 2 to go, on to the second')

  // read again: the done place isn't found any more, and stays in the list
  const again = mergePlaces(one, found.slice(1), [])
  check(again.length === 3 && again[0].done && !again[1].done, 'read again: the count and the tick stay')
  // a note fixed inside the second place: it comes back shorter, split in two, or not at all
  check(mergePlaces(one, [{ start: 10.5, end: 10.9 }, { start: 11.2, end: 12 }, found[2]], []).length === 3, 'a fixed place split in two is still one place')
  check(!mergePlaces(one, [found[2]], [])[1].done, 'a fixed place Orfeo is now sure of still waits for your yes')
  // the fix makes a place Orfeo wasn't unsure of before
  const extra = mergePlaces(one, [...found, { start: 15, end: 16 }], [])
  check(extra.length === 4 && extra[2].start === 15 && !extra[2].done, 'a new place joins the list in its place in the song')

  // a place skipped earlier: round to it at the end
  const skipped: HandPlace[] = first.map((p, i) => ({ ...p, done: i !== 0 }))
  check(nextPlace(skipped, 2) === 0, 'a place skipped with › comes up again after the last one')
  const done = first.map(p => ({ ...p, done: true }))
  check(nextPlace(done, 2) === -1 && allChecked({ places: done, at: 2 }), 'all done')
  check(!allChecked({ places: [], at: 0 }) && !allChecked(undefined), 'a song with nothing to check was not "checked": it is listened to')
  check(nextPlace([], 0) === -1, 'no places: no next one')

  console.log(`  handPlaces: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
