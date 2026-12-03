import JSZip from 'jszip'

const DOCUMENT_PART = 'word/document.xml'
const XML_NS = 'http://www.w3.org/XML/1998/namespace'

type RunText = { node: Element; text: string }
type Paragraph = { element: Element; runs: RunText[]; text: string }

async function openWordDocument(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes)
  const part = zip.file(DOCUMENT_PART)
  if (!part) throw new Error('Word document body is missing')
  const xml = new DOMParser().parseFromString(await part.async('string'), 'application/xml')
  const ns = xml.documentElement.namespaceURI
  const body = ns && xml.getElementsByTagNameNS(ns, 'body')[0]
  if (!ns || !body || xml.querySelector('parsererror')) throw new Error('Invalid Word document body')
  const paragraphs: Paragraph[] = Array.from(body.getElementsByTagNameNS(ns, 'p')).map((element) => {
    const runs: RunText[] = []
    const readRuns = (parent: Element) => {
      for (const node of Array.from(parent.children)) {
        if (node.namespaceURI !== ns) continue
        switch (node.localName) {
          case 't': runs.push({ node, text: node.textContent ?? '' }); break
          case 'tab': runs.push({ node, text: '\t' }); break
          case 'br':
            if (!node.getAttributeNS(ns, 'type') || node.getAttributeNS(ns, 'type') === 'textWrapping') runs.push({ node, text: '\n' })
            break
          case 'r':
          case 'hyperlink':
          case 'smartTag':
          case 'ins':
          case 'sdt':
          case 'sdtContent':
            readRuns(node)
        }
      }
    }
    readRuns(element)
    return { element, runs, text: runs.map((run) => run.text).join('') }
  })
  return { zip, xml, ns, paragraphs }
}

export async function wordParagraphs(bytes: Uint8Array): Promise<string[]> {
  const { paragraphs } = await openWordDocument(bytes)
  return paragraphs.map((paragraph) => paragraph.text)
}

export async function updateWordParagraphs(bytes: Uint8Array, edits: ReadonlyMap<number, string>) {
  const { zip, xml, ns, paragraphs } = await openWordDocument(bytes)
  const make = (tag: string) => xml.createElementNS(ns, 'w:' + tag)
  const makeText = (text: string) => text.split(/([\n\t])/).filter(Boolean).map((part) => {
    if (part === '\n') return make('br')
    if (part === '\t') return make('tab')
    const node = make('t')
    node.setAttributeNS(XML_NS, 'xml:space', 'preserve')
    node.textContent = part
    return node
  })

  for (const [index, text] of edits) {
    const paragraph = paragraphs[index]
    if (!paragraph || paragraph.text === text) continue
    if (!paragraph.runs.length) {
      const run = make('r')
      run.append(...makeText(text))
      paragraph.element.append(run)
      continue
    }

    // Preserve the formatted runs surrounding the changed text. Insert new
    // text in the first run touched by the edit, using that run's formatting.
    const original = paragraph.text
    let start = 0
    while (start < original.length && start < text.length && original[start] === text[start]) start++
    let oldEnd = original.length
    let newEnd = text.length
    while (oldEnd > start && newEnd > start && original[oldEnd - 1] === text[newEnd - 1]) {
      oldEnd--
      newEnd--
    }
    const insertedText = text.slice(start, newEnd)
    let offset = 0
    let inserted = false
    for (const run of paragraph.runs) {
      const end = offset + run.text.length
      const first = !inserted && offset <= start && (end > start || (end === start && start === original.length))
      const intersects = offset < oldEnd && end > start
      if (first || intersects) {
        const before = run.text.slice(0, Math.max(0, start - offset))
        const after = run.text.slice(Math.max(0, oldEnd - offset))
        run.node.replaceWith(...makeText(before + (first ? insertedText : '') + after))
        if (first) inserted = true
      }
      offset = end
    }
  }

  zip.file(DOCUMENT_PART, new XMLSerializer().serializeToString(xml))
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
