import type { SettingsGroupId } from '../types'
import { t } from './i18n'

// ── "What's new" after an update (src/components/Onboarding/WhatsNew.tsx):
// one card per minor version x.y, shown once to someone coming from an earlier
// one. The texts are written per release; the list ships empty until then. ──

export type FeatureKind = 'new' | 'improved'
export interface WhatsNewFeature {
  kind: FeatureKind
  title: string
  text: string            // one or two sentences, two lines on the card (about 100 to 140 characters)
  path: string[]          // where to find it, e.g. [t`Settings`, t`Appearance`, t`Theme`]; shown joined with ' › '. Always say where to find it or turn it on
  open?: { group: SettingsGroupId; tab?: string }   // set when the path is in Settings: a click opens it there
}
export interface WhatsNewEntry { version: string; features: WhatsNewFeature[] }  // version 'x.y'; features: exactly three, new ones first, or [] = no card for this version

/** The texts for each version, newest first. Write one entry like this when a release's texts are ready:
 *    { version: '2.1', features: [
 *      { kind: 'new', title: t`...`, text: t`...`, path: [t`Settings`, t`Appearance`, t`Theme`], open: { group: 'appearance' } },
 *      { kind: 'new', title: t`...`, text: t`...`, path: [t`...`] },
 *      { kind: 'improved', title: t`...`, text: t`...`, path: [t`...`, t`...`] },
 *    ] }
 * Every text, including each path part, is wrapped in t`...`. Exactly three, new first, or [] for no card. */
export function whatsNewEntries(): WhatsNewEntry[] {
  return [
    { version: '2.1', features: [
      { kind: 'new', title: t`Five themes, and your own colours`,
        text: t`Pick Dark, Medium grey, Light, Lagoon or Plum, or let Orfeo follow your computer. Then change any colour until it looks the way you like.`,
        path: [t`Settings`, t`Appearance`, t`Theme`], open: { group: 'appearance' } },
      { kind: 'new', title: t`Second screen`,
        text: t`Put a tablet on your keyboard's music rest and see the notes right in front of you, or use your phone as a remote for practising.`,
        path: [t`Settings`, t`Practice`, t`Second screen`], open: { group: 'practice', tab: 'practice-mode' } },
      { kind: 'new', title: t`Fix timing`,
        text: t`When a song's bar lines don't match the music, Orfeo finds the beats and bars. Turn it on, then click the red FIX button beside the tempo.`,
        path: [t`Settings`, t`Playback`, t`Fix timing`], open: { group: 'playback-editing' } },
    ] },
  ]
}

/** The x.y of a version string, or null when it isn't one */
export function minorOf(version: string): string | null {
  if (typeof version !== 'string') return null
  const m = /^v?(\d+)\.(\d+)(?:\.\d+)?(?:[-+][0-9A-Za-z.+-]+)?$/.exec(version)
  return m ? `${Number(m[1])}.${Number(m[2])}` : null
}

/** What is wrong with an entry; empty when it is fine. features: [] is fine (no card). */
export function entryProblems(e: WhatsNewEntry): string[] {
  if (!e || !Array.isArray(e.features)) return ['features must be a list']
  if (e.features.length === 0) return []
  const problems: string[] = []
  if (!/^\d+\.\d+$/.test(e.version)) problems.push(`version "${e.version}" is not x.y`)
  if (e.features.length !== 3) problems.push(`expected exactly 3 features, got ${e.features.length}`)
  const kinds = e.features.map(f => f?.kind)
  if (!kinds.includes('new')) problems.push('needs at least one new feature')
  if (kinds.some(k => k !== 'new' && k !== 'improved')) problems.push('every feature must be new or improved')
  const firstImproved = kinds.indexOf('improved')
  const lastNew = kinds.lastIndexOf('new')
  if (firstImproved !== -1 && lastNew > firstImproved) problems.push('new features must come before improved ones')
  e.features.forEach((f, i) => {
    const n = i + 1
    if (typeof f?.title !== 'string' || !f.title.trim()) problems.push(`feature ${n} needs a title`)
    if (typeof f?.text !== 'string' || !f.text.trim()) problems.push(`feature ${n} needs text`)
    if (!Array.isArray(f?.path) || f.path.length === 0 || f.path.some(p => typeof p !== 'string' || !p.trim())) problems.push(`feature ${n} needs a path`)
  })
  return problems
}

/** The entry for the app's x.y, only when it has features and no problems */
export function entryFor(appVersion: string, entries: WhatsNewEntry[]): WhatsNewEntry | null {
  const minor = minorOf(appVersion)
  if (!minor) return null
  const entry = entries.find(e => e && e.version === minor)
  if (!entry || !entry.features?.length || entryProblems(entry).length) return null
  return entry
}

/** The entry still due, unless seen is an x.y equal to or newer than the app's x.y */
export function whatsNewDue(appVersion: string, seen: unknown, entries: WhatsNewEntry[]): WhatsNewEntry | null {
  const entry = entryFor(appVersion, entries)
  if (!entry) return null
  const app = minorOf(appVersion)!.split('.').map(Number)
  if (typeof seen === 'string') {
    const m = /^(\d+)\.(\d+)$/.exec(seen)
    if (m) {
      const s = [Number(m[1]), Number(m[2])]
      if (s[0] > app[0] || (s[0] === app[0] && s[1] >= app[1])) return null
    }
  }
  return entry
}

export function releaseUrl(appVersion: string): string {
  return 'https://github.com/Squarebow/Orfeo/releases/tag/v' + appVersion
}
