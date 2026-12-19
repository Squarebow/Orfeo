// ── Join notes: a long note chopped into many short ones becomes one note ───
// Some files arrive with a long note chopped into many short ones that follow
// straight on (GitHub #65). Join makes them one held note again. Only on
// request, never on opening a file, because a really repeated note looks the
// same. ──────────────────────────────────────────────────────────────────────
import type { Track } from '@tonejs/midi'
import type { ToneNote, NoteCommand } from './noteEditorCommands'

/** The biggest silence joined over: a 32nd note. Chopped pieces touch or nearly
 *  touch; with a sixteenth, real repeated eighth notes were joined too. */
export const joinGapTicks = (ppq: number): number => ppq / 8

/** Runs of 2+ notes on one key, each starting no later than `maxGap` ticks after the sound so far has ended (touching, overlapping or a small gap). */
export function joinRuns<T extends { midi: number; ticks: number; durationTicks: number }>(notes: T[], maxGap: number): T[][] {
  const sorted = [...notes].sort((a, b) => a.midi - b.midi || a.ticks - b.ticks)
  const runs: T[][] = []
  let run: T[] = []
  let runKey = -1
  let runEnd = -Infinity
  for (const n of sorted) {
    const end = n.ticks + n.durationTicks
    if (run.length > 0 && n.midi === runKey && n.ticks - runEnd <= maxGap) {
      run.push(n)
      if (end > runEnd) runEnd = end
    } else {
      if (run.length >= 2) runs.push(run)
      run = [n]
      runKey = n.midi
      runEnd = end
    }
  }
  if (run.length >= 2) runs.push(run)
  return runs
}

// ── Put a notes array back in exact order without splice(...spread) ───────────
// Spread into splice overflows the stack on huge arrays; a simple write loop
// and length assignment keeps object identity and stays safe at any size.
function writeNotesInPlace(target: ToneNote[], snapshot: ToneNote[]) {
  for (let i = 0; i < snapshot.length; i++) target[i] = snapshot[i]
  target.length = snapshot.length
}

// ── One undoable step over any number of tracks. null when nothing can be joined. ──
export function cmdJoinNotes(byTrack: Map<Track, ToneNote[]>, ppq: number): (NoteCommand & { kept: ToneNote[]; removed: ToneNote[] }) | null {
  const maxGap = joinGapTicks(ppq)
  const plans: {
    track: Track
    kept: { note: ToneNote; origDurationTicks: number; newDurationTicks: number }[]
    removed: ToneNote[]
    before: ToneNote[] | null
  }[] = []
  const kept: ToneNote[] = []
  const removed: ToneNote[] = []
  let noteCount = 0
  let runCount = 0

  for (const [track, notes] of byTrack) {
    const runs = joinRuns(notes, maxGap)
    if (!runs.length) continue
    const plan = { track, kept: [] as { note: ToneNote; origDurationTicks: number; newDurationTicks: number }[], removed: [] as ToneNote[], before: null as ToneNote[] | null }
    for (const run of runs) {
      const first = run[0]
      let maxEnd = first.ticks + first.durationTicks
      for (let i = 1; i < run.length; i++) {
        const end = run[i].ticks + run[i].durationTicks
        if (end > maxEnd) maxEnd = end
      }
      plan.kept.push({ note: first, origDurationTicks: first.durationTicks, newDurationTicks: maxEnd - first.ticks })
      kept.push(first)
      for (let i = 1; i < run.length; i++) {
        plan.removed.push(run[i])
        removed.push(run[i])
      }
      noteCount += run.length
      runCount++
    }
    plans.push(plan)
  }

  if (!plans.length) return null

  return {
    description: `Join ${noteCount} notes into ${runCount}`,
    touched: kept,
    kept,
    removed,

    apply() {
      for (const plan of plans) {
        const arr = plan.track.notes
        plan.before = arr.slice()
        for (const k of plan.kept) k.note.durationTicks = k.newDurationTicks
        const drop = new Set(plan.removed)
        let write = 0
        for (let i = 0; i < arr.length; i++) {
          const n = arr[i]
          if (!drop.has(n)) arr[write++] = n
        }
        arr.length = write
      }
    },

    revert() {
      for (const plan of plans) {
        for (const k of plan.kept) k.note.durationTicks = k.origDurationTicks
        if (plan.before) writeNotesInPlace(plan.track.notes, plan.before)
      }
    },
  }
}

