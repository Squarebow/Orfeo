// Release step: check the "What's new" entry for a version before shipping it.
// Usage: npm run check:whats-new -- 2.1.0
// Reads src/utils/whatsNew.ts; a patch release reuses its x.y card, while x.y.0
// (also its betas) needs an entry.
import { whatsNewEntries, entryProblems, minorOf } from '../src/utils/whatsNew.ts'

const arg = process.argv[2]
if (!arg) {
  console.error('usage: npm run check:whats-new -- <version>')
  process.exit(1)
}
const m = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.+-]+)?$/.exec(arg)
if (!m) {
  console.error(`not a version: ${arg}`)
  process.exit(1)
}
const version = `${Number(m[1])}.${Number(m[2])}.${Number(m[3])}`
const minor = minorOf(version)
const patch = Number(m[3])
const entries = whatsNewEntries()
const entry = entries.find(e => minorOf(e.version) === minor)

if (!entry) {
  if (patch === 0) {
    console.error(`no what's-new entry for ${minor}: add one to src/utils/whatsNew.ts`)
    process.exit(1)
  }
  console.log(`no what's-new entry for ${minor}; ${version} is a patch release, so it reuses ${minor}'s card`)
  process.exit(0)
}

const problems = entryProblems(entry)
if (problems.length) {
  console.error(`what's-new entry for ${minor} has problems:`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}

if (entry.features.length === 0) {
  console.log(`no card for ${minor}`)
  process.exit(0)
}

console.log(`${minor}: ${entry.features.length} features`)
entry.features.forEach((f, i) => {
  console.log(`${i + 1}. ${f.kind}: ${f.title}`)
  console.log(`   ${f.text}`)
  console.log(`   ${f.path.join(' › ')}`)
})
