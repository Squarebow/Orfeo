// ── A phone in your hand: big buttons and where you are in the song ─────────
import type { ReactNode } from 'react'
import { t } from '../../utils/i18n'
import { useShortScreen, useRemoteView, PlayButton, BarStartButton, TempoButtons, HandButtons, WaitButton, LoopButton, WayButtons, LogButton } from './RemoteButtons'

/** `corner`: the buttons at the right end of the top line */
export default function PhoneRemote({ corner }: { corner: ReactNode }) {
  const v = useRemoteView()
  const short = useShortScreen()
  return (
    <div style={{ height: '100%', display: 'grid', gridTemplateRows: 'auto 1fr auto', gridTemplateColumns: 'minmax(0, 1fr)', padding: `calc(${short ? 4 : 10}px + env(safe-area-inset-top)) 16px calc(${short ? 8 : 16}px + env(safe-area-inset-bottom))`, gap: short ? 8 : 16, boxSizing: 'border-box' }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'grid', gridTemplateColumns: short ? 'minmax(0, 1fr) auto auto' : 'minmax(0, 1fr) auto', columnGap: 12, alignItems: 'center' }}>
          <div style={{ fontSize: 17, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.title}</div>
          <div style={{ order: 2, marginRight: -12 }}>{corner}</div>
          <div style={{ order: short ? 1 : 3, fontSize: 14, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>{t`Bar ${v.bar} of ${v.bars}`}</div>
        </div>
        <div style={{ height: 4, borderRadius: 2, background: 'var(--state-hover-bg)', marginTop: short ? 4 : 10, overflow: 'hidden' }}>
          <div style={{ width: `${v.progress * 100}%`, height: '100%', background: 'var(--text-amber)' }} />
        </div>
      </div>
      {/* held sideways: play and tempo under one thumb, the rest under the other */}
      <div style={{ display: 'grid', gridTemplateColumns: short ? '1fr 1fr' : 'minmax(0, 1fr)', alignContent: 'center', alignItems: 'center', justifyItems: 'center', gap: 20 }}>
       <div style={{ display: 'grid', justifyItems: 'center', gap: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', gap: 16, alignItems: 'center' }}>
          <BarStartButton big />
          <PlayButton big />
        </div>
        <TempoButtons big />
       </div>
       <div style={{ display: 'grid', justifyItems: 'center', gap: short ? 12 : 20 }}>
        <HandButtons />
        <div style={{ display: 'grid', gridAutoFlow: 'column', gap: 8 }}>
          <WaitButton />
          <LoopButton />
          <LogButton />
        </div>
        {short && <WayButtons />}
       </div>
      </div>
      {!short && <div style={{ display: 'grid', justifyItems: 'center' }}><WayButtons /></div>}
    </div>
  )
}
