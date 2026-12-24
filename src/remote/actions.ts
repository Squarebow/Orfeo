// ── Button presses from a tablet or phone ───────────────────────────────────
// Each press is checked (only real ones, with sensible values), held to the same
// rules as the computer's own buttons, and run one at a time in the order they
// came. The running itself lives in remote/RemoteActions.tsx, inside Orfeo's
// window, where the practice bar's own functions are (practice/practiceControls.ts).
import type { RemoteAction } from './protocol'

const HANDS = ['L', 'B', 'R'] as const
const WAYS = ['practise', 'wait', 'perform'] as const

/** A press as it came over the network → a press Orfeo knows, or null. */
export function parseAction(raw: unknown): RemoteAction | null {
  if (!raw || typeof raw !== 'object') return null
  const { action, args } = raw as { action?: unknown; args?: any }
  const a = args && typeof args === 'object' ? args : {}
  switch (action) {
    case 'togglePlay': case 'barStart': return { action }
    case 'tempo': return a.step === 1 || a.step === -1 ? { action, args: { step: a.step } } : null
    case 'hand': return HANDS.includes(a.hand) ? { action, args: { hand: a.hand } } : null
    case 'way': return WAYS.includes(a.way) ? { action, args: { way: a.way } } : null
    case 'wait': case 'loop': return typeof a.on === 'boolean' ? { action, args: { on: a.on } } : null
    case 'session': return typeof a.open === 'boolean' ? { action, args: { open: a.open } } : null
    case 'loopBars': {
      const { startBar, endBar } = a
      return Number.isInteger(startBar) && Number.isInteger(endBar) && startBar >= 1 && endBar >= startBar && endBar < 100_000
        ? { action, args: { startBar, endBar } } : null
    }
    default: return null
  }
}

export interface PracticeNow { active: boolean; way: 'practise' | 'wait' | 'perform'; trial: boolean; songReady: boolean }

/** The same limits as the computer's buttons. */
export function allowedNow(a: RemoteAction, p: PracticeNow): boolean {
  if (!p.active) return false
  if (a.action === 'session') return true
  if (!p.songReady) return false
  if (a.action === 'hand') return p.way === 'practise'
  if (a.action === 'way') return !(p.trial && a.args.way === 'perform')
  return true
}

/** Is the song going on? Waiting for your notes counts (the computer's own bar does the same). */
export function songGoingOn(playbackState: string, holding: boolean): boolean {
  return playbackState === 'playing' || holding
}

/** Where "back to the start of the bar" goes: this bar's start, or the bar
 *  before when you are only just past a bar line (a second press goes further back). */
export function barStartBefore(barStarts: number[], time: number, grace = 0.3): number {
  let i = -1
  for (let k = 0; k < barStarts.length; k++) if (barStarts[k] <= time + 1e-6) i = k; else break
  if (i < 0) return 0
  if (time - barStarts[i] < grace && i > 0) return barStarts[i - 1]
  return barStarts[i]
}

/** One press at a time, in order; a failing press never blocks the next. */
export class ActionQueue {
  private chain: Promise<void> = Promise.resolve()
  constructor(private run: (a: RemoteAction) => void | Promise<void>) {}
  push(a: RemoteAction): void {
    this.chain = this.chain.then(() => this.run(a)).catch((e) => { console.warn('[remote] press failed', e) })
  }
  idle(): Promise<void> { return this.chain }
}

// ── The runner, set by RemoteActions.tsx while Orfeo's window is up ─────────
let queue: ActionQueue | null = null
export function setActionRunner(run: ((a: RemoteAction) => void | Promise<void>) | null): void {
  queue = run ? new ActionQueue(run) : null
}

/** A press arrived from a tablet or phone. */
export function runRemoteAction(raw: unknown): void {
  const a = parseAction(raw)
  if (a) queue?.push(a)
}
