import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Settings2 } from 'lucide-react'
import { useStore } from '../../store'
import { t } from '../../utils/i18n'
import { usePlayback } from '../../hooks/usePlayback'
import { useWaiting } from '../../practice/listen'
import { endHold } from '../../practice/waiting'
import { usePractice } from '../../practice/practiceMode'
import { buildScore, onTheGrid, fifthsOf, timeChangesAt, SUGGESTED_FINGER, type Score, type ScoreNote } from '../../notation/score'
import { matchWritten, type WrittenScore } from '../../notation/written'
import { shownFinger, useFingerHints } from '../../practice/fingerHints'
import { drawSystem, fitPage, lineHead, barWidth, barNeed, barsFit, type PageLayout, type SystemLayout } from '../../notation/draw'
import type { ScoreOptions } from '../../notation/scoreOptions'

// ── The score, Full notation (practice stage 8) ──────────────────────────────
// In place of the piano roll: both hands on two staves, like a printed page
// that stays still: the whole view light grey, the notes in Orfeo's dark ink,
// Orfeo's amber for the bar you're in and the notes you're on. Three lines show at a time; when you
// reach the bottom line, the top one turns over to the bars after it, so
// there's always music ahead, the line you've just played stays, and nothing
// scrolls. The bar you're in is lit, and the notes you're on turn amber (while
// the song waits, the notes it waits for). How it's written (as written or
// simplified, chord names, triplets, swing, two voices, pedal) is set in
// Settings › Score; above the music, a note says when the writing is rounded
// or swung.

// Orfeo's colours on a printed page: its dark ink for the music, a softer
// grey for staff and bar lines, its amber for where you are
const PAGE = { paper: '#e8e7e4', ink: '#13131c', dim: '#7c7c86', muted: '#5c5c66', chord: '#13131c', now: '#e8a027', lit: 'rgba(232,160,39,0.24)' }

