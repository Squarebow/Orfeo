import { Fragment, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { create } from 'zustand'
import { useStore } from '../../store'
import { t, currentLanguage } from '../../utils/i18n'
import { usePractice } from '../../practice/practiceMode'
import { currentSession, useSession, leaveLogFor, backToLog, practiseBars } from '../../practice/session'
import { loadHistory, cachedHistory, allTakes, type SessionRecord } from '../../practice/history'
import { useReview } from '../../practice/reviewState'
import { closeReview } from '../../practice/review'
import { daysOf, kindsOf, kindKey, kindName, progressWords, measureOf, dayOf, totalsOf, recentSessions, practisedMost, needAttention, whenText, timeText, type Day, type Section } from '../../practice/progress'
import type { TakeRecord } from '../../practice/take'
import Tooltip from '../Tooltip'

// ── Progress over days and weeks (practice stage 6) ─────────────────────────
// One point a day you practised, for one kind of practice at a time (the same
// way of playing, hand and level: like with like), and a few plain sentences
// on what's improving. The Progress page of the Session panel; a short version in
// File info.

export const useProgress = create<{ open: boolean; kind: string | null; sample: TakeRecord[] | null }>(() => ({ open: false, kind: null, sample: null }))
export function openProgress(sample: TakeRecord[] | null = null) {
  if (useReview.getState().open) closeReview()
  leaveLogFor()
  useProgress.setState({ open: true, kind: null, sample })
}
export const closeProgress = (back = true) => {
  const was = useProgress.getState().open
  if (!was) return
  useProgress.setState({ open: false, sample: null })
  if (back) backToLog()
}
// playing again: out of the way, like the log
useStore.subscribe((s, prev) => { if (s.playbackState === 'playing' && prev.playbackState !== 'playing') closeProgress(false) })
usePractice.subscribe((p, prev) => { if (!p.active && prev.active) closeProgress(false) })
useReview.subscribe((r, prev) => { if (r.open && !prev.open) closeProgress(false) })
useSession.subscribe((s, prev) => { if (s.card && !prev.card && useProgress.getState().open && !s.returnToLog) closeProgress(false) })

const fmtDay = (at: number, long = false) => new Date(at).toLocaleDateString(currentLanguage, long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'numeric' })

// ── The picture: a column a day, 0–100 % ─────────────────────────────────────
// One series, one hue (the app's amber); thin columns with a rounded cap from
// one baseline, hairline grid at 50 and 100, the latest day's value on its cap,
// every day's numbers on hover.
export function ProgressChart({ days, measure, compact = false, onHover }: { days: Day[]; measure: 'right' | 'pace' | 'speed'; compact?: boolean; onHover?: (d: Day | null) => void }) {
  const W = compact ? 240 : 612, H = compact ? 44 : 128
  const left = compact ? 0 : 34, top = compact ? 4 : 14, bottom = compact ? 0 : 18
  const plotH = H - top - bottom, plotW = W - left
  const n = Math.max(days.length, 1), slot = plotW / n
  const bw = Math.min(compact ? 10 : 24, Math.max(3, slot * 0.6))
  const y = (v: number) => top + plotH * (1 - v / 100)
  const [hover, setHover] = useState<number | null>(null)
  const pick = (i: number | null) => { setHover(i); onHover?.(i === null ? null : days[i]) }
  const label = days.length > 8 ? new Set([0, days.length - 1]) : null
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', maxWidth: W, overflow: 'visible' }}
      role="img" aria-label={days.map(d => `${fmtDay(d.at)}: ${d[measure] ?? '–'} %`).join(', ')} onMouseLeave={() => pick(null)}>
      {!compact && [0, 50, 100].map(v => (
        <g key={v}>
          <line x1={left} x2={W} y1={y(v)} y2={y(v)} stroke="var(--border2)" strokeWidth={1} />
          <text x={left - 6} y={y(v) + 3} textAnchor="end" fontSize={9} fill="var(--text-muted)" fontFamily="var(--font-mono)">{v === 100 ? '100 %' : v}</text>
        </g>
      ))}
      {compact && <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="var(--border2)" strokeWidth={1} />}
      {days.map((d, i) => {
        const v = d[measure]
        const cx = left + slot * (i + 0.5)
        const h = v === null ? 0 : Math.max(2, plotH * v / 100)
        const yTop = y(0) - h, r = Math.min(4, bw / 2, h)
        const last = i === days.length - 1
        return (
          <g key={d.date} onMouseEnter={() => pick(i)}>
            <rect x={left + slot * i} y={top} width={slot} height={plotH + bottom} fill="transparent" />
            {v !== null && (
              <path d={`M${cx - bw / 2},${y(0)} V${yTop + r} Q${cx - bw / 2},${yTop} ${cx - bw / 2 + r},${yTop} H${cx + bw / 2 - r} Q${cx + bw / 2},${yTop} ${cx + bw / 2},${yTop + r} V${y(0)} Z`}
                fill="var(--text-amber)" opacity={hover === null || hover === i ? 1 : 0.45} />
            )}
            {v === null && <circle cx={cx} cy={y(0) - 3} r={1.5} fill="var(--text-muted)" />}
            {!compact && last && v !== null && <text x={cx} y={yTop - 4} textAnchor="middle" fontSize={10} fontWeight={600} fill="var(--text-active)" fontFamily="var(--font-mono)">{v}</text>}
            {!compact && (!label || label.has(i)) && <text x={cx} y={H - 4} textAnchor="middle" fontSize={9} fill="var(--text-muted)" fontFamily="var(--font-mono)">{fmtDay(d.at)}</text>}
          </g>
        )
      })}
    </svg>
  )
}

