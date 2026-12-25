import { useEffect, useRef } from 'react'
import { Application, Graphics } from 'pixi.js'
import { useStore } from '../../store'
import { themeVersion } from '../../theme/applyTheme'
import { shownColour } from '../../theme/noteShades'
import { HitEffectsRenderer } from '../PianoRoll/HitEffects'

// ── Visual Effects, seen before you play: a strip of piano roll where notes keep
// falling onto a playbar, each setting off the chosen effect. The same drawing
// as the piano roll's (HitEffects.ts), with the colour, pattern and glow as set. ─
const H = 150, LINE_Y = 104
const FALL = 70        // px a second
const NOTE_W = 14
// one round: when each note lands (seconds), where (0–1 across), how long, whose hand
const ROUND_SEC = 4.8
const NOTES: { at: number; x: number; len: number; hand: 'l' | 'r' }[] = [
  { at: 0.0, x: 0.14, len: 0.7, hand: 'l' }, { at: 0.6, x: 0.56, len: 0.45, hand: 'r' }, { at: 1.2, x: 0.70, len: 0.45, hand: 'r' },
  { at: 1.8, x: 0.86, len: 0.7, hand: 'r' }, { at: 2.4, x: 0.28, len: 0.7, hand: 'l' }, { at: 3.0, x: 0.63, len: 0.45, hand: 'r' },
  { at: 3.6, x: 0.42, len: 0.6, hand: 'l' }, { at: 3.6, x: 0.78, len: 0.6, hand: 'r' },
]

function readColours() {
  const cs = getComputedStyle(document.documentElement)
  const num = (name: string, fallback: number) => {
    const m = /#([0-9a-f]{6})/i.exec(shownColour(cs.getPropertyValue(name).trim()))
    return m ? parseInt(m[1], 16) : fallback
  }
  return { bg: num('--roll-bg', 0x0f0f12), line: num('--roll-playhead', 0xc6c8c8), l: num('--hand-lh', 0x6270a5), r: num('--hand-rh', 0xcb636c) }
}

export function HitEffectPreview({ label }: { label: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const app = new Application()
    let gone = false, stop = () => {}
    let c = readColours()
    app.init({ background: c.bg, width: el.clientWidth || 400, height: H, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true }).then(() => {
      if (gone) { app.destroy(false); return }
      app.canvas.style.display = 'block'
      el.appendChild(app.canvas)
      const notes = new Graphics(), line = new Graphics()
      app.stage.addChild(notes, line)
      const effects = new HitEffectsRenderer(app.stage)
      const size = new ResizeObserver(() => { if (el.clientWidth) app.renderer.resize(el.clientWidth, H) })
      size.observe(el)
      let seen = themeVersion(), t = -0.8
      const draw = () => {
        if (seen !== themeVersion()) { seen = themeVersion(); c = readColours(); app.renderer.background.color = c.bg }
        const before = t
        t += Math.min(app.ticker.elapsedMS, 100) / 1000
        const w = app.screen.width, s = useStore.getState()
        effects.setBloomParams({ threshold: s.hitEffectBloomThreshold, intensity: s.hitEffectBloomIntensity, spread: s.hitEffectBloomSpread })
        notes.clear()
        for (const n of NOTES) {
          const x = n.x * w, colour = c[n.hand]
          const round = Math.floor((t - n.at) / ROUND_SEC)
          if (t >= n.at && round !== Math.floor((before - n.at) / ROUND_SEC)) {
            effects.spawn(s.hitEffectPattern, x, LINE_Y, s.hitEffectColor ? parseInt(s.hitEffectColor.replace('#', ''), 16) : colour)
          }
          for (const k of [round, round + 1]) {   // the one that landed last, and the next
            if (k < 0) continue
            const bottom = LINE_Y + (t - n.at - k * ROUND_SEC) * FALL, top = bottom - n.len * FALL
            if (top > H || bottom < 0) continue
            notes.roundRect(x - NOTE_W / 2, top, NOTE_W, bottom - top, 2).fill({ color: colour })
          }
        }
        line.clear().rect(0, LINE_Y - 1, w, 2).fill({ color: c.line, alpha: 0.75 })
      }
      app.ticker.add(draw)
      stop = () => { size.disconnect(); app.ticker.remove(draw); effects.destroy(); el.removeChild(app.canvas); app.destroy(false, { children: true }) }
    }).catch(e => console.error('[Orfeo] effect preview:', e))
    return () => { gone = true; stop() }
  }, [])
  return <div ref={box} role="img" aria-label={label} style={{ height: H, marginTop: 14, borderRadius: 'var(--radius-md)', overflow: 'hidden', background: 'var(--roll-bg)' }} />
}
