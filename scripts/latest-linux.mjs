// Writes release/latest-linux.yml, the file installed Linux copies of Orfeo read to
// find a new version (electron-updater: the AppImage replaces itself, a .deb or .rpm
// is installed with the system's password prompt). electron-builder writes one, but
// appimage-update-info.sh changes the AppImage afterwards, so its checksum and size
// would be wrong. This lists every Linux package in the folder again from the real
// files, keeping electron-builder's version and release date. No blockMapSize: the
// rebuilt AppImage carries no block map, so updates download it whole (AppImage
// managers have the .zsync for partial downloads).
//
// usage: node scripts/latest-linux.mjs <release folder> <version>

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [dir, version] = process.argv.slice(2)
if (!dir || !version) { console.error('usage: node scripts/latest-linux.mjs <release folder> <version>'); process.exit(1) }
const fail = (why) => { console.error(`::error::latest-linux.yml: ${why}`); process.exit(1) }

const yml = join(dir, 'latest-linux.yml')
const old = existsSync(yml) ? readFileSync(yml, 'utf8') : ''
const oldVersion = old.match(/^version:\s*(.+)$/m)?.[1].trim()
if (oldVersion && oldVersion !== version) fail(`electron-builder wrote version ${oldVersion}, expected ${version}`)
const releaseDate = old.match(/^releaseDate:\s*(.+)$/m)?.[1].trim() ?? `'${new Date().toISOString()}'`

// AppImage first: electron-updater's top-level path/sha512 is the AppImage's
const order = ['.AppImage', '.deb', '.rpm']
const files = readdirSync(dir)
  .filter(f => order.some(e => f.endsWith(e)) && f.includes(version))
  .sort((a, b) => order.findIndex(e => a.endsWith(e)) - order.findIndex(e => b.endsWith(e)))
for (const e of order) if (!files.some(f => f.endsWith(e))) fail(`no ${e} for ${version} in ${dir}`)

const entry = (f) => {
  const p = join(dir, f)
  return { url: f, sha512: createHash('sha512').update(readFileSync(p)).digest('base64'), size: statSync(p).size }
}
const list = files.map(entry)
const out = [
  `version: ${version}`,
  'files:',
  ...list.flatMap(f => [`  - url: ${f.url}`, `    sha512: ${f.sha512}`, `    size: ${f.size}`]),
  `path: ${list[0].url}`,
  `sha512: ${list[0].sha512}`,
  `releaseDate: ${releaseDate}`,
  '',
].join('\n')
writeFileSync(yml, out)
console.log(out)
if (process.env.GITHUB_STEP_SUMMARY) {
  writeFileSync(process.env.GITHUB_STEP_SUMMARY, `### latest-linux.yml\n${list.map(f => `- \`${f.url}\` (${(f.size / 1048576).toFixed(1)} MB)`).join('\n')}\n`, { flag: 'a' })
}
