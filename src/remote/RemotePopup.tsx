// ── The code to scan, and what's connected (footer button, Settings) ─────
// Draggable like every card. Shows the code for this computer's home-network
// address, lets you pick another network if there are several, Reconnect (every
// device picks up again) and Forget connected devices (a new code).
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import qrcode from 'qrcode-generator'
import { X, RotateCw, Trash2, TabletSmartphone, Copy, Check } from 'lucide-react'
import { t } from '../utils/i18n'
import { useDragAnywhere } from '../components/Practice/practiceBar'
import Tooltip from '../components/Tooltip'
import { writeClipboard } from '../utils/clipboard'
import { DragGrip } from '../components/DragGrip'
import { useRemoteLink, restartLink, forgetDevices, refreshStatus } from './computerLink'
import { formatPin } from './pin'

export const useRemotePopup = create<{ open: boolean }>(() => ({ open: false }))
export const openRemotePopup = (open = true) => { useRemotePopup.setState({ open }); if (open) void refreshStatus() }

/** The QR code as an SVG path (dark squares), sized to `px`. */
function qrSvg(text: string, px: number): string {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  return qr.createSvgTag({ cellSize: Math.max(2, Math.floor(px / (qr.getModuleCount() + 8))), margin: 4, scalable: true })
}

/** A centred text with a copy icon beside it; the tick shows for a moment after a copy. */
function CopyRow({ text, copy, tip, style }: { text: string; copy: string; tip: string; style: CSSProperties }) {
  const [done, setDone] = useState(false)
  useEffect(() => { setDone(false) }, [copy])
  useEffect(() => { if (!done) return; const id = setTimeout(() => setDone(false), 1500); return () => clearTimeout(id) }, [done])
  return (
    <div data-no-drag style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 6, cursor: 'default' }}>
      <span />
      <span style={{ textAlign: 'center', userSelect: 'text', cursor: 'text', fontFamily: 'var(--font-mono)', ...style }}>{text}</span>
      <Tooltip title={done ? t`Copied` : tip} oneLine>
        <button aria-label={tip} onClick={() => setDone(writeClipboard(copy))}
          style={{ display: 'inline-flex', padding: 4, border: 'none', background: 'none', cursor: 'pointer', color: done ? 'var(--text-amber)' : 'var(--text-muted)' }}>
          {done ? <Check size={14} strokeWidth={1.75} /> : <Copy size={14} strokeWidth={1.75} />}
        </button>
      </Tooltip>
    </div>
  )
}

