import type { ParsedMidi } from '../../types'
import { gridMap } from './bars'

/** Test builds: the song as if its file had the wrong tempo, so its bars slide off the music */
export function spoiltGrid(midi: ParsedMidi): ParsedMidi {
  const old = ((midi as any)._beatTimes ?? []) as number[]
  if (old.length < 8) return midi
  const per = (old[old.length - 1] - old[0]) / (old.length - 1) * 1.13
  const beats = Array.from({ length: Math.max(9, Math.ceil(midi.duration / per)) }, (_, i) => i * per)
  const g = gridMap({ beats, ones: beats.map((_, i) => i).filter(i => i % 4 === 0), perBar: 4 }, midi.duration)
  return { ...midi, _fileGrid: { beats: g.beats, bars: g.bars, tempoMap: g.tempo, timeSigMap: g.sigs }, _beatTimes: g.beats, _barTimes: g.bars, _barStarts: g.bars, _tempoMap: g.tempo, _timeSigMap: g.sigs } as any
}
