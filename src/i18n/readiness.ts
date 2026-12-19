// When a translation counts as ready, what status each language shows, and which to download.
// Pure rules, no UI text: the Settings page turns the statuses into words.

export const READY_SHARE = 0.8
// Off (user, 13. 11. 2026): only texts a person has checked count; machine drafts
// ("needs editing" on Weblate) never make a language ready. True would count them.
export const COUNT_MACHINE_DRAFTS = false

export interface LangStats { code: string; total: number; translated: number; fuzzy: number; lastChange: string | null // ISO time
  /** Dev Tools › Translations only: count as newer whatever the numbers say */
  pretendNewer?: boolean }
// The numbers a language had when its words reached this computer
export interface WordCounts { total: number; translated: number }
export interface SnapshotEntry { percent: number; total: number; translated: number; fuzzy?: number; readySince: string | null; lastChange: string | null }
export type Snapshot = Record<string, SnapshotEntry>
export interface ReadySources { live: LangStats[] | null; bundled: Snapshot; remote: Snapshot | null; seenReady: string[] }

type Counts = { total: number; translated: number; fuzzy?: number }
const drafts = (s: Counts): number => (COUNT_MACHINE_DRAFTS ? s.fuzzy ?? 0 : 0)

export function percentOf(s: Counts): number {
  return s.total > 0 ? Math.floor(((s.translated + drafts(s)) / s.total) * 100) : 0
}

export function isReadyNow(s: Counts): boolean {
  return s.total > 0 && (s.translated + drafts(s)) / s.total >= READY_SHARE
}

// Checked texts only, never drafts: this is what the lasting "was ready" record uses.
export function isCheckedReady(s: { total: number; translated: number }): boolean {
  return s.total > 0 && s.translated / s.total >= READY_SHARE
}

interface Chosen { total: number; translated: number; fuzzy?: number; lastChange: string | null; pretendNewer?: boolean }

// An empty live list (Weblate answered with no languages) counts as no live numbers
const liveOf = (src: ReadySources): LangStats[] | null => (src.live?.length ? src.live : null)

// Live numbers win, then the remote snapshot, then the bundled one.
function chosen(code: string, src: ReadySources): Chosen | null {
  const l = liveOf(src)?.find(x => x.code === code)
  if (l) return l
  return src.remote?.[code] ?? src.bundled[code] ?? null
}

export function isReady(code: string, src: ReadySources): boolean {
  const c = chosen(code, src)
  if (c && isReadyNow(c)) return true
  if (src.bundled[code]?.readySince || src.remote?.[code]?.readySince) return true
  return src.seenReady.includes(code)
}

export function isNewer(a: string | null, b: string | null): boolean {
  if (a === null) return false
  if (b === null) return true
  return Date.parse(a) > Date.parse(b)
}

// Translators have done something since these words were fetched. The date alone can't tell:
// Weblate also moves it when Orfeo adds or rewords an English text. More texts translated is
// new; the same number is new only if the English stayed the same too (a corrected wording).
// Only for what the page says: downloads go by the date, so a correction is never missed.
function hasNewTranslations(c: Chosen, haveDate: string | null, had: WordCounts | undefined): boolean {
  if (!isNewer(c.lastChange, haveDate)) return false
  if (c.pretendNewer || !had) return true
  return c.translated > had.translated || (c.translated === had.translated && c.total === had.total)
}

export type LangStatus =
  | { kind: 'upToDate' } | { kind: 'newTranslations' }
  | { kind: 'newWords'; count: number } | { kind: 'needs'; percent: number }
  | { kind: 'arriving'; when: 'nextStart' | 'nextVersion' }
export interface LangRow { code: string; percent: number; ready: boolean; tickable: boolean; status: LangStatus
  /** texts nobody has translated on Weblate yet */
  missing: number }

function codesOf(src: ReadySources): string[] {
  const live = liveOf(src)
  const keys = live ? live.map(l => l.code) : Object.keys(src.remote ?? src.bundled)
  return [...new Set(keys)].filter(c => c !== 'en')
}

export function buildRows(src: ReadySources, have: Record<string, string | null>, updates: 'download' | 'wait', counts: Record<string, WordCounts | undefined> = {}): LangRow[] {
  const rows = codesOf(src).map((code): LangRow => {
    const c = chosen(code, src) ?? { total: 0, translated: 0, lastChange: null }
    const percent = percentOf(c)
    const missing = Math.max(0, c.total - c.translated - drafts(c))
    const ready = isReady(code, src)
    const has = code in have
    const tickable = ready && has
    let status: LangStatus
    if (!ready) status = { kind: 'needs', percent: Math.round(READY_SHARE * 100) - percent }
    else if (!has) status = { kind: 'arriving', when: updates === 'download' ? 'nextStart' : 'nextVersion' }
    else if (!isReadyNow(c)) status = { kind: 'newWords', count: missing }
    else status = hasNewTranslations(c, have[code], counts[code]) ? { kind: 'newTranslations' } : { kind: 'upToDate' }
    return { code, percent, ready, tickable, status, missing }
  })
  return rows.sort((a, b) => b.percent - a.percent || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
}

export function languagesToDownload(src: ReadySources, have: Record<string, string | null>, wanted: string[]): string[] {
  return codesOf(src).filter(code => {
    if (!isReady(code, src)) return false
    if (!(code in have)) return true
    return wanted.includes(code) && isNewer(chosen(code, src)?.lastChange ?? null, have[code])
  })
}
