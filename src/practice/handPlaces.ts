// ── The places to check in the hands, one list per song ─────────────────────
// Step 2 of the Lesson arranger goes through the places Orfeo isn't sure of.
// The list is read once and stays: a place said right is ticked, never taken
// out, so "place 2 of 36" keeps its 36, and a note fixed in the note editor
// (a new version of the song, with a new key) carries the list over, with what
// was done and the place you were on (19. 12., the user's 3rd test: the count
// shrank and every fix went back to place 1).
import { create } from 'zustand'

export interface HandPlace { start: number; end: number; done: boolean }
export interface PlaceList { places: HandPlace[]; at: number }

const NEAR = 0.002   // seconds: the kept starts are whole milliseconds

/** The places found now, joined onto the ones already listed: a place that
 *  touches a listed one is that one (a fix can shorten, split or clear it).
 *  `heard`: starts (ms) kept from an earlier session as already right. */
export function mergePlaces(listed: HandPlace[], found: { start: number; end: number }[], heard: number[]): HandPlace[] {
  const out = listed.map(p => ({ ...p }))
  for (const f of found) {
    if (listed.some(p => f.start <= p.end + NEAR && f.end >= p.start - NEAR)) continue
    out.push({ start: f.start, end: f.end, done: heard.some(h => h / 1000 >= f.start - NEAR && h / 1000 <= f.end + NEAR) })
  }
  return out.sort((a, b) => a.start - b.start)
}

/** The next place still to check after `at`, round to the start; -1 when all are done */
export function nextPlace(places: HandPlace[], at: number): number {
  for (let k = 1; k <= places.length; k++) {
    const i = (at + k) % places.length
    if (!places[i].done) return i
  }
  return -1
}

export const toGo = (l: PlaceList | undefined): number => (l ? l.places.filter(p => !p.done).length : 0)
/** There were places to check and every one is said right */
export const allChecked = (l: PlaceList | undefined): boolean => !!l && l.places.length > 0 && toGo(l) === 0

// per song (its key), for the session; what's done is also kept in the prefs
// (store › handsHeard)
export const useHandPlaces = create<{ lists: Record<string, PlaceList> }>(() => ({ lists: {} }))

export const placesFor = (key: string | null): PlaceList | undefined => (key ? useHandPlaces.getState().lists[key] : undefined)
export function setPlaces(key: string, list: PlaceList | null): void {
  useHandPlaces.setState(s => {
    const lists = { ...s.lists }
    if (list) lists[key] = list; else delete lists[key]
    return { lists }
  })
}
