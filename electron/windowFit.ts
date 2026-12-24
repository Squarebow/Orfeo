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
// In between, the app draws at 1:1. The player's own zoom (Ctrl +/−, Settings)
// multiplies on top and is what's saved and shown; the fit is never saved.
// Settings › Appearance › Fit to the window switches it off (prefs fitToWindow,
// on by default). ────────────────────────────────────────────────────────────
export const FIT_DESIGN = { w: 1720, h: 720 }   // the width the top bar needs to show everything (its three thirds), measured 22. 11.
// the window's own buttons (minimise, maximise, close) keep their size while
// the app shrinks around them, so they're left out of what's scaled
export const CAPTION_BUTTONS_W = 150
export const GROW_FROM = { w: 1920, h: 1032 }   // a maximised window on a 1920 × 1080 screen (taskbar 48)
export const MAX_GROW = 1.5

export function fitFactorFor(width: number, height: number, on: boolean): number {
  if (!on || width <= 0 || height <= 0) return 1
  const shrink = Math.min(1, (width - CAPTION_BUTTONS_W) / (FIT_DESIGN.w - CAPTION_BUTTONS_W), height / FIT_DESIGN.h)
  if (shrink < 1) return shrink
  const grow = Math.min(width / GROW_FROM.w, height / GROW_FROM.h)
  return Math.min(MAX_GROW, Math.max(1, grow))
}
