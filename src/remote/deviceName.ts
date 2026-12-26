// ── What a tablet or phone is called ────────────────────────────────────────
// A name typed on the device wins. Otherwise what its browser tells: some
// Android browsers name the model, Chrome only says "Android", and Apple never
// says more than iPhone or iPad.

export const NAME_MAX = 40

/** A typed name: one line, no odd characters, not endless. */
export function cleanName(typed: string): string {
  return [...typed.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, NAME_MAX).join('').trim()
}

/** Samsung's model codes in words; other makers put the name itself there. */
function niceModel(code: string): string {
  const a = /^SM-([AM])(\d\d)\d/i.exec(code)
  if (a) return `Samsung Galaxy ${a[1].toUpperCase()}${a[2]}`
  const s = /^SM-S9([0-4])([168])/i.exec(code)
  if (s) return `Samsung Galaxy S${22 + Number(s[1])}${{ 1: '', 6: '+', 8: ' Ultra' }[s[2]]}`
  if (/^SM-[XTP]\d/i.test(code)) return 'Samsung Galaxy Tab'
  if (/^(SM|GT)-/i.test(code)) return 'Samsung Galaxy'
  return code
}

/** The model an Android browser gives, if it gives one. */
function androidModel(ua: string): string {
  const parts = (/\(([^)]*)\)/.exec(ua)?.[1] ?? '').split(';').map((p) => p.trim())
  const at = parts.findIndex((p) => /^Android\b/.test(p))
  const model = at < 0 ? '' : cleanName((parts.slice(at + 1).find((p) => !/^(K|wv|Mobile|Tablet|rv:.*|[a-z]{2}([-_][a-z]{2})?)$/i.test(p)) ?? '').replace(/ Build\/.*$/, ''))
  return model ? niceModel(model) : ''
}

/** touch: the page's own hint, because an iPad's browser says it's a Mac */
export function deviceLabel(ua: string, touch = false): string {
  const model = androidModel(ua)
  if (model) return model
  const device = /iPad/.test(ua) || (touch && /Macintosh/.test(ua)) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android'
    : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Browser'
  const browser = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /CriOS|Chrome\//.test(ua) && !/Edg/.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox'
    : /Edg/.test(ua) ? 'Edge' : /Safari\//.test(ua) ? 'Safari' : ''
  return browser ? `${device} · ${browser}` : device
}
