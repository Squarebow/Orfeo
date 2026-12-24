import { nextFrame, cancelFrame, setKeepTicking } from './frameClock'

export async function runFrameClockTest(): Promise<number> {
  console.group('[frameClock] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const g = globalThis as any
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

  // a screen that never refreshes (a minimised window)
  let rafCalls = 0
  const rafs = new Map<number, () => void>()
  g.requestAnimationFrame = (cb: () => void) => { rafCalls++; rafs.set(rafCalls, cb); return rafCalls }
  g.cancelAnimationFrame = (id: number) => { rafs.delete(id) }

  // ── nothing connected: only the screen's refresh, exactly as before ──────
  setKeepTicking(false)
  let n = 0
  nextFrame(() => n++)
  await wait(90)
  check(n === 0, 'no backup tick when nothing follows Orfeo')
  ;[...rafs.values()].forEach((cb) => cb()); rafs.clear()
  check(n === 1, 'the screen refresh runs it')

  // ── a tablet connected: the backup tick runs it when the screen doesn't ──
  setKeepTicking(true)
  n = 0
  nextFrame(() => n++)
  await wait(90)
  check(n === 1, 'backup tick when the screen refresh never comes')
  ;[...rafs.values()].forEach((cb) => cb()); rafs.clear()
  check(n === 1, 'and never twice (a late refresh does nothing)')

  // the screen first: the backup never runs
  n = 0
  nextFrame(() => n++)
  ;[...rafs.values()].forEach((cb) => cb()); rafs.clear()
  await wait(90)
  check(n === 1, 'screen refresh first → the backup is cancelled')

  // cancelled: neither runs
  n = 0
  const id = nextFrame(() => n++)
  cancelFrame(id)
  ;[...rafs.values()].forEach((cb) => cb()); rafs.clear()
  await wait(90)
  check(n === 0, 'cancelled → nothing runs')

  setKeepTicking(false)
  console.log(`frameClock: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
