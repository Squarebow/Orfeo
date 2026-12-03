import { createHash } from 'node:crypto'
import { mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const revisionOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const saving = new Set<string>()

export async function readDocument(filePath: string) {
  if (typeof filePath !== 'string' || !/\.(pdf|docx)$/i.test(filePath)) throw new Error('Unsupported document type')
  const bytes = await readFile(filePath)
  return { bytes, revision: revisionOf(bytes) }
}

export async function saveWordDocument(filePath: string, revision: string, bytes: Uint8Array) {
  if (typeof filePath !== 'string' || !/\.docx$/i.test(filePath) || !(bytes instanceof Uint8Array)) {
    throw new Error('Invalid Word document')
  }
  const target = await realpath(filePath)
  if (saving.has(target)) return { ok: false as const, reason: 'busy' as const }
  saving.add(target)
  let scratch: string | undefined
  try {
    const { mode } = await stat(target)
    scratch = await mkdtemp(join(dirname(target), '.orfeo-save-'))
    const pending = join(scratch, 'document.docx')
    await writeFile(pending, bytes, { mode: mode & 0o777, flush: true })
    if (revisionOf(await readFile(target)) !== revision) return { ok: false as const, reason: 'changed' as const }
    await rename(pending, target)
    return { ok: true as const, revision: revisionOf(bytes) }
  } finally {
    saving.delete(target)
    if (scratch) await rm(scratch, { recursive: true, force: true }).catch(() => {})
  }
}
