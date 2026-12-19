// ── A tooltip's text, ready to be broken into even lines ─────────────────────
// The box breaks its lines so they come out about equally long (the window does
// that, never inside a word: text-wrap balance in Tooltip.tsx). Breaks typed
// into the text would spoil it, so they go: a short text becomes one paragraph,
// a longer one keeps only the breaks after a finished sentence. A list (a line
// starting with a bullet, a dash or a number) keeps every line.

const SHORT = 130
const LIST = /^\s*(?:[•·–—-]|\d+[.)])\s/

export function tooltipParagraphs(text: string): string[] {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  if (lines.length < 2) return lines
  if (lines.some(l => LIST.test(l))) return lines
  if (lines.join(' ').length <= SHORT) return [lines.join(' ')]
  const out = [lines[0]]
  for (const l of lines.slice(1)) {
    if (/[.!?:]["”»)]*$/.test(out[out.length - 1])) out.push(l)
    else out[out.length - 1] += ' ' + l
  }
  return out
}
