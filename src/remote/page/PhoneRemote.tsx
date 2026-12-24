// ── A phone in your hand: big buttons and where you are in the song ─────────
import { t } from '../../utils/i18n'
import { useRemoteView, PlayButton, BarStartButton, TempoButtons, HandButtons, WaitButton, LoopButton, WayButtons, LogButton } from './RemoteButtons'

export default function PhoneRemote() {
  const v = useRemoteView()
  return (
    <div style={{ height: '100%', display: 'grid', gridTemplateRows: 'auto 1fr auto', gridTemplateColumns: 'minmax(0, 1fr)', padding: '16px 16px calc(16px + env(safe-area-inset-bottom))', gap: 16, boxSizing: 'border-box' }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ paddingRight: 84, fontSize: 17, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.title}</div>
        <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{t`Bar ${v.bar} of ${v.bars}`}</div>
        <div style={{ height: 4, borderRadius: 2, background: 'var(--state-hover-bg)', marginTop: 10, overflow: 'hidden' }}>
          <div style={{ width: `${v.progress * 100}%`, height: '100%', background: 'var(--text-amber)' }} />
        </div>
      </div>
      <div style={{ display: 'grid', alignContent: 'center', justifyItems: 'center', gap: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', gap: 16, alignItems: 'center' }}>
          <BarStartButton big />
          <PlayButton big />
        </div>
        <TempoButtons big />
        <HandButtons />
        <div style={{ display: 'grid', gridAutoFlow: 'column', gap: 8 }}>
          <WaitButton />
          <LoopButton />
          <LogButton />
        </div>
      </div>
      <div style={{ display: 'grid', justifyItems: 'center' }}><WayButtons /></div>
    </div>
  )
}
