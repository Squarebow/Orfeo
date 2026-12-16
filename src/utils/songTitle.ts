import { t } from './i18n'
import { isOrfeoVersionBase, stripOrfeoSuffix } from './orfeoVersioning'

// ── A song's name as shown (top bars, practice mode): no .mid and no
// "_ORFEO_v3" ending (5. 12. review: the file naming leaked to the learner).
// Which version it is goes beside it, in words. ─────────────────────────────
const noExt = (fileName: string) => fileName.replace(/\.(mid|midi)$/i, '')

export function songTitle(fileName: string): string {
  return stripOrfeoSuffix(noExt(fileName)).replace(/\.(mid|midi|kar)$/i, '')
}

/** "Simple piano", "Melody on top", "Your version" for a version Orfeo saved; null for the song as it came */
export function versionWords(fileName: string, arranged?: { mode?: string } | null): string | null {
  if (!isOrfeoVersionBase(noExt(fileName))) return null
  return arranged?.mode === 'easier' ? t`Simple piano` : arranged?.mode === 'tune' ? t`Melody on top` : t`Your version`
}
