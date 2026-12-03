import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { t } from '../utils/i18n'

const wordPage = `<!doctype html><html><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<style>
  html, body { margin: 0; color: #16161a; background: #17171e; }
  .docx-wrapper { padding: 16px !important; background: #17171e !important; }
  .docx-wrapper > section.docx { max-width: 100%; overflow-wrap: anywhere; box-sizing: border-box; }
  .docx img { max-width: 100%; }
</style></head><body><main></main></body></html>`

export function WordPreview({ bytes, title }: { bytes: Uint8Array<ArrayBuffer>; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const onLoad = async () => {
    const document = frame.current?.contentDocument
    const page = document?.querySelector('main')
    if (!document || !page) return
    document.addEventListener('click', (event) => {
      if ((event.target as Element | null)?.closest?.('a')) event.preventDefault()
    })
    try {
      const { renderAsync } = await import('docx-preview')
      await renderAsync(bytes, page, undefined, { useBase64URL: true, renderAltChunks: false })
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }

  return (
    <div className="orfeo-document-frame">
      <iframe ref={frame} title={title} sandbox="allow-same-origin" srcDoc={wordPage}
        onLoad={() => void onLoad()} style={{ visibility: status === 'ready' ? 'visible' : 'hidden' }} />
      {status !== 'ready' && (
        <div className="orfeo-document-message" role="status">
          {status === 'loading' ? t`Loading Word document…` : t`This Word document could not be previewed.`}
        </div>
      )}
    </div>
  )
}

export function PdfPreview({ bytes, title }: { bytes: Uint8Array<ArrayBuffer>; title: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [pageNumber, setPageNumber] = useState(1)
  const [error, setError] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scrollPane = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let current = true
    let destroy: (() => Promise<void>) | undefined
    const load = async () => {
      try {
        const [viewer, worker] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ])
        if (!current) return
        viewer.GlobalWorkerOptions.workerSrc = worker.default
        const loading = viewer.getDocument({ data: bytes.slice(), enableXfa: false })
        destroy = () => loading.destroy()
        const document = await loading.promise
        if (current) setPdf(document)
      } catch {
        if (current) setError(true)
      }
    }
    void load()
    return () => { current = false; void destroy?.().catch(() => {}) }
  }, [bytes])

  useEffect(() => {
    if (!pdf) return
    let current = true
    let render: RenderTask | undefined
    const draw = async () => {
      try {
        const page = await pdf.getPage(pageNumber)
        const output = canvas.current
        if (!current || !output) return
        const size = page.getViewport({ scale: 1 })
        const scale = Math.min(2, 2200 / Math.max(size.width, size.height))
        const viewport = page.getViewport({ scale })
        output.width = Math.ceil(viewport.width)
        output.height = Math.ceil(viewport.height)
        output.style.width = `${Math.ceil(size.width)}px`
        render = page.render({ canvas: output, viewport })
        await render.promise
      } catch {
        if (current) setError(true)
      }
    }
    void draw()
    return () => { current = false; render?.cancel() }
  }, [pdf, pageNumber])

  const changePage = (next: number) => {
    setPageNumber(next)
    scrollPane.current?.scrollTo(0, 0)
  }

  if (error || !pdf) {
    return (
      <div className="orfeo-document-message" role="status">
        {error ? t`This PDF could not be previewed. It may be damaged or password-protected.` : t`Loading PDF…`}
      </div>
    )
  }

  return (
    <>
      <div className="orfeo-document-pages">
        <button type="button" aria-label={t`Previous page`} title={t`Previous page`}
          disabled={pageNumber === 1} onClick={() => changePage(pageNumber - 1)}><ChevronLeft size={16} /></button>
        <span aria-live="polite">{t`Page ${pageNumber} of ${pdf.numPages}`}</span>
        <button type="button" aria-label={t`Next page`} title={t`Next page`}
          disabled={pageNumber === pdf.numPages} onClick={() => changePage(pageNumber + 1)}><ChevronRight size={16} /></button>
      </div>
      <div ref={scrollPane} className="orfeo-document-canvas" tabIndex={0} aria-label={t`PDF preview`}>
        <canvas ref={canvas} role="img" aria-label={t`${title}, page ${pageNumber}`} />
      </div>
    </>
  )
}
