// ── Finds a song's bars on its own processor core, so playing never stutters ──
// Answers in three steps, each with everything so far: the first bars (about a
// second), the places to check, then the other choices. finderClient.ts drives it.
import { findTiming, type FNote } from './finder'
import { listenAgain, withSureMarks } from './sure'
import { otherChoices } from './choices'
import { barsOf, hitsOf, type FoundBars } from './bars'

export interface FixJob { id: number; notes: FNote[] }
export type FixStage = 'first' | 'marked' | 'all'
export interface FixReply { id: number; stage: FixStage; choices: FoundBars[] }

self.onmessage = (e: MessageEvent<FixJob>) => {
  const { id, notes } = e.data
  const send = (stage: FixStage, choices: FoundBars[]) => self.postMessage({ id, stage, choices } satisfies FixReply)
  let have: FoundBars[] = []
  try {
    const res = findTiming(notes)
    if (!res) { send('all', []); return }
    const hits = hitsOf(notes)
    have = [barsOf(res, hits, false)]
    send('first', have)
    const heard = listenAgain(notes)
    have = [barsOf(withSureMarks(notes, res, heard), hits, true)]
    send('marked', have)
    have = [...have, ...otherChoices(notes, res).map(c => barsOf(withSureMarks(notes, c, heard, true), hits, true))]
  } catch (err) { console.warn('[Orfeo] finding the bars stopped early:', err) }
  send('all', have)
}
