import type { ParsedMidi } from '../../types'
import { notesFor, type FoundBars } from './bars'
import type { FixReply, FixStage } from './fixTiming.worker'

// ── Asks the worker for a song's bars, and remembers the last few songs, so a
// song marked with the amber dot is ready the moment the panel opens. ─────────
export interface Found { stage: FixStage | 'finding'; choices: FoundBars[]; ms: number }
type Listener = (f: Found) => void

const KEEP = 6
const found = new Map<string, Found>()
let worker: Worker | null = null
let job: { id: number; key: string; at: number } | null = null
let nextId = 1
let listener: { key: string; fn: Listener } | null = null

/** One reading per song as it's laid out now (skipped empty bars move every note) */
export const findKey = (midi: ParsedMidi, songKey: string) => `${songKey}|${(midi._leadSec ?? 0).toFixed(3)}`

function store(key: string, f: Found) {
  found.delete(key); found.set(key, f)
  while (found.size > KEEP) found.delete(found.keys().next().value!)
  if (listener?.key === key) listener.fn(f)
}

function stop() { worker?.terminate(); worker = null; job = null }

function fail(key: string) {
  stop()
  const had = found.get(key)
  // what was found so far still stands
  store(key, { stage: 'all', choices: had?.choices ?? [], ms: had?.ms ?? 0 })
}

async function start(midi: ParsedMidi, key: string) {
  stop()   // an earlier song still being read is no longer wanted
  const mine = { id: nextId++, key, at: performance.now() }
  job = mine
  store(key, { stage: 'finding', choices: [], ms: 0 })
  try {
    const { default: Ctor } = await import('./fixTimingWorkerCtor')
    if (job !== mine) { found.delete(key); return }
    worker = new Ctor()
    worker.onmessage = (e: MessageEvent<FixReply>) => {
      if (job !== mine || e.data.id !== mine.id) return
      store(key, { stage: e.data.stage, choices: e.data.choices, ms: Math.round(performance.now() - mine.at) })
      if (e.data.stage === 'all') stop()
    }
    worker.onerror = () => { if (job === mine) fail(key) }
    worker.postMessage({ id: mine.id, notes: notesFor(midi) })
  } catch { if (job === mine) fail(key) }
}

/** Get a song's bars ready, unless they are or are on their way */
export function prepareBars(midi: ParsedMidi, songKey: string) {
  const key = findKey(midi, songKey), f = found.get(key)
  if (f && (f.stage === 'all' || job?.key === key)) return
  void start(midi, key)
}

/** Follow a song's bars as they come in: `fn` is called at once with what's there */
export function followBars(midi: ParsedMidi, songKey: string, fn: Listener): () => void {
  const key = findKey(midi, songKey), mine = { key, fn }
  prepareBars(midi, songKey)
  listener = mine
  const f = found.get(key)
  if (f) fn(f)
  return () => { if (listener === mine) listener = null }
}

export const lastFound = (midi: ParsedMidi, songKey: string) => found.get(findKey(midi, songKey)) ?? null
export function forgetFound() { stop(); found.clear() }