// ── cmdChopNotes — dev tool: chop long notes into sixteenths ──────────────────
interface ChopPiece {
  midi: number
  ticks: number
  durationTicks: number
  velocity: number
  noteOffVelocity: number
  hand: unknown
  handConfidence: unknown
  handSource: unknown
}
interface ChopPlan {
  track: Track
  chopped: { note: ToneNote; origDurationTicks: number }[]
  specs: ChopPiece[]
  before: ToneNote[] | null
  after: ToneNote[] | null
  added: ToneNote[] | null
}

/** Chops every note longer than a sixteenth (or `pieceLen` ticks) into pieces that long, as a damaged file would arrive. */
export function cmdChopNotes(tracks: Track[], ppq: number, pieceLen = ppq / 4): NoteCommand | null {
  const plans: ChopPlan[] = []
  let choppedCount = 0

  for (const track of tracks) {
    const chopped: { note: ToneNote; origDurationTicks: number }[] = []
    const specs: ChopPiece[] = []
    for (const note of track.notes) {
      if (!(note.durationTicks > pieceLen)) continue
      chopped.push({ note, origDurationTicks: note.durationTicks })
      choppedCount++
      const end = note.ticks + note.durationTicks
      const src = note as any
      let pieceStart = note.ticks + pieceLen
      while (pieceStart < end) {
        const remaining = end - pieceStart
        if (remaining < 1) break
        specs.push({
          midi: note.midi,
          ticks: pieceStart,
          durationTicks: Math.min(pieceLen, remaining),
          velocity: note.velocity,
          noteOffVelocity: note.noteOffVelocity ?? 0,
          hand: src.hand,
          handConfidence: src.handConfidence,
          handSource: src.handSource,
        })
        pieceStart += pieceLen
      }
    }
    if (chopped.length) plans.push({ track, chopped, specs, before: null, after: null, added: null })
  }

  if (!plans.length) return null

  return {
    description: `Chop ${choppedCount} notes`,

    apply() {
      for (const plan of plans) {
        const arr = plan.track.notes
        plan.before = arr.slice()
        if (plan.added === null) {
          for (const c of plan.chopped) c.note.durationTicks = pieceLen
          for (const spec of plan.specs) {
            plan.track.addNote({
              midi: spec.midi,
              ticks: spec.ticks,
              durationTicks: spec.durationTicks,
              velocity: spec.velocity,
              noteOffVelocity: spec.noteOffVelocity,
            })
          }
          const beforeSet = new Set(plan.before)
          const queues = new Map<string, ChopPiece[]>()
          for (const spec of plan.specs) {
            const key = `${spec.midi}|${spec.ticks}|${spec.durationTicks}|${spec.velocity}`
            const q = queues.get(key)
            if (q) q.push(spec)
            else queues.set(key, [spec])
          }
          const added: ToneNote[] = []
          for (const n of arr) {
            if (beforeSet.has(n)) continue
            const key = `${n.midi}|${n.ticks}|${n.durationTicks}|${n.velocity}`
            const spec = queues.get(key)?.shift()
            if (spec) {
              const target = n as any
              if (spec.hand !== undefined) target.hand = spec.hand
              if (spec.handConfidence !== undefined) target.handConfidence = spec.handConfidence
              if (spec.handSource !== undefined) target.handSource = spec.handSource
            }
            added.push(n)
          }
          plan.added = added
          plan.after = arr.slice()
        } else {
          for (const c of plan.chopped) c.note.durationTicks = pieceLen
          writeNotesInPlace(arr, plan.after!)
        }
      }
    },

    revert() {
      for (const plan of plans) {
        for (const c of plan.chopped) c.note.durationTicks = c.origDurationTicks
        if (plan.before) writeNotesInPlace(plan.track.notes, plan.before)
      }
    },
  }
}