const measureTitle = (m: 'right' | 'pace' | 'speed') =>
  m === 'right' ? t`Accuracy over time` : m === 'pace' ? t`Flow over time, against the tempo` : t`Tempo over time`
function readout(d: Day, m: 'right' | 'pace' | 'speed'): string {
  const v = d[m]
  const what = v === null ? '–' : m === 'right' ? t`${v} % right` : m === 'pace' ? t`${v} % of the tempo` : t`at ${v} % of the tempo`
  return `${fmtDay(d.at, true)} · ${what} · ${d.takes === 1 ? t`1 take` : t`${d.takes} takes`}`
}

function useSongSessions(): SessionRecord[] {
  const { song, session } = currentSession()
  const [, bump] = useState(0)
  useEffect(() => { if (song) loadHistory(song).then(() => bump(x => x + 1)) }, [song])
  return song ? cachedHistory(song)?.sessions ?? [] : session ? [session] : []
}
// made-up takes (Dev Tools): one session a day
function asSessions(takes: TakeRecord[]): SessionRecord[] {
  const by = new Map<string, TakeRecord[]>()
  for (const k of takes) by.set(dayOf(k.at), [...(by.get(dayOf(k.at)) ?? []), k])
  return [...by.values()].map(ks => ({ id: ks[0].at, notes: 0, takes: ks }))
}

const segWrap: CSSProperties = { display: 'flex', gap: 2, padding: 2, background: 'var(--bg-tile)', borderRadius: 6, flexWrap: 'wrap' }
const seg = (active: boolean): CSSProperties => ({
  height: 22, padding: '0 8px', border: 'none', borderRadius: 4, cursor: 'pointer',
  fontFamily: 'var(--font-ui)', fontSize: 10, fontWeight: 600, letterSpacing: '0.04em', whiteSpace: 'nowrap',
  background: active ? 'var(--bg-panel2)' : 'transparent', color: active ? 'var(--text-amber)' : 'var(--text-dim)',
})
const capTitle: CSSProperties = { fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)' }

const num: CSSProperties = { fontFamily: 'var(--font-mono)', color: 'var(--text-active)' }
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'grid', rowGap: 3 }}>
      <span style={capTitle}>{label}</span>
      <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-active)', whiteSpace: 'nowrap' }}>{value}</span>
    </div>
  )
}

