import { clockOffset, songTimeAt, retarget, nextCorrection, clockNeedsSend, type ClockMsg } from './clock'

export function runRemoteClockTest(): number {
  console.group('[remote clock] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps

  // ── the offset comes from the fastest round trip ──────────────────────────
  // tablet sends at 1000, computer stamps 5020, tablet hears back at 1040 → RTT 40, mid 1020 → offset 4000
  // a slow trip (RTT 300) would say 4100 — must be ignored
  const off = clockOffset([
    { sent: 2000, serverAt: 6250, received: 2300 },
    { sent: 1000, serverAt: 5020, received: 1040 },
    { sent: 3000, serverAt: 7030, received: 3080 },
  ])
  check(near(off, 4000), `fastest round trip wins, got ${off}`)
  check(clockOffset([]) === 0, 'no samples → 0')

  // ── where the song is, on the tablet's clock ─────────────────────────────
  const playing: ClockMsg = { playing: true, songTime: 10, rate: 1, at: 50_000 }
  // tablet now 47_000 + offset 4000 = computer 51_000 → 1 s after the message
  check(near(songTimeAt(playing, 47_000, 4000), 11), 'playing at rate 1 → +1 s')
  check(near(songTimeAt({ ...playing, rate: 0.5 }, 48_000, 4000), 11), 'rate 0.5 for 2 s → +1 s')
  check(near(songTimeAt({ ...playing, playing: false }, 60_000, 4000), 10), 'paused → stays put')
  check(near(songTimeAt(playing, 45_000, 4000), 10), 'a message from the future never goes backwards')

  // ── smoothing: small corrections ease in, big ones (a seek) snap ─────────
  check(near(retarget(20.03, 20.0), 0.03), 'small jump: keep the shown place, ease the 30 ms')
  check(retarget(20.0, 25.0) === 0, 'seek of 5 s → snap')
  check(retarget(20.0, 19.0) === 0, 'jump back of 1 s → snap')

  // eased away within ~400 ms of 16 ms frames
  let c = 0.03
  for (let i = 0; i < 25; i++) c = nextCorrection(c, 16, 1, true)
  check(Math.abs(c) < 0.002, `correction gone after 400 ms, left ${c}`)
  check(nextCorrection(0.05, 16, 1, false) === 0, 'paused → no correction')

  // the shown place never steps backwards while playing, even with the tablet ahead by 0.3 s
  let target = 30, corr = 0.3, last = target + corr, backwards = false
  for (let i = 0; i < 60; i++) {
    target += 0.016
    corr = nextCorrection(corr, 16, 1, true)
    const shown = target + corr
    if (shown < last - 1e-9) backwards = true
    last = shown
  }
  check(!backwards, 'never backwards while playing')
  check(Math.abs(corr) < 0.05, `ahead by 0.3 s is mostly gone within 1 s, left ${corr}`)

  // ── watch-out 3: the computer says so at once when tempo, place or play changes ──
  const sent: ClockMsg = { playing: true, songTime: 10, rate: 1, at: 1000 }
  check(clockNeedsSend(null, sent), 'nothing sent yet → send')
  check(!clockNeedsSend(sent, { playing: true, songTime: 10.5, rate: 1, at: 1500 }), 'on course → quiet')
  check(!clockNeedsSend(sent, { playing: true, songTime: 10.53, rate: 1, at: 1500 }), '30 ms off → quiet (eased on the tablet anyway)')
  check(clockNeedsSend(sent, { playing: true, songTime: 12.5, rate: 1, at: 1500 }), 'seek while playing → send')
  check(clockNeedsSend(sent, { playing: true, songTime: 10.5, rate: 0.8, at: 1500 }), 'tempo change → send')
  check(clockNeedsSend(sent, { playing: false, songTime: 10.5, rate: 1, at: 1500 }), 'pause → send')
  check(clockNeedsSend(sent, { playing: true, songTime: 10.1, rate: 1, at: 1500 }), 'waiting for a note (song held) → send')
  check(clockNeedsSend(sent, { playing: true, songTime: 11, rate: 1, at: 2000 }), 'once a second anyway')
  const paused: ClockMsg = { playing: false, songTime: 5, rate: 1, at: 0 }
  check(clockNeedsSend(paused, { ...paused, songTime: 7, at: 100 }), 'seek while paused → send')

  console.log(`remote clock: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