/** The practised song as a score (both hands, the chords above), and how it's written */
export function useSongScore(): { score: Score | null; tight: number; simple: boolean; options: ScoreOptions; written: 'all' | 'some' | null } {
  const midi = useStore(s => s.midi)
  const tracks = useStore(s => s.tracks)
  const key = useStore(s => s.detectedKey)
  const chords = useStore(s => s.chordSequence)
  const options = useStore(s => s.scoreOptions)
  const hints = useFingerHints(s => s.v)          // suggested fingering worked out again
  const hintsOn = useStore(s => s.fingerHints)
  return useMemo(() => {
    if (!midi) return { score: null, tight: 1, simple: false, options, written: null }
    const m = midi as any
    const shift = key?.transpose ?? 0
    const notes: ScoreNote[] = []
    const pedal: { down: number; up: number }[] = []
    for (const ts of tracks) {
      if (!ts.practicePart || !ts.practiceHand) continue
      const tr = midi.tracks.find(x => x.index === ts.index)
      for (const n of tr?.notes ?? []) {
        const f = shownFinger(n as { finger?: number; fingerHint?: number })
        notes.push({ midi: n.midi + shift, time: n.time, dur: n.duration, hand: ts.practiceHand, finger: f ? f.finger + (f.suggested ? SUGGESTED_FINGER : 0) : undefined })
      }
      // the pedal, from whichever piano track carries it
      if (!pedal.length) {
        let down: number | null = null
        for (const e of tr?.sustainEvents ?? []) {
          if (e.down && down === null) down = e.time
          else if (!e.down && down !== null) { pedal.push({ down, up: e.time }); down = null }
        }
        if (down !== null) pedal.push({ down, up: midi.duration })
      }
    }
    const beatTimes: number[] = m._beatTimes ?? []
    const timeSigs = (m._timeSigMap?.length ? m._timeSigMap : [{ num: midi.timeSignatureNumerator, den: midi.timeSignatureDenominator, time: 0 }])
    const tight = onTheGrid(notes, beatTimes, timeSigs[0]?.den ?? 4)
    const simple = options.writing === 'simple' || (options.writing === 'auto' && tight < 0.85)
    const tonic = key ? (((key.semitone + shift) % 12) + 12) % 12 : 0
    // the notation the song came with (MusicXML …), wherever its notes still match
    const barStarts: number[] = m._barStarts ?? []
    const sigAt = (at: number) => { let s = timeSigs[0]; for (const x of timeSigs) if (x.time <= at + 1e-6) s = x; return s }
    let fromFile: ReturnType<typeof matchWritten> = null
    if (options.source === 'file' && m._written) try {
      fromFile = matchWritten(m._written as WrittenScore, { notes, beatTimes, bars: barStarts.map(start => ({ start, num: sigAt(start).num, den: sigAt(start).den })), shift })
    } catch (e) { console.error('[score] the file\'s notation could not be used', e) }
    const score = buildScore({ fromFile,
      notes, beatTimes, barStarts, timeSigs, duration: midi.duration,
      keyFifths: key ? fifthsOf(tonic, key.isMinor) : 0, grid: simple ? 2 : 1,
      pedal: options.pedal ? pedal : [], chords: options.chords === 'off' ? [] : chords,
      triplets: options.triplets, swing: options.swing, voices: options.voices,
      keyTonic: tonic, keyMinor: !!key?.isMinor, harmony: chords.map(c => ({ time: c.time, notes: c.notes ?? [] })).filter(c => c.notes.length),
      accidentals: options.accidentals, syncopation: options.syncopation, clefChanges: options.clefChanges,
    })
    const theirs = fromFile ? score.bars.flatMap((b, i) => (['R', 'L'] as const).map(h => !!fromFile![h][i] || b[h].every(e => !e.keys))) : []
    const any = !!fromFile && (fromFile.R.some(Boolean) || fromFile.L.some(Boolean))
    return { score, tight, simple, options, written: !any ? null : theirs.every(Boolean) ? 'all' as const : 'some' as const }
  }, [midi, tracks, key, chords, options, hints, hintsOn])
}

/** Is the pedal down when bar `i` starts? */
function pedalDownAt(score: Score, i: number): boolean {
  let down = false
  for (let b = 0; b < i; b++) for (const p of score.bars[b].pedal ?? []) down = p.down
  return down
}

/** One line of the page: drawn once per line of bars, then only lit up */
function Line({ score, from, to, width, scale, head, barW, page, options, onLayout }: {
  score: Score; from: number; to: number; width: number; scale: number; head: number; barW: number; page: PageLayout; options: ScoreOptions; onLayout: (l: SystemLayout) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!ref.current || width < 100) return
    const bars = score.bars.slice(from, to)
    const prev = score.bars[from - 1]
    const tiedOver = (h: 'R' | 'L') => (h === 'R' ? [prev?.R, prev?.R2, prev?.R3] : [prev?.L, prev?.L2, prev?.L3]).flatMap(v => { const e = v?.[v.length - 1]; return e?.tie ? e.tied ?? e.keys ?? [] : [] })
    const colours = PAGE
    try {
      const l = drawSystem(ref.current, bars, {
        width: width / scale, fifths: bars[0]?.fifths ?? score.keyFifths, pedalIn: pedalDownAt(score, from), page, head, barWidth: barW,
        chords: options.chords, pedal: options.pedal, fingering: options.fingering, barNumbers: options.barNumbers, textScale: scale,
        showTime: (_b, i) => timeChangesAt(score.bars, from + i),
        tieIn: { R: tiedOver('R'), L: tiedOver('L') },
        ink: colours.ink, dim: colours.dim, chordInk: colours.chord, font: getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim() || 'sans-serif',
      })
      onLayout(l)
    } catch (e) { console.error('[score] could not draw bars', from + 1, '–', to, e) }
  }, [score, from, to, width, scale, head, barW, page, options])
  return <div ref={ref} style={{ width: width / scale, transform: `scale(${scale})`, transformOrigin: '0 0', height: page.height }} />
}