export default function RemotePopup() {
  const open = useRemotePopup((s) => s.open)
  const { status, devices, busy } = useRemoteLink()
  const [pick, setPick] = useState(0)
  const { off, dragProps } = useDragAnywhere('tablet-code')
  useEffect(() => { if (open) void refreshStatus() }, [open])
  // A device that's new here: show its name for a moment, then the job is done and
  // the card closes. One that only comes back (woken up, page reloaded, Reconnect)
  // leaves the card alone.
  const seen = useRef(new Set<string>())
  const [fresh, setFresh] = useState<string | null>(null)
  useEffect(() => {
    const added = devices.filter((d) => !seen.current.has(d.id))
    for (const d of added) seen.current.add(d.id)
    if (open && added.length) setFresh(added[added.length - 1].id)
  }, [devices, open])
  useEffect(() => {
    if (!open) { setFresh(null); return }
    if (!fresh) return
    const id = setTimeout(() => openRemotePopup(false), 1800)
    return () => clearTimeout(id)
  }, [fresh, open])
  const addr = status?.addresses[Math.min(pick, (status?.addresses.length ?? 1) - 1)]
  const url = status?.on && addr ? `http://${addr.address}:${status.port}/?k=${status.key}` : ''
  const page = url.replace(/\/?\?k=.*/, '')
  const svg = useMemo(() => (url ? qrSvg(url, 220) : ''), [url])
  if (!open) return null

  const small = { fontSize: 'var(--text-xs)', color: 'var(--text-muted)', lineHeight: 1.5 } as const
  const btn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text-default)', fontSize: 'var(--text-xs)', cursor: 'pointer' } as const

  return createPortal(
    <div {...dragProps} className="app-no-drag orfeo-modal-glow" role="dialog" aria-label={t`Second screen`}
      style={{
        position: 'fixed', left: `calc(50% + ${off.x}px)`, top: `calc(18% + ${off.y}px)`, transform: 'translateX(-50%)', zIndex: 11000, width: 340, maxWidth: 'calc(100vw - 32px)',
        background: 'var(--bg-modal)', border: '1px solid var(--border2)', borderRadius: 'var(--radius-lg)', padding: '14px 16px 16px',
        '--_modal-shadow': 'var(--elevation-popover)', fontFamily: 'var(--font-ui)', cursor: 'grab', display: 'grid', gap: 10,
      } as CSSProperties}>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto auto 1fr auto', alignItems: 'center', gap: 7, color: 'var(--text-amber)', fontSize: 'var(--text-sm)', fontWeight: 600 }}>
        <DragGrip /><TabletSmartphone size={14} strokeWidth={1.6} /><span>{t`Second screen`}</span>
        <button aria-label={t`Close`} onClick={() => openRemotePopup(false)} style={{ ...btn, border: 'none', padding: 2 }}><X size={14} /></button>
      </div>

      {!status?.on ? (
        <div style={small}>{busy ? t`Starting…` : status?.error ? t`Orfeo couldn't open the connection: ${status.error}` : t`Turn on Second screen in Settings › Practice.`}</div>
      ) : !addr ? (
        <div style={small}>{t`This computer isn't on a home network. Connect it to your router, by cable or Wi-Fi, then click Reconnect.`}</div>
      ) : (
        <>
          <div style={{ ...small, color: 'var(--text-default)' }}>{t`Scan with the tablet's or phone's camera. It must be on the same home network as this computer: the computer can be on a cable, the tablet or phone on the Wi-Fi.`}</div>
          <div data-no-drag style={{ background: '#fff', borderRadius: 8, padding: 6, justifySelf: 'center', width: 220, height: 220, cursor: 'default' }}
            dangerouslySetInnerHTML={{ __html: svg }} />
          <div style={{ ...small, textAlign: 'center' }}>{t`No camera? Type this address in the browser, then these numbers:`}</div>
          <CopyRow text={page.replace(/^https?:\/\//, '')} copy={page} tip={t`Copy the address`} style={{ wordBreak: 'break-all', fontSize: 'var(--text-sm)', color: 'var(--text-default)' }} />
          <CopyRow text={formatPin(status.pin)} copy={status.pin.replace(/\D/g, '')} tip={t`Copy the numbers`} style={{ fontSize: 22, letterSpacing: 2, color: 'var(--text-amber)', fontWeight: 600 }} />
          {status.addresses.length > 1 && (
            <label style={{ ...small, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 8, alignItems: 'center' }}>
              {t`Network`}
              <select value={pick} onChange={(e) => setPick(Number(e.target.value))} style={{ fontSize: 'var(--text-xs)' }}>
                {status.addresses.map((a, i) => <option key={a.address} value={i}>{a.name} · {a.address}</option>)}
              </select>
            </label>
          )}
          <div style={small}>{t`The first time, your computer may ask whether Orfeo may use your home network: allow it.`}</div>
          <div style={{ display: 'grid', gap: 4 }}>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-amber)', fontWeight: 600 }}>{t`Connected`}</div>
            {devices.length === 0
              ? <div style={small}>{t`Nothing yet.`}</div>
              : devices.map((d) => (
                <div key={d.id} style={{ ...small, color: d.id === fresh ? 'var(--text-amber)' : 'var(--text-default)', display: 'grid', gridTemplateColumns: 'minmax(0, auto) 14px', justifyContent: 'start', alignItems: 'center', gap: 6 }}>
                  <span style={{ overflowWrap: 'anywhere' }}>{d.label}</span>{d.id === fresh && <Check size={14} strokeWidth={2} />}
                </div>
              ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', justifyContent: 'start', gap: 8 }}>
            <button style={btn} onClick={() => void restartLink()}><RotateCw size={12} />{t`Reconnect`}</button>
            <button style={btn} onClick={() => { seen.current.clear(); void forgetDevices() }}><Trash2 size={12} />{t`Forget connected devices`}</button>
          </div>
        </>
      )}
    </div>,
    document.body,
  )
}
