// ── The arranged mark: a rebuilt song remembers how it was rebuilt and from
// which file, in a hidden text event at its start (like the hands' marks in
// utils/handMetadata.ts). "ORFEO_ARRANGED:easier|<original's file name, URI-encoded>":
// encoded so any name survives the file's plain-text events. The library's
// "Open the original" and the arranged mark read it. Only the name, never the
// folder (19. 12.): a lesson is there to be shared, and a full path shows
// whoever gets it your user name. The original is found beside the version
// (originalPlaces); files saved before that still hold a full path, read as
// before and cut to the name by their next save (midiBytes).
import type { ArrangeMode } from './arranger'

export const ARRANGED = 'ORFEO_ARRANGED:'

export interface ArrangedInfo { mode: ArrangeMode; original: string }

const fileNameOf = (path: string) => path.split(/[\\/]/).pop() ?? ''

export function arrangedText(info: ArrangedInfo): string {
  return `${ARRANGED}${info.mode}|${encodeURIComponent(fileNameOf(info.original))}`
}

/** A text event as it may be saved: an arranged mark without its folder, anything else as it is */
export function withoutFolder(text: string): string {
  const mark = text.startsWith(ARRANGED) ? arrangedIn([{ text }]) : null
  return mark ? arrangedText(mark) : text
}

/** Where a version's original can be, in order (the caller checks which exists):
 *  the full path an older file holds, then the name beside the Orfeo folder,
 *  then in it (a converted file, or a version arranged again) */
export function originalPlaces(versionPath: string, original: string): string[] {
  const name = fileNameOf(original)
  if (!/\.[^.]+$/.test(name)) return []
  const m = versionPath.match(/^(.*)[\\/][^\\/]+$/)
  const dir = m ? m[1] : '', sep = versionPath.includes('\\') ? '\\' : '/'
  const up = dir.match(/^(.*)[\\/]Orfeo$/i)
  return [...(name !== original ? [original] : []), ...(up ? [up[1] + sep + name] : []), ...(m ? [dir + sep + name] : [])]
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
