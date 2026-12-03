import { useRef } from 'react'
import { GripHorizontal, GripVertical } from 'lucide-react'

export default function DocumentResizeHandle({ axis, label, size, min, max, onChange }: {
  axis: 'width' | 'height'
  label: string
  size: number
  min: number
  max: number
  onChange: (size: number) => void
}) {
  const drag = useRef<{ pointer: number; coordinate: number; size: number } | null>(null)
  const width = axis === 'width'
  const clamp = (next: number) => onChange(Math.round(Math.max(min, Math.min(max, next))))
  return (
    <div
      className={`orfeo-documents-resize orfeo-documents-resize-${axis}`}
      role="separator"
      aria-orientation={width ? 'vertical' : 'horizontal'}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={size}
      title={label}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.currentTarget.focus()
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { pointer: event.pointerId, coordinate: width ? event.clientX : event.clientY, size }
      }}
      onPointerMove={(event) => {
        const start = drag.current
        if (start?.pointer !== event.pointerId) return
        const delta = width ? event.clientX - start.coordinate : start.coordinate - event.clientY
        clamp(start.size + delta)
      }}
      onLostPointerCapture={() => { drag.current = null }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 48 : 16
        if (event.key === (width ? 'ArrowRight' : 'ArrowUp')) clamp(size + step)
        else if (event.key === (width ? 'ArrowLeft' : 'ArrowDown')) clamp(size - step)
        else if (event.key === 'Home') clamp(min)
        else if (event.key === 'End') clamp(max)
        else return
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      {width ? <GripVertical size={13} aria-hidden /> : <GripHorizontal size={14} aria-hidden />}
    </div>
  )
}
