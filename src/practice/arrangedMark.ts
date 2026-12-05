// ── The arranged mark: a rebuilt song remembers how it was rebuilt and from
// which file, in a hidden text event at its start (like the hands' marks in
// utils/handMetadata.ts). "ORFEO_ARRANGED:easier|<original path, URI-encoded>":
// encoded so any path survives the file's plain-text events. The library's
// "Open the original" and the arranged mark read it. ─────────────────────────
import type { ArrangeMode } from './arranger'

export const ARRANGED = 'ORFEO_ARRANGED:'

export interface ArrangedInfo { mode: ArrangeMode; original: string }

export function arrangedText(info: ArrangedInfo): string {
  return `${ARRANGED}${info.mode}|${encodeURIComponent(info.original)}`
}

export function arrangedIn(meta: { text?: string }[] | undefined): ArrangedInfo | null {
  const m = (meta ?? []).find(x => typeof x.text === 'string' && x.text.startsWith(ARRANGED))
  if (!m) return null
  const [mode, path = ''] = m.text!.slice(ARRANGED.length).split('|')
  if (mode !== 'easier' && mode !== 'tune') return null
  try { return { mode, original: decodeURIComponent(path) } } catch { return { mode, original: '' } }
}

/** The original of a lesson version from its name: "<folder>/Orfeo/Song_ORFEO_v3.mid"
 *  → "<folder>/Song" + .mid / .midi / .kar (the caller checks which exists) */
export function originalCandidates(versionPath: string): string[] {
  const m = versionPath.match(/^(.*)[\\/]Orfeo[\\/](.+?)_ORFEO_v\d+\.midi?$/i)
  if (!m) return []
  const sep = versionPath.includes('\\') ? '\\' : '/'
  const base = m[1] + sep + m[2]
  return /\.(midi?|kar)$/i.test(m[2]) ? [base] : [`${base}.mid`, `${base}.midi`, `${base}.kar`]
}
