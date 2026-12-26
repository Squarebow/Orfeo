// ── What the computer and the tablet say to each other ──────────────────────
// Computer → tablet: one song (when it opens or changes), the state the
// practice screen draws from (changed fields only), the clock, and live
// moments (a key lit, a hit effect). Tablet → computer: button presses.
// Payloads are encoded with remote/mirror.ts `encode` (Sets and Maps survive).
import type { ClockMsg } from './clock'

/** The stores the tablet mirrors, by name (see remote/stores.ts). */
export type StoreName = 'main' | 'practice' | 'review' | 'keyFingers' | 'toPlay' | 'waitPulse' | 'waiting' | 'fingerHints' | 'listen' | 'session' | 'progress'

export type ToTablet =
  | { t: 'song'; v: number; song: unknown }                         // v: song version
  | { t: 'state'; store: StoreName; patch: Record<string, unknown>; full?: boolean }
  | { t: 'clock'; clock: ClockMsg }
  | { t: 'hit'; midi: number; color: string }
  | { t: 'you'; name: string }                                      // what this device is called (from the server itself)
  | { t: 'hello'; theme: string; lang: string; words?: Record<string, string>; at: number }

/** Every button the tablet or phone can press. The computer runs the same code as its own buttons. */
export type RemoteAction =
  | { action: 'togglePlay' }
  | { action: 'barStart' }
  | { action: 'tempo'; args: { step: -1 | 1 } }
  | { action: 'hand'; args: { hand: 'L' | 'B' | 'R' } }
  | { action: 'way'; args: { way: 'practise' | 'wait' | 'perform' } }
  | { action: 'wait'; args: { on: boolean } }
  | { action: 'loop'; args: { on: boolean } }
  | { action: 'loopBars'; args: { startBar: number; endBar: number } }
  | { action: 'session'; args: { open: boolean } }

export type ActionName = RemoteAction['action']

/** A tablet or phone following Orfeo (electron/remoteServer.ts makes these). */
export interface RemoteDevice { id: string; label: string; since: number }

/** What the computer knows about the link (electron/remoteLink.ts). */
export interface RemoteStatus {
  on: boolean
  port: number
  key: string
  /** the six numbers to type instead of scanning */
  pin: string
  addresses: { name: string; address: string }[]
  devices: RemoteDevice[]
  error?: string
}