export default function ScoreView() {
  const { score, simple, options, written } = useSongScore()
  // three lines on a page of its own, two in Split (half the height)
  const wanted = usePractice(s => s.view === 'split') ? 2 : 3
  const currentTime = useStore(s => s.currentTime)
  const holdAt = useWaiting(s => (s.holding ? s.at : null))
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    if (!box.current) return
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [!score])   // the page is there once the song is

  // the bars on each line: as many as fit the width, the same for the whole song,
  // fewer when its bars are too full for that; every line whole, whatever the
  // height: nothing of the bass is ever cut off (in a low window one line fewer,
  // rather than notes too small to read)
  const width = size.w - 12
  const { lines, fit, LINES, head, barW } = useMemo(() => {
    const none = { lines: [] as [number, number][], fit: null, LINES: wanted, head: 0, barW: 0 }
    if (!score || size.h <= 20 || width < 100) return none
    const needs = score.bars.map((_, i) => barNeed(score, i))
    for (let per = Math.max(1, Math.min(score.bars.length, Math.max(2, Math.min(6, Math.floor(size.w / 250))))); ; per--) {
      const lines: [number, number][] = []
      for (let i = 0; i < score.bars.length; i += per) lines.push([i, Math.min(score.bars.length, i + per)])
      let n = wanted, fit = fitPage(score, lines, { chords: options.chords !== 'off', pedal: options.pedal, fingering: options.fingering }, size.h - 8, n)
      while (fit.scale < 0.3 && n > 1) fit = fitPage(score, lines, { chords: options.chords !== 'off', pedal: options.pedal, fingering: options.fingering }, size.h - 8, --n)
      const head = lineHead(score, lines), barW = barWidth(width / fit.scale, head, per)
      if (per <= 2 || barsFit(needs, barW)) return { lines, fit, LINES: n, head, barW }
    }
  }, [score, options, size.w, size.h, width, wanted])
  const scale = fit?.scale ?? 1

  // where the song is: the bar, and the line it's on
  const now = holdAt ?? currentTime
  const barIdx = useMemo(() => {
    if (!score) return 0
    let i = 0
    while (i + 1 < score.bars.length && score.bars[i + 1].start <= now + 1e-6) i++
    return i
  }, [score, now])
  const cur = Math.max(0, lines.findIndex(([a, b]) => barIdx >= a && barIdx < b))
  // the page: the line before, this one and the next, each in its own place
  // (line j always on slot j mod LINES), so reaching the bottom line turns the
  // top one over to the bars after it, and the lines stay where they are. Two
  // lines (Split): this one and the next, the one just played turning over.
  const from = Math.max(0, Math.min(LINES >= 3 ? cur - 1 : cur, lines.length - LINES))
  const slots = Array.from({ length: LINES }, (_, k) => {
    for (let j = from; j < from + LINES; j++) if (j % LINES === k && j < lines.length) return j
    return null
  })

  // where each drawn line's notes sit (a fresh set for each new score or page)
  const layouts = useMemo(() => ({ current: new Map<number, SystemLayout>() }), [score, fit])
  const [, bump] = useState(0)
  // light the notes you're on (or that the song waits for)
  useEffect(() => {
    const l = layouts.current.get(cur)
    document.querySelectorAll('.score-now').forEach(e => e.classList.remove('score-now'))
    if (!l) return
    for (const hand of ['R', 'L'] as const) {
      let at = -Infinity
      for (const p of l.notes) if (p.hand === hand && p.time <= now + 0.02 && p.time > at) at = p.time
      for (const p of l.notes) if (p.hand === hand && Math.abs(p.time - at) < 1e-6) p.el?.classList.add('score-now')
    }
  })

  // Shift+click a bar: the song goes there (the page, the playbar and the roll with it)
  const { pause, seek, seekAndPlay } = usePlayback()
  const goToBar = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.shiftKey || e.button !== 0 || !score || !fit) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect(), y = e.clientY - r.top, x = (e.clientX - r.left - 6) / scale
    // the line whose staves are nearest, then the bar under the mouse
    let line: number | null = null, best = Infinity
    slots.forEach((j, k) => {
      if (j === null) return
      const top = 4 + fit.staffY[k] * scale, bottom = top + (fit.lines[j].lowerTop + 40 - fit.lines[j].upperTop) * scale
      const away = Math.max(top - y, y - bottom, 0)
      if (away < best) { best = away; line = j }
    })
    const bar = line === null ? undefined : layouts.current.get(line)?.bars.find(b => x >= b.x && x < b.x + b.w)
    if (!bar) return
    if (useWaiting.getState().holding) endHold(false)
    const to = score.bars[bar.n - 1].start
    if (useStore.getState().playbackState === 'playing') { pause(); seekAndPlay(to) } else seek(to)
  }

  if (!score) return null
  const colours = PAGE
  const lit = layouts.current.get(cur)?.bars.find(b => b.n === barIdx + 1)
  const litSlot = slots.indexOf(cur)
  const note: CSSProperties = { fontSize: 12, color: PAGE.muted, fontFamily: 'var(--font-ui)', minWidth: 0 }

  return (
    <div style={{ position: 'absolute', inset: 0, background: PAGE.paper, display: 'flex', flexDirection: 'column', zIndex: 5 }}>
      <style>{`.score-sheet svg text { fill: ${colours.ink}; } .score-now path, .score-now rect, .score-now text { fill: ${colours.now} !important; stroke: ${colours.now} !important; }`}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '6px 14px', minHeight: 30, boxSizing: 'border-box', flexWrap: 'wrap' }}>
        <button onClick={() => useStore.getState().openSettingsWindow('practice', 'score')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 11, fontWeight: 600, color: PAGE.ink, fontFamily: 'var(--font-ui)' }}>
          <Settings2 size={13} color={PAGE.now} /> {t`Score settings`}
        </button>
        {score.swing && <span style={{ ...note, color: PAGE.ink }}>{t`Swing: the eighths are written straight and played long-short.`}</span>}
        {written === 'all' && <span style={note}>{t`Written as in the imported file.`}</span>}
        {written === 'some' && <span style={note}>{t`Written as in the imported file, except the bars that have changed since.`}</span>}
        {simple && !written && <span style={note}>{t`Many notes here fall between the sixteenths (played in by hand), so the timing is rounded to eighths to read clearly: the score won't match every note exactly.`}</span>}
      </div>
      <div ref={box} className="score-sheet" data-score-sheet onPointerDown={goToBar} style={{ userSelect: 'none', flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden', borderTop: `1px solid ${PAGE.dim}55` }}>
        {fit && slots.map((j, k) => {
          const page = fit.lines[j ?? 0]
          return (
          <div key={k} data-score-line={j ?? ''} style={{ position: 'absolute', left: 6, right: 6, top: 4 + (fit.staffY[k] - page.upperTop) * scale, height: page.height * scale, transition: 'opacity .25s', opacity: j === null ? 0 : 1 }}>
            {k === litSlot && lit && (
              <div style={{ position: 'absolute', left: lit.x * scale, width: lit.w * scale, top: (page.upperTop - 14) * scale, height: (page.lowerTop + 54 - page.upperTop) * scale, background: colours.lit, borderRadius: 4 }} />
            )}
            {j !== null && (
              <Line score={score} from={lines[j][0]} to={lines[j][1]} width={width} scale={scale} head={head} barW={barW} page={page} options={options}
                onLayout={l => { layouts.current.set(j, l); bump(x => x + 1) }} />
            )}
          </div>
          )
        })}
      </div>
    </div>
  )
}
