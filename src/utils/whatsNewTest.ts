import { minorOf, entryProblems, entryFor, whatsNewDue, releaseUrl, whatsNewEntries, type WhatsNewEntry, type WhatsNewFeature } from './whatsNew'

export function runWhatsNewTest(): number {
  console.group('[whatsNew] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // x.y from a version
  check(minorOf('2.1.0') === '2.1' && minorOf('v2.1.3') === '2.1' && minorOf('2.1') === '2.1' && minorOf('2.1.0-beta.1') === '2.1', 'minorOf reads x.y from the usual forms')
  check(minorOf('nonsense') === null && minorOf('') === null && minorOf('2') === null && minorOf('2.x') === null && minorOf('2.1.0.1') === null, 'minorOf: junk is null')

  const f = (kind: 'new' | 'improved', over: Partial<WhatsNewFeature> = {}): WhatsNewFeature => ({
    kind, title: 'Title', text: 'Short line', path: ['Settings', 'Appearance', 'Theme'], ...over,
  })
  const good = (): WhatsNewEntry => ({ version: '2.1', features: [f('new'), f('new'), f('improved')] })

  // Problems
  check(entryProblems(good()).length === 0, 'a good entry has no problems')
  check(entryProblems({ version: '2.1', features: [] }).length === 0, 'no features is deliberately fine')
  check(entryProblems({ ...good(), version: '2.1.0' }).length > 0 && entryProblems({ ...good(), version: 'v2.1' }).length > 0 && entryProblems({ ...good(), version: '2.1.x' }).length > 0, 'version must be exactly x.y')
  check(entryProblems({ version: '2.1', features: [f('new'), f('new')] }).length > 0 && entryProblems({ version: '2.1', features: [f('new'), f('new'), f('new'), f('improved')] }).length > 0, 'exactly three features')
  check(entryProblems({ version: '2.1', features: [f('improved'), f('improved'), f('improved')] }).length > 0, 'at least one new')
  check(entryProblems({ version: '2.1', features: [f('improved'), f('new'), f('new')] }).length > 0, 'every new before improved')
  check(entryProblems({ version: '2.1', features: [f('new', { title: '' }), f('new'), f('improved')] }).length > 0, 'title required')
  check(entryProblems({ version: '2.1', features: [f('new', { text: '  ' }), f('new'), f('improved')] }).length > 0, 'text required')
  check(entryProblems({ version: '2.1', features: [f('new', { path: [] }), f('new'), f('improved')] }).length > 0, 'path required')
  check(entryProblems({ version: '2.1', features: [f('new', { path: ['Settings', ''] }), f('new'), f('improved')] }).length > 0, 'each path part required')

  // Entry for this version
  check(entryFor('2.1.0', [good()])?.version === '2.1' && entryFor('v2.1.3-beta.1', [good()])?.version === '2.1', 'entryFor finds the same x.y')
  check(entryFor('2.1.0', [{ version: '2.1', features: [] }]) === null, 'no features: no card')
  const bad = good(); bad.features[1].title = ''
  check(entryFor('2.1.0', [bad]) === null, 'an entry with problems is not shown')
  check(entryFor('2.2.0', [good()]) === null && entryFor('nonsense', [good()]) === null, 'no matching entry / bad app version')

  // Due / seen mark
  check(whatsNewDue('2.1.0', undefined, [good()])?.version === '2.1', 'missing seen: due')
  check(whatsNewDue('2.1.1', '2.0', [good()])?.version === '2.1', '2.0 -> 2.1.1 gets 2.1')
  check(whatsNewDue('2.1.1', '2.1', [good()]) === null, '2.1 already seen: a patch does not show it again')
  check(whatsNewDue('2.1.0', '2.1', [good()]) === null && whatsNewDue('2.1.0', '2.2', [good()]) === null, 'seen equal or newer: not due')
  const e29: WhatsNewEntry = { ...good(), version: '2.9' }
  const e210: WhatsNewEntry = { ...good(), version: '2.10' }
  check(whatsNewDue('2.10.0', '2.9', [e210, e29])?.version === '2.10', '2.9 -> 2.10 is due (numbers, not text)')
  check(whatsNewDue('2.9.0', '2.10', [e210, e29]) === null, 'seen 2.10 is newer than 2.9')
  check(whatsNewDue('2.1.0', 'nonsense', [good()]) !== null && whatsNewDue('2.1.0', 21, [good()]) !== null && whatsNewDue('2.1.0', '2.1.0', [good()]) !== null, 'broken seen counts as earlier: due')
  check(whatsNewDue('2.1.0', null, []) === null, 'no entry: nothing due')

  // Release link
  check(releaseUrl('2.1.0') === 'https://github.com/Squarebow/Orfeo/releases/tag/v2.1.0', 'releaseUrl uses the full version')

  // Shipped entries are valid
  check(whatsNewEntries().every(e => entryProblems(e).length === 0), 'every shipped entry has no problems')

  console.log(`whatsNew: ${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
