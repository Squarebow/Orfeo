import { plainSoundError } from './plainSoundError'

export function runPlainSoundErrorTest(): number {
  console.group('[plainSoundError] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const mac = plainSoundError('FluidSynth could not load /Users/ana/Library/Application Support/Orfeo/soundfonts/My Piano.sf2')
  check(mac.includes('My Piano.sf2') && !mac.includes('/Users') && !mac.includes('FluidSynth'), `Mac soundfont: ${mac}`)
  const win = plainSoundError('FluidSynth could not load C:\\Users\\ana\\AppData\\Roaming\\Orfeo\\soundfonts\\Hall.sf3')
  check(win.includes('Hall.sf3') && !win.includes('AppData'), `Windows soundfont: ${win}`)
  check(!/GLIBC/.test(plainSoundError("/lib/libc.so.6: version `GLIBC_2.38' not found")), 'an older Linux')
  const other = plainSoundError('cannot open /Applications/Orfeo.app/Contents/Resources/native/libfluidsynth.3.dylib: no such file')
  check(other === 'cannot open libfluidsynth.3.dylib: no such file', `another file: ${other}`)
  check(plainSoundError('the sound engine stopped by itself') === 'the sound engine stopped by itself', 'plain words stay')
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
