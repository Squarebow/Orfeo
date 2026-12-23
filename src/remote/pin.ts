// ── The six numbers to type instead of scanning the code ───────────────────
// For a tablet or phone without a camera: type Orfeo's address, then these
// numbers; Orfeo answers with the key the code would have given. Shared by the
// computer (shows them), the server (checks them) and the page (asks for them).
export const PIN_LEN = 6

/** what was typed → the six numbers, or null when it isn't six numbers */
export function cleanPin(typed: string): string | null {
  const digits = typed.replace(/[\s-]/g, '')
  return new RegExp(`^\\d{${PIN_LEN}}$`).test(digits) ? digits : null
}

/** 482917 → "482 917", easier to read off a screen */
export function formatPin(pin: string): string {
  return `${pin.slice(0, 3)} ${pin.slice(3)}`
}

export function newPin(): string {
  const n = new Uint32Array(1)
  crypto.getRandomValues(n)
  return String(n[0] % 10 ** PIN_LEN).padStart(PIN_LEN, '0')
}
