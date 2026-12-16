// ── Room for a small floating keyboard under the Playbar ─────────────────────
// 25 / 37 / 49 keys always float (utils/keyLayout.ts), opening at the bottom of
// the window. The piano roll gets just short enough that its Playbar sits above
// that window, so the keyboard never covers the falling notes; the notes fall
// a little shorter (user, 2. 12. 2026). Dragging the keyboard elsewhere leaves
// the Playbar where it is. Nothing (height 0) for 61 / 73 / 88.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { isPortableSize } from '../../utils/keyLayout'

export const SMALL_KEYBOARD_GAP = 8
import { PLAYHEAD_RATIO } from '../../utils/rollGeometry'   // the piano roll's own playbar line
const ROLL_PAD_TOP = 6        // the roll area's own top padding (App.tsx)

export default function SmallKeyboardSpace() {
  const kbH = useStore(s => (isPortableSize(s.keyboardSize) ? s.floatKeyboardH : null))
  const ref = useRef<HTMLDivElement>(null)
  const [pad, setPad] = useState(0)
  useEffect(() => {
    const col = ref.current?.parentElement
    if (!col || !kbH) { setPad(0); return }
    const fit = () => {
      const a = col.getBoundingClientRect().height - ROLL_PAD_TOP
      setPad(Math.max(0, Math.ceil(a - (a - SMALL_KEYBOARD_GAP - kbH) / PLAYHEAD_RATIO)))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(col)
    return () => ro.disconnect()
  }, [kbH])
  return <div ref={ref} aria-hidden style={{ height: pad, flexShrink: 0 }} />
}
