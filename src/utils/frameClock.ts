// ── The playback clock's next tick: the screen's refresh, with a backup ─────
// Playback moves the song's time on each screen refresh. A minimised window
// gets almost none (about 2 a second on Windows), which is fine when nobody
// is looking, but not while a tablet or phone follows Orfeo (remote/): then a
// timer runs the tick whenever the refresh is more than BACKUP_MS late (longer than
// any real screen's refresh, so with the window showing it never runs).
// With nothing connected, this is requestAnimationFrame and nothing else.
const BACKUP_MS = 50

let keepTicking = false
export function setKeepTicking(on: boolean): void { keepTicking = on }

let nextId = 1
const pending = new Map<number, { raf: number; timer: ReturnType<typeof setTimeout> | null }>()

export function nextFrame(cb: () => void): number {
  const id = nextId++
  const run = () => {
    const p = pending.get(id)
    if (!p) return
    pending.delete(id)
    cancelAnimationFrame(p.raf)
    if (p.timer) clearTimeout(p.timer)
    cb()
  }
  pending.set(id, { raf: requestAnimationFrame(run), timer: keepTicking ? setTimeout(run, BACKUP_MS) : null })
  return id
}

export function cancelFrame(id: number): void {
  const p = pending.get(id)
  if (!p) return
  pending.delete(id)
  cancelAnimationFrame(p.raf)
  if (p.timer) clearTimeout(p.timer)
}
