// ── Copy a text to the clipboard ────────────────────────────────────────────
// Uses execCommand('copy') on a throwaway textarea, NOT navigator.clipboard:
// the async Clipboard API rejects under Electron with "Document is not focused"
// after a context-menu interaction, so nothing lands on the OS clipboard.
// execCommand is deprecated but still the reliable path inside Electron's
// Chromium.
export function writeClipboard(text: string): boolean {
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0'
    document.body.appendChild(ta)
    ta.focus({ preventScroll: true })
    ta.select()
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}
