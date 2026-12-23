// ── The tablet only shows: what the computer sends can't be changed here ─────
// The tablet page loads the same modules as Orfeo, so Orfeo's practice engines
// (Wait, listening, the session) run here too, on the mirrored state. They hear
// no keyboard, so left alone they would decide things on their own: "wait"
// for notes the pianist already played and pause the picture while the
// computer plays on. Locking makes every field the computer sends read-only for
// anything but the link itself; the tablet's own fields (its clock, its layout,
// the song it fetched) stay free.
import type { StoreApi } from 'zustand'
import { MIRRORED, EXCLUDE } from '../stores'
import type { StoreName } from '../protocol'

/** Fields the tablet moves itself, even though the computer has them too */
export const LOCAL_ONLY = new Set(['currentTime', 'keyboardTopY'])

const realSet = new Map<StoreName, StoreApi<any>['setState']>()
/** the last value the computer sent, per store and field */
const sent = new Map<StoreName, Record<string, unknown>>()

const fromComputer = (name: StoreName, field: string) => !EXCLUDE[name].has(field) && !LOCAL_ONLY.has(field)

/** From now on, only applyMirrored changes what the computer sends. Call once, before anything draws. */
export function lockMirrored(): void {
  for (const name of Object.keys(MIRRORED) as StoreName[]) {
    if (realSet.has(name)) continue
    const store = MIRRORED[name]
    const set = store.setState
    realSet.set(name, set)
    store.setState = ((partial: unknown) => {
      const next = typeof partial === 'function' ? (partial as (s: any) => any)(store.getState()) : partial
      if (!next || typeof next !== 'object') return
      const mine: Record<string, unknown> = {}
      let any = false
      for (const [k, v] of Object.entries(next)) if (!fromComputer(name, k)) { mine[k] = v; any = true }
      if (any) set(mine)   // never a full replace: that would wipe what the computer sent
    }) as StoreApi<any>['setState']
    // Orfeo's own store functions write past setState: put back what the computer sent
    store.subscribe((s: Record<string, unknown>) => {
      const mine = sent.get(name)
      if (!mine) return
      let back: Record<string, unknown> | null = null
      for (const k in mine) if (s[k] !== mine[k]) (back ??= {})[k] = mine[k]
      if (back) set(back)
    })
  }
}

/** What the computer sent: the only way its fields change on the tablet. */
export function applyMirrored(name: StoreName, patch: Record<string, unknown>): void {
  const p = { ...patch }
  for (const k of LOCAL_ONLY) delete p[k]
  sent.set(name, { ...sent.get(name), ...p })
  ;(realSet.get(name) ?? MIRRORED[name].setState)(p)
}

/** Which song the tablet has. The count starts over when Orfeo restarts, so it's reset on every hello. */
export class SongVersions {
  private have = 0
  hello(): void { this.have = 0 }
  /** a notice for song v: worth fetching? */
  wanted(v: number): boolean { return v > this.have }
  /** the fetched song v: take it, unless a newer one is already here */
  accept(v: number): boolean {
    if (v < this.have) return false
    this.have = v
    return true
  }
  get current(): number { return this.have }
}