/** Bars you can go straight to: a click loops them */
function Sections({ title, list, empty }: { title: string; list: Section[]; empty: string }) {
  const go = (s: Section) => {
    const at = practiseBars(s.from, s.to)
    if (at === null) return
    closeProgress(false)
    useStore.setState({ currentTime: at })
  }
  return (
    <div style={{ display: 'grid', rowGap: 6, alignContent: 'start' }}>
      <span style={capTitle}>{title}</span>
      {!list.length ? <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{empty}</span> : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {list.map(s => (
            <Tooltip key={s.from} title={t`Revisit`} description={t`Loops these bars.`}>
              <button onClick={() => go(s)} style={{
                height: 24, padding: '0 10px', borderRadius: 4, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap',
                background: 'var(--accent-amber-subtle)', border: '1px solid var(--accent-amber-strong)', color: 'var(--text-amber)',
              }}>{s.from === s.to ? t`Bar ${s.from}` : t`Bars ${s.from}–${s.to}`}</button>
            </Tooltip>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Progress: the song's totals, accuracy over time (one kind of playing at a time),
// where you spent your time, what still needs it, and the last few sessions ──
export function ProgressTab() {
  const { kind, sample } = useProgress()
  const kept = useSongSessions()
  const sessions = useMemo(() => (sample ? asSessions(sample) : kept), [sample, kept])
  const takes = useMemo(() => sessions.flatMap(s => s.takes), [sessions])
  const kinds = useMemo(() => kindsOf(takes), [takes])
  const [hoverDay, setHoverDay] = useState<Day | null>(null)
  const g = kinds.find(k => kindKey(k.kind) === kind) ?? kinds[0]
  if (!g) return <div role="region" aria-label={t`Progress`} style={{ fontSize: 13 }}>{t`Nothing played on this song yet.`}</div>
  const days = daysOf(g.takes)
  const m = measureOf(g.kind)
  const words = progressWords(days, true)
  const all = totalsOf(sessions), recent = recentSessions(sessions)
  const right = recent.find(r => r.right !== null)?.right

  return (
    <div role="region" aria-label={t`Progress`} style={{ display: 'grid', rowGap: 14, maxHeight: 'calc(100vh - 360px)', overflowY: 'auto', paddingRight: 2 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', columnGap: 12 }}>
        <Stat label={t`Total time`} value={timeText(all.seconds)} />
        <Stat label={t`Sessions`} value={String(all.sessions)} />
        <Stat label={t`Bars practised`} value={String(all.bars)} />
        <Stat label={t`Accuracy`} value={right === null || right === undefined ? '–' : `${right} %`} />
      </div>
      <div style={{ display: 'grid', rowGap: 8 }}>
        {kinds.length > 1 && (
          <div style={{ ...segWrap, justifySelf: 'start' }}>
            {kinds.map(k => <button key={kindKey(k.kind)} style={seg(k === g)} onClick={() => useProgress.setState({ kind: kindKey(k.kind) })}>{kindName(k.kind)}</button>)}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
          <span style={capTitle}>{measureTitle(m)}</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>{hoverDay ? readout(hoverDay, m) : '\u00a0' /* keeps the line's height: nothing moves on hover */}</span>
        </div>
        <ProgressChart days={days} measure={m} onHover={setHoverDay} />
        <div style={{ display: 'grid', rowGap: 2, fontSize: 13, lineHeight: 1.45 }}>
          {words.map((l, i) => <p key={i} style={{ margin: 0 }}>{l}</p>)}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 16, borderTop: '1px solid var(--border2)', paddingTop: 12 }}>
        <Sections title={t`Needs attention`} list={needAttention(takes)} empty={t`Nothing stands out.`} />
        <Sections title={t`Played most`} list={practisedMost(takes)} empty={t`All of it about the same.`} />
      </div>
      <div style={{ display: 'grid', rowGap: 6 }}>
        <span style={capTitle}>{t`Recent sessions`}</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto auto', columnGap: 18, rowGap: 4, fontSize: 12, color: 'var(--text-dim)' }}>
          {recent.map(r => (
            <Fragment key={r.at}>
              <span style={{ color: 'var(--text-default)' }}>{whenText(r.at)}</span>
              <span>{r.from === r.to ? t`Bar ${r.from}` : t`Bars ${r.from}–${r.to}`}</span>
              <span style={{ textAlign: 'right' }}>{timeText(r.seconds)}</span>
              <span style={{ ...num, textAlign: 'right' }}>{r.right === null ? '–' : `${r.right} %`}</span>
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  )
}

/** File info: a short version for a song, from its kept numbers */
export function PracticeProgressSummary({ path }: { path: string }) {
  const [takes, setTakes] = useState<TakeRecord[] | null>(null)
  useEffect(() => { let live = true; loadHistory(path).then(h => { if (live) setTakes(allTakes(h)) }); return () => { live = false } }, [path])
  if (!takes?.length) return null
  const g = kindsOf(takes)[0]
  const days = daysOf(g.takes)
  const words = progressWords(days)
  return (
    <div style={{ marginTop: 12, borderTop: '1px solid var(--border-row)', paddingTop: 10 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-amber-icon-dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
        {t`Practice`} · {kindName(g.kind)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 240px) minmax(0, 1fr)', columnGap: 20, alignItems: 'center' }}>
        <ProgressChart days={days} measure={measureOf(g.kind)} compact />
        <div style={{ fontSize: 11, lineHeight: 1.4, color: 'var(--text-default)' }}>{words.slice(0, 2).join(' ')}</div>
      </div>
    </div>
  )
}
