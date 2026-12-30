import { isAppleTouch, nearEnd, videoStopped } from './awakeRules'

export function runAwakeRulesTest(): number {
  console.group('[remote keep-awake rules] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
  const ipadDesktop = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
  const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
  check(isAppleTouch(iphone, 'iPhone', 5), 'an iPhone')
  check(isAppleTouch(ipadDesktop, 'MacIntel', 5), 'an iPad that calls itself a Mac (touch points give it away)')
  check(!isAppleTouch(ipadDesktop, 'MacIntel', 0), 'a real Mac: no touch')
  check(!isAppleTouch(android, 'Linux armv8l', 5), 'an Android phone')

  // the video is meant to play and the page is in front: it must move on between two looks
  check(videoStopped({ wanted: true, visible: true, paused: true, before: 1, now: 1 }), 'paused by the system')
  check(videoStopped({ wanted: true, visible: true, paused: false, before: 0.4, now: 0.4 }), 'says playing but stands still')
  check(!videoStopped({ wanted: true, visible: true, paused: false, before: 0.4, now: 1.1 }), 'moving on')
  check(!videoStopped({ wanted: true, visible: true, paused: false, before: 1.9, now: 0.2 }), 'looped back to the start: still moving')
  check(!videoStopped({ wanted: true, visible: false, paused: true, before: 1, now: 1 }), 'page hidden: not a problem yet')
  check(!videoStopped({ wanted: false, visible: true, paused: true, before: 1, now: 1 }), 'not wanted: not a problem')

  check(!nearEnd(56, 60) && nearEnd(57.5, 60), 'back to the start shortly before the end')
  check(!nearEnd(0, NaN) && !nearEnd(0, 0), 'length not known yet: leave it')

  console.log(`remote keep-awake rules: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
