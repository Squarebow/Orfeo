// ── What Orfeo found in a song, in words (2.0) ───────────────────────────────
// The Lesson arranger and practice mode's "why isn't it a lesson" say these:
// tracks to leave out, join or merge, and faults in the notes
// (practice/songCheck.ts).
import { t } from '../../utils/i18n'
import type { Suggestion, Problem } from '../../practice/songCheck'

const pct = (x: number) => `${Math.max(1, Math.round(100 * x))} %`

const SOUND: Record<string, () => string> = {
  sax: () => t`a saxophone`, choir: () => t`a choir`, voice: () => t`a voice`, guitar: () => t`a guitar`,
  bass: () => t`a bass`, organ: () => t`an organ`, strings: () => t`strings`, trumpet: () => t`a trumpet`,
  trombone: () => t`a trombone`, horn: () => t`a horn`, brass: () => t`brass`, flute: () => t`a flute`,
  clarinet: () => t`a clarinet`, oboe: () => t`an oboe`, pad: () => t`a synth pad`, synth: () => t`a synth`,
}

export function suggestionText(s: Suggestion, name: (i: number) => string): string {
  if (s.kind === 'merge') return t`Merge ${s.tracks.map(name).join(', ')} into one piano part, then prepare it for practice.`
  if (s.kind === 'join') {
    const at = `${Math.floor(s.at / 60)}:${String(Math.floor(s.at % 60)).padStart(2, '0')}`
    const count = (n: number) => (n === 1 ? t`1 track` : t`${n} tracks`)
    const parts = [s.toRight.length ? t`${count(s.toRight.length)} to the right hand` : '', s.toLeft.length ? t`${count(s.toLeft.length)} to the left hand` : ''].filter(Boolean).join(t` and `)
    return s.before
      ? t`Until ${at} the piano plays in other tracks, before the two hands come in. Join them to the two hands (${parts}), or the lesson leaves that part out. Each hand becomes one track.`
      : t`From ${at} the piano goes on in other tracks. Join them to the two hands (${parts}), or the lesson leaves that part out. Each hand becomes one track.`
  }
  if (s.kind === 'instrument' && s.keys) return s.keys === 'harpsichord'
    ? t`Give ${name(s.track)} a piano sound: it's a harpsichord part of its own, not a copy of the piano. As a piano it can become the lesson (merged with the piano part, if there is one).`
    : t`Give ${name(s.track)} a piano sound: it's a clavinet part of its own, not a copy of the piano. As a piano it can become the lesson (merged with the piano part, if there is one).`
  if (s.kind === 'instrument') return t`Give ${name(s.track)} the sound of ${(SOUND[s.word] ?? (() => s.word))()}: it plays with a piano sound, but its name says it isn't the piano part.`
  if (s.why === 'copy') return t`Leave out ${name(s.track)}: it only copies ${name(s.of)}, so the song sounds the same without it.`
  if (s.why === 'tune') return t`Leave out ${name(s.track)}: it only doubles the tune of ${name(s.of)}.`
  if (s.why === 'extra') return t`Leave out ${name(s.track)}: the lesson is the two hands, ${name(s.of[1])} and ${name(s.of[0])}; this is another piano part beside them. It's left out of this lesson version only: the song as it came keeps it.`
  return t`Leave out ${name(s.track)}: two hands can't play it together with the other piano parts. The song loses this part.`
}

export function problemText(p: Problem): string {
  switch (p.kind) {
    case 'stacked': return t`The same key is struck twice at once on ${pct(p.share)} of the piano's notes.`
    case 'too-fast': return t`Keys are struck again faster than a hand can on ${pct(p.share)} of the piano's notes.`
    case 'out-of-range': return p.notes === 1 ? t`1 note lies outside the piano's 88 keys.` : t`${p.notes} notes lie outside the piano's 88 keys.`
    case 'unplayable': return t`The two hand tracks ask for what no hand can play (more than five keys, a stretch past a tenth, a leap too fast) in ${pct(p.share)} of their moments. Check the hands in the Note Editor.`
    case 'meter': return t`The written beat isn't the one the drums play: the song is written in ${p.fix.num}/${p.fix.den} at ${p.fix.fileBpm} BPM, but the drums say ${p.fix.beatsPerBar} beats a bar at about ${p.fix.bpm} BPM. The metronome and the bars run off until the beat is set.`
    case 'guitar-pro': return t`Made from a Guitar Pro file, so its piano part was written out on a guitar's strings: at most six notes at a time, the bass often kept high and the left hand mostly single notes. It plays, but it isn't a piano arrangement; a piano score makes a better lesson.`
  }
}
