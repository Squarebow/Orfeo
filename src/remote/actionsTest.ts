import { parseAction, allowedNow, barStartBefore, ActionQueue, songGoingOn } from './actions'

export async function runRemoteActionsTest(): Promise<number> {
  console.group('[remote actions] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // ── only real presses get through ─────────────────────────────────────────
  check(parseAction({ action: 'togglePlay' })?.action === 'togglePlay', 'play/pause')
  check(parseAction({ action: 'tempo', args: { step: 1 } })?.action === 'tempo', 'tempo +')
  check(parseAction({ action: 'tempo', args: { step: 5 } }) === null, 'tempo jump of 5 → ignored')
  check(parseAction({ action: 'hand', args: { hand: 'L' } })?.action === 'hand', 'left hand')
  check(parseAction({ action: 'hand', args: { hand: 'X' } }) === null, 'unknown hand → ignored')
  check(parseAction({ action: 'way', args: { way: 'perform' } })?.action === 'way', 'Performance')
  check(parseAction({ action: 'loopBars', args: { startBar: 3, endBar: 6 } })?.action === 'loopBars', 'loop bars 3–6')
  check(parseAction({ action: 'loopBars', args: { startBar: 6, endBar: 3 } }) === null, 'backwards loop → ignored')
  check(parseAction({ action: 'loopBars', args: { startBar: 0.5, endBar: 3 } }) === null, 'half bars → ignored')
  check(parseAction({ action: 'deleteLibrary' }) === null, 'unknown action → ignored')
  check(parseAction('togglePlay') === null && parseAction(null) === null && parseAction(42) === null, 'garbage → ignored')
  check(parseAction({ action: 'wait', args: { on: 'yes' } }) === null, 'wrong kind of value → ignored')
  check(parseAction({ action: 'session', args: { on: true } }) === null, 'the practice log needs open, not on')

  // ── the same rules as the computer's own buttons ─────────────────────────
  const practise = { active: true, way: 'practise' as const, trial: false, songReady: true }
  check(allowedNow({ action: 'hand', args: { hand: 'L' } }, practise), 'hands in Practise')
  check(!allowedNow({ action: 'hand', args: { hand: 'L' } }, { ...practise, way: 'wait' }), 'no hands outside Practise')
  check(!allowedNow({ action: 'way', args: { way: 'perform' } }, { ...practise, trial: true }), 'no Performance while trying a song')
  check(!allowedNow({ action: 'togglePlay' }, { ...practise, active: false }), 'nothing when practice mode is closed')
  check(!allowedNow({ action: 'togglePlay' }, { ...practise, songReady: false }), 'no play without a song ready')
  check(allowedNow({ action: 'session', args: { open: true } }, { ...practise, songReady: false }), 'the practice log opens even before a song')

  // ── back to the start of the bar (just after a bar line: the bar before) ──
  const bars = [0, 2, 4, 6]
  check(barStartBefore(bars, 3.1) === 2, 'middle of bar 2 → its start')
  check(barStartBefore(bars, 4.1) === 2, 'just after bar 3 began → back to bar 2')
  check(barStartBefore(bars, 0.1) === 0, 'first bar → the start')
  check(barStartBefore([], 5) === 0, 'no bars → the start')
  // a song waiting for your notes counts as going on, as on the computer's own bar
  check(songGoingOn('paused', true) === true, 'waiting for your notes → still going on')
  check(songGoingOn('playing', false) === true && songGoingOn('paused', false) === false && songGoingOn('stopped', false) === false, 'playing / paused / stopped')

  // ── watch-out 4: presses from two devices at once, one at a time, in order ──
  const done: string[] = []
  const q = new ActionQueue(async (a) => { done.push(`start ${a.action}`); await new Promise((r) => setTimeout(r, 20)); done.push(`end ${a.action}`) })
  q.push({ action: 'togglePlay' }); q.push({ action: 'barStart' })
  await q.idle()
  check(done.join() === 'start togglePlay,end togglePlay,start barStart,end barStart', `in order, never overlapping: ${done}`)
  const q2 = new ActionQueue(async (a) => { if (a.action === 'togglePlay') throw new Error('boom'); done.push('after') })
  q2.push({ action: 'togglePlay' }); q2.push({ action: 'barStart' })
  await q2.idle()
  check(done[done.length - 1] === 'after', 'a failing press doesn’t stop the next one')

  console.log(`remote actions: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
