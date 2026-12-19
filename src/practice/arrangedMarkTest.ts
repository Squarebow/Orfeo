import { Midi } from '@tonejs/midi'
import { arrangedIn, arrangedText, originalCandidates, originalPlaces } from './arrangedMark'
import { arrangeBytes } from './arrangeSong'
import { parseMidiBuffer } from '../utils/midiParser'
import { midiBytes } from '../utils/midiBytes'

export function runArrangedMarkTest(): number {
  console.group('[arrangedMark] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // the original's name with any letters, never its folder: a shared lesson shows no user name
  const path = 'C:\\Users\\Ana\\Pesmi\\Zdravljica|č (2).mid', name = 'Zdravljica|č (2).mid'
  check(JSON.stringify(arrangedIn([{ text: arrangedText({ mode: 'tune', original: path }) }])) === JSON.stringify({ mode: 'tune', original: name }), 'the original by its name, with any letters and a bar, read back as written')
  check(arrangedText({ mode: 'tune', original: '/home/ana/a.mid' }) === 'ORFEO_ARRANGED:tune|a.mid', 'no folder in the mark, on any system')
  check(arrangedIn([{ text: 'ORFEO_HANDS_UNCHECKED' }]) === null, 'no mark: not a rebuild')

  // the original from a version's name, beside its Orfeo folder
  check(originalCandidates('D:\\Songs\\Orfeo\\Fernando_ORFEO_v3.mid').join() === 'D:\\Songs\\Fernando.mid,D:\\Songs\\Fernando.midi,D:\\Songs\\Fernando.kar', 'a version: the same name beside the Orfeo folder')
  check(originalCandidates('D:\\Songs\\Fernando.mid').length === 0, 'not a version: no original')

  // the original found from its name: beside the Orfeo folder, then in it; an older file's full path first
  check(originalPlaces('D:\\Songs\\Orfeo\\a_ORFEO_v1.mid', 'a.mid').join() === 'D:\\Songs\\a.mid,D:\\Songs\\Orfeo\\a.mid', 'the name beside the Orfeo folder, then in it')
  check(originalPlaces('/s/Orfeo/a_ORFEO_v1.mid', 'C:\\Old\\a.mid').join() === 'C:\\Old\\a.mid,/s/a.mid,/s/Orfeo/a.mid', 'an older file: its full path first')
  check(originalPlaces('/s/Orfeo/a_ORFEO_v1.mid', '').length === 0, 'no name: nowhere to look')

  // a rebuilt file keeps the mark through a save and a reopen
  const m = new Midi()
  const r = m.addTrack(); r.name = 'Right Hand'; const l = m.addTrack(); l.name = 'Left Hand'
  for (let i = 0; i < 64; i++) { r.addNote({ midi: 72 + (i % 5), time: i * 0.5, duration: 0.45 }); l.addNote({ midi: 48, time: i * 0.5, duration: 0.45 }) }
  const { bytes } = arrangeBytes(m.toArray(), { mode: 'easier', original: path })
  const back = parseMidiBuffer(bytes.slice().buffer as ArrayBuffer, 'x_ORFEO_v1.mid', 'D:\\Songs\\Orfeo\\x_ORFEO_v1.mid')
  check(back._arranged?.mode === 'easier' && back._arranged.original === name, 'a rebuild, reopened: how it was made and from which file')
  check(!/Users|Ana/.test(Buffer.from(bytes).toString('latin1')), 'no folder anywhere in the file')
  const older = new Midi(bytes); (older.header as any).meta = [{ type: 'text', ticks: 0, text: `ORFEO_ARRANGED:easier|${encodeURIComponent(path)}` }]
  check(arrangedIn((older.header as any).meta)?.original === path, 'an older file: its full path is still read')
  const saved = midiBytes(older)
  check(!/Users|Ana/.test(Buffer.from(saved).toString('latin1')) && arrangedIn((new Midi(saved).header as any).meta)?.original === name, 'an older file saved again: only the name stays')
  check(!back._handsApproved, 'a rebuild, reopened: not ready until its hands are approved')

  // rebuilt from a version saved before 5. 12. (its key written wrong): the rebuild is in G, not C
  m.header.keySignatures.push({ key: 'G', scale: 'major', ticks: 0 } as any)
  const old = m.toArray() // the library's own write: the key goes out wrong
  const rebuilt = arrangeBytes(old, { mode: 'easier', original: path })
  check(new Midi(rebuilt.bytes).header.keySignatures[0]?.key === 'G', 'rebuilt from a version saved before the key fix: still in G')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
