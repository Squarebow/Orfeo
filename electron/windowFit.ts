// ── Fit to the window — the whole app is scaled as one piece, fonts, icons,
// bars, keyboard, everything in proportion, so it fills the window the way it
// was designed instead of cutting things off or looking tiny.
//
// Small windows shrink: the app is laid out at FIT_DESIGN (in CSS pixels) and
// scaled down to fill a smaller window, down to the window's minimum size (a
// 1366-pixel laptop clipped the queue button and practice mode's tempo arrows).
// Only as much as needed so nothing is cut off: about 76 % on a 1366 laptop,
// 75 % at 1330 wide, about 72 % at the smallest window (1280 wide) — the user's
// choice (22. 11.) over a 75 % floor that cut off the top bar's right end.
//
// Large screens grow: a window bigger than a maximised 1920 × 1080 one (GROW_FROM)
// scales up in proportion, by the tighter of width and height, so a 2560 × 1440
// screen at Windows' 100 % looks like a 1080 screen, only bigger: about 133 %.
// It stops at MAX_GROW (150 %, the user's choice 24. 12.) so very big screens
// give the falling notes more room instead of ever-bigger buttons.
//
// An upright monitor is narrow but tall: there the top bar puts the play
// controls on a line of their own (TopBar.tsx), so it needs only UPRIGHT_W and
// everything is drawn bigger: about 74 % on 1080 × 1920 instead of 59 %. It
// comes in gradually between a square window and one a quarter taller than wide.
//
// In between, the app draws at 1:1. The player's own zoom (Ctrl +/−, Settings)
// multiplies on top and is what's saved and shown; the fit is never saved.
// Settings › Appearance › Fit to the window switches it off (prefs fitToWindow,
// on by default). ────────────────────────────────────────────────────────────
export const FIT_DESIGN = { w: 1720, h: 720 }   // the width the top bar needs to show everything (its three thirds), measured 22. 11.
// the window's own buttons (minimise, maximise, close) keep their size while
// the app shrinks around them, so they're left out of what's scaled
export const CAPTION_BUTTONS_W = 150
export const UPRIGHT_W = 1400   // the same for a window taller than wide, measured 25. 12.
export const GROW_FROM = { w: 1920, h: 1032 }   // a maximised window on a 1920 × 1080 screen (taskbar 48)
export const MAX_GROW = 1.5

export function fitFactorFor(width: number, height: number, on: boolean): number {
  if (!on || width <= 0 || height <= 0) return 1
  const upright = Math.min(1, Math.max(0, (height / width - 1) / 0.25))   // 0 square or wide … 1 clearly upright
  const designW = FIT_DESIGN.w - (FIT_DESIGN.w - UPRIGHT_W) * upright
  const shrink = Math.min(1, (width - CAPTION_BUTTONS_W) / (designW - CAPTION_BUTTONS_W), height / FIT_DESIGN.h)
  if (shrink < 1) return shrink
  const grow = Math.min(width / GROW_FROM.w, height / GROW_FROM.h)
  return Math.min(MAX_GROW, Math.max(1, grow))
}

// ── The smallest window: 1280 × 680, unless a connected screen has less room
// than that (an upright monitor is 1080 or 1200 wide; a small laptop with big
// Windows scaling can be under 680 tall). A window that may not get as small as
// its screen hangs off the edge, even maximised (#18, giang17). Taken over all
// connected screens, not only the window's own, so it's already right when the
// window is moved there and maximised in one go. ─────────────────────────────
export const MIN_WINDOW = { w: 1280, h: 680 }
export function smallestWindow(screens: { width: number; height: number }[]): { w: number; h: number } {
  let { w, h } = MIN_WINDOW
  for (const s of screens) {
    if (s.width > 0) w = Math.min(w, s.width)
    if (s.height > 0) h = Math.min(h, s.height)
  }
  return { w: Math.floor(w), h: Math.floor(h) }
}
