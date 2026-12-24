import { t } from '../utils/i18n'

// ── Why the Native engine couldn't play, for the player ──────────────────────
// The engine's own words (with whole file paths) go to the console; Settings ›
// Audio shows this.
export function plainSoundError(why: string): string {
  if (/GLIBC/.test(why)) return t`this system is older than the Native engine needs.`
  const soundfont = why.match(/could not load (.+\.sf[23o])/i)?.[1]
  if (soundfont) return t`it can't open the soundfont ${soundfont.split(/[\\/]/).pop() ?? soundfont}. Choose another one, or download it again.`
  // anything else: the same words, with a file's name in place of its whole path
  return why.replace(/(?:[A-Za-z]:\\|\\\\|\/)(?:[^\\/:"'<>|\n]+[\\/])+([^\\/:"'<>|\n]+)/g, '$1')
}
