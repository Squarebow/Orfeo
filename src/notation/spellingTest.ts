import { spellNote, vexKey, keyAlters, type KeyContext } from './spelling'

export function runSpellingTest(): number {
  console.group('[spelling] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string, got?: unknown) => { c ? pass++ : (fail++, console.error('FAIL:', m, got ?? '')) }
  const key = (fifths: number, tonic: number, minor = false, mode: KeyContext['mode'] = 'harmony'): KeyContext => ({ fifths, tonic, minor, mode })
  const sp = (midi: number, k: KeyContext, hints = {}) => vexKey(spellNote(midi, k, hints))
  const C = key(0, 0), F = key(-1, 5), Dm = key(-1, 2, true), Am = key(0, 9, true), Eb = key(-3, 3), E = key(4, 4), Fs = key(6, 6)

  check(keyAlters(2).join() === '1,0,0,1,0,0,0', 'D major: F♯ and C♯', keyAlters(2))
  check(keyAlters(-3).join() === '0,0,-1,0,0,-1,-1', 'E♭ major: B♭, E♭, A♭', keyAlters(-3))

  // in the key: as the key signature says
  check(sp(70, F) === 'bb/4', 'F major: B♭', sp(70, F))
  check(sp(66, E) === 'f#/4', 'E major: F♯')
  check(sp(65, Fs) === 'e#/4', 'F♯ major: E♯ (it is in the key)', sp(65, Fs))
  check(sp(71, Fs) === 'b/4' || sp(71, Fs) === 'b/4', 'F♯ major: B')

  // minor keys: the raised sixth and seventh
  check(sp(61, Dm) === 'c#/4', 'D minor: the raised seventh is C♯, not D♭', sp(61, Dm))
  check(sp(59, Dm) === 'b/3', 'D minor: the raised sixth is B♮', sp(59, Dm))
  check(sp(68, Am) === 'g#/4', 'A minor: G♯')
  check(sp(66, Am) === 'f#/4', 'A minor: F♯')
  check(sp(65, key(3, 6, true)) === 'e#/4', 'F♯ minor: the raised seventh is E♯', sp(65, key(3, 6, true)))

  // the chord sounding then
  check(sp(66, C, { chord: ['D', 'F#', 'A', 'C'] }) === 'f#/4', 'C major, over D7: F♯')
  check(sp(68, C, { chord: ['E', 'G#', 'B', 'D'] }) === 'g#/4', 'C major, over E7: G♯')
  check(sp(68, C, { chord: ['F', 'Ab', 'C'] }) === 'ab/4', 'C major, over F minor: A♭', sp(68, C, { chord: ['F', 'Ab', 'C'] }))
  check(sp(63, C, { chord: ['C', 'Eb', 'G'] }) === 'eb/4', 'C major, over C minor: E♭')
  check(sp(61, E, { chord: ['A#', 'C##', 'E#'] }) === 'c#/4', 'an odd chord spelling still gives a plain note')
  check(sp(70, Eb, { chord: ['D', 'F#', 'A'] }) === 'bb/4', 'a note in the key ignores the chord')
  check(sp(66, Eb, { chord: ['D', 'F#', 'A'] }) === 'f#/4', 'E♭ major, over D major: F♯, not G♭', sp(66, Eb, { chord: ['D', 'F#', 'A'] }))

  // a semitone step: up raised, down lowered
  check(sp(66, C, { next: [67] }) === 'f#/4', 'F♯ going up to G')
  check(sp(66, C, { next: [65] }) === 'gb/4', 'G♭ going down to F')
  check(sp(63, C, { next: [64] }) === 'd#/4', 'D♯ going up to E')
  check(sp(63, C, { next: [62] }) === 'eb/4', 'E♭ going down to D')

  // nothing to go by: the usual outside notes
  check(sp(70, C) === 'bb/4', 'C major: B♭ (the lowered seventh)')
  check(sp(66, C) === 'f#/4', 'C major: F♯ (the raised fourth)')
  check(sp(63, C) === 'eb/4', 'C major: E♭')
  check(sp(68, C) === 'ab/4', 'C major: A♭')
  check(sp(61, C) === 'c#/4', 'C major: C♯')
  check(sp(58, Am) === 'bb/3', 'A minor: B♭ (the lowered second)', sp(58, Am))

  // never E♯ / B♯ / C♭ / F♭ unless asked for
  check(sp(65, E) === 'f/4', 'E major: F♮, not E♯', sp(65, E))
  check(sp(71, F) === 'b/4', 'F major: B♮, not C♭', sp(71, F))

  // always sharps / always flats
  check(sp(63, key(-3, 3, false, 'sharps')) === 'eb/4', 'always sharps: notes in the key stay as the key writes them')
  check(sp(61, key(0, 0, false, 'flats')) === 'db/4' && sp(66, key(0, 0, false, 'flats')) === 'gb/4', 'always flats')
  check(sp(70, key(0, 0, false, 'sharps')) === 'a#/4', 'always sharps')

  // octaves follow the written letter
  check(sp(60, key(7, 1)) === 'b#/3', 'C♯ major: B♯ is written in the octave below middle C', sp(60, key(7, 1)))
  check(sp(59, key(-7, 11)) === 'cb/4', 'C♭ major: C♭ above B3', sp(59, key(-7, 11)))

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
