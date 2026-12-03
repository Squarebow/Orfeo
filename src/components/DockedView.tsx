import { useLayoutEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export type DocumentMiniViewer = 'solfege' | 'circle' | 'video'

export default function DockedView({ target, children }: { target: HTMLElement | null; children: ReactNode }) {
  // React keeps the same portal and component state as its host moves between
  // the main view and the Documents sidebar.
  const [host] = useState(() => {
    const element = document.createElement('div')
    Object.assign(element.style, { position: 'absolute', inset: '0', overflow: 'hidden' })
    return element
  })
  useLayoutEffect(() => {
    if (target) target.appendChild(host)
    else host.remove()
    return () => host.remove()
  }, [host, target])
  return createPortal(children, host)
}
