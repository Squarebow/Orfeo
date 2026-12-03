import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, FileText, Folder, FolderOpen, RefreshCw } from 'lucide-react'
import DocumentResizeHandle from './DocumentResizeHandle'
import type { DocumentMiniViewer } from './DockedView'
import { PdfPreview, WordPreview } from './DocumentPreview'
import { t } from '../utils/i18n'
import './documentsView.css'

type Entry = { path: string; name: string; isDir: boolean }
type OpenDocument = { entry: Entry; bytes: Uint8Array<ArrayBuffer>; revision: string }
type Listing = { path: string; entries: Entry[]; error: boolean }
type Draft = { original: string[]; edits: Map<number, string> }

const isWord = (entry: Entry) => /\.docx$/i.test(entry.name)
const isDocument = (name: string) => !name.startsWith('~$') && /\.(docx|pdf)$/i.test(name)
const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path

export default function DocumentsView({ miniViewer, onMiniViewerChange, miniSlotRef, hasOpenedVideo }: {
  miniViewer: DocumentMiniViewer | null
  onMiniViewerChange: (viewer: DocumentMiniViewer | null) => void
  miniSlotRef: (slot: HTMLDivElement | null) => void
  hasOpenedVideo: boolean
}) {
  const layout = useRef<HTMLElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [sideWidth, setSideWidth] = useState<number | null>(null)
  const [miniHeight, setMiniHeight] = useState(312)
  const minWidth = 224
  const maxWidth = Math.max(minWidth, Math.min(680, Math.floor(size.width - 380)))
  const width = Math.max(minWidth, Math.min(maxWidth, sideWidth ?? Math.round(size.width * .24), sideWidth ?? 340))
  const minHeight = 178
  const maxHeight = Math.max(minHeight, Math.floor(size.height - 160))
  const height = Math.min(miniHeight, maxHeight)

  useEffect(() => {
    if (!layout.current) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ width, height })
    })
    observer.observe(layout.current)
    return () => observer.disconnect()
  }, [])
  const [folders, setFolders] = useState<string[]>([])
  const [listing, setListing] = useState<Listing | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [entry, setEntry] = useState<Entry | null>(null)
  const [document, setDocument] = useState<OpenDocument | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [message, setMessage] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const folder = folders.at(-1)

  useEffect(() => {
    let current = true
    void window.electronAPI.documentsRoot().then((path) => {
      if (current) setFolders([path])
    }).catch(() => { if (current) setMessage(t`The Desktop folder could not be opened.`) })
    return () => { current = false }
  }, [])

  useEffect(() => {
    if (!folder) return
    let current = true
    void window.electronAPI.listDir(folder).then((result) => {
      if (!current) return
      setListing({
        path: folder,
        entries: result.entries.filter((item) => item.isDir || isDocument(item.name)),
        error: !result.ok,
      })
    }).catch(() => { if (current) setListing({ path: folder, entries: [], error: true }) })
    return () => { current = false }
  }, [folder, refresh])

  useEffect(() => {
    if (!entry) return
    let current = true
    void window.electronAPI.readDocument(entry.path).then((file) => {
      if (current) setDocument({ entry, ...file })
    }).catch(() => { if (current) setLoadError(true) })
    return () => { current = false }
  }, [entry])

  const chooseFolder = async () => {
    try {
      const chosen = await window.electronAPI.chooseDocumentFolder(folder ?? '')
      if (chosen) setFolders([chosen])
    } catch {
      setMessage(t`The folder picker could not be opened.`)
    }
  }

  const selectDocument = async (next: Entry) => {
    if (busy || (next.path === entry?.path && !loadError)) return
    if (!(await confirmDiscard())) return
    setDraft(null)
    setDocument(null)
    setLoadError(false)
    setMessage('')
    setEntry(next)
  }

  async function confirmDiscard() {
    if (draft?.edits.size) {
      const result = await window.electronAPI.showMessageBox({
        type: 'question',
        message: t`Discard unsaved changes to ${entry?.name ?? ''}?`,
        buttons: [t`Keep editing`, t`Discard changes`],
        defaultId: 0,
        cancelId: 0,
      })
      return result.response === 1
    }
    return true
  }

  const editWord = async () => {
    if (!document || !isWord(document.entry)) return
    setBusy(true)
    setMessage('')
    try {
      const { wordParagraphs } = await import('../utils/wordText')
      const original = await wordParagraphs(document.bytes)
      if (!original.length) {
        setMessage(t`This Word document has no editable paragraphs.`)
        return
      }
      setDraft({ original, edits: new Map() })
    } catch {
      setMessage(t`This Word document could not be opened for editing.`)
    } finally {
      setBusy(false)
    }
  }

  const saveWord = async () => {
    if (!document || !draft?.edits.size) return
    setBusy(true)
    setMessage('')
    try {
      const { updateWordParagraphs } = await import('../utils/wordText')
      const bytes = new Uint8Array(await updateWordParagraphs(document.bytes, draft.edits))
      const result = await window.electronAPI.saveWordDocument(document.entry.path, document.revision, bytes)
      if (!result.ok) {
        setMessage(result.reason === 'changed'
          ? t`The file changed on disk. Your draft is still open and the file was not overwritten.`
          : t`This file is already being saved. Try again.`)
        return
      }
      setDocument({ ...document, bytes, revision: result.revision })
      setDraft(null)
      setMessage(t`Saved`)
    } catch {
      setMessage(t`The file could not be saved. Your draft is still open.`)
    } finally {
      setBusy(false)
    }
  }

  const listingReady = listing?.path === folder

  return (
    <section ref={layout} className="orfeo-documents" aria-label={t`Documents`}
      style={{ gridTemplateColumns: `minmax(0, ${width}px) 8px minmax(0, 1fr)` }}>
      <aside className="orfeo-documents-files" aria-label={t`Document files`}>
        <div className="orfeo-documents-bar">
          <button type="button" title={t`Parent folder`} aria-label={t`Parent folder`}
            disabled={folders.length < 2} onClick={() => setFolders((path) => path.slice(0, -1))}>
            <ChevronLeft size={16} />
          </button>
          <span className="orfeo-documents-folder" title={folder}>{folder ? folderName(folder) : t`Documents`}</span>
          <button type="button" title={t`Choose folder`} aria-label={t`Choose folder`} onClick={() => void chooseFolder()}>
            <FolderOpen size={16} />
          </button>
          <button type="button" title={t`Refresh folder`} aria-label={t`Refresh folder`} onClick={() => setRefresh((value) => value + 1)}>
            <RefreshCw size={14} />
          </button>
        </div>
        <div className="orfeo-documents-file-list">
          {!listingReady && !message && <p role="status">{t`Loading folder…`}</p>}
          {listingReady && listing?.error && <p role="status">{t`This folder could not be opened.`}</p>}
          {listingReady && !listing?.error && !listing?.entries.length && <p>{t`No PDFs or Word documents in this folder.`}</p>}
          {listingReady && listing?.entries.map((item) => (
            <button type="button" className="orfeo-documents-entry" aria-current={entry?.path === item.path ? 'true' : undefined}
              key={item.path} title={item.name} onClick={() => {
                if (item.isDir) setFolders((path) => [...path, item.path])
                else void selectDocument(item)
              }}>
              {item.isDir ? <Folder size={15} /> : <FileText size={15} />}
              <span>{item.name}</span>
            </button>
          ))}
        </div>
        <div className="orfeo-documents-mini-tabs" role="group" aria-label={t`Mini viewer`}>
          {([
            ['solfege', t`Solfège`],
            ['circle', t`Circle`],
            ['video', t`Video`],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={miniViewer === id}
              disabled={id === 'video' && !hasOpenedVideo}
              title={id === 'video' && !hasOpenedVideo ? t`Open a video in the full Video view first` : label}
              onClick={() => onMiniViewerChange(miniViewer === id ? null : id)}>{label}</button>
          ))}
        </div>
        {miniViewer && (
          <>
            <DocumentResizeHandle axis="height" label={t`Resize mini viewer height`}
              size={height} min={minHeight} max={maxHeight} onChange={setMiniHeight} />
            <div ref={miniSlotRef} className="orfeo-documents-mini-slot" style={{ height }} />
          </>
        )}
      </aside>
      <DocumentResizeHandle axis="width" label={t`Resize document sidebar width`}
        size={width} min={minWidth} max={maxWidth} onChange={setSideWidth} />
      <div className="orfeo-documents-reader">
        <div className="orfeo-documents-bar">
          <span className="orfeo-documents-title" title={entry?.name}>{entry?.name ?? t`Document preview`}</span>
          {message && <span className="orfeo-documents-status" role="status">{message}</span>}
          {draft ? (
            <>
              <button type="button" className="orfeo-document-action" disabled={busy}
                onClick={() => void confirmDiscard().then((discard) => { if (discard) { setDraft(null); setMessage('') } })}>{draft.edits.size ? t`Discard changes` : t`Done`}</button>
              <button type="button" className="orfeo-document-action is-primary" disabled={busy || !draft.edits.size}
                onClick={() => void saveWord()}>{busy ? t`Saving…` : t`Save`}</button>
            </>
          ) : document && isWord(document.entry) && (
            <button type="button" className="orfeo-document-action" disabled={busy}
              onClick={() => void editWord()}>{t`Edit text`}</button>
          )}
        </div>
        {draft ? (
          <div className="orfeo-word-editor" aria-label={t`Edit Word document`}>
            <div className="orfeo-word-sheet">
              {draft.original.map((original, index) => {
                const value = draft.edits.get(index) ?? original
                return (
                  <textarea key={index} aria-label={t`Paragraph ${index + 1}`} value={value} disabled={busy}
                    rows={Math.max(1, value.split('\n').length)}
                    onChange={(event) => {
                      const next = event.currentTarget.value
                      setDraft((current) => {
                        if (!current) return current
                        const edits = new Map(current.edits)
                        if (next === original) edits.delete(index)
                        else edits.set(index, next)
                        return { ...current, edits }
                      })
                    }} />
                )
              })}
            </div>
          </div>
        ) : document ? (
          isWord(document.entry)
            ? <WordPreview key={document.revision} bytes={document.bytes} title={document.entry.name} />
            : <PdfPreview key={document.entry.path} bytes={document.bytes} title={document.entry.name} />
        ) : (
          <div className="orfeo-document-message" role="status">
            {loadError ? t`This file could not be opened.` : entry ? t`Loading document…` : t`Choose a PDF or Word document to preview.`}
          </div>
        )}
      </div>
    </section>
  )
}
