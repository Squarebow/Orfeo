import { useState } from 'react'
import { Check } from 'lucide-react'
import { allSoundfonts, selectSoundfont, startSamples, useSoundfontState } from '../../hooks/useSoundfonts'
import { useStore } from '../../store'
import type { SoundfontId } from '../../types'
import { t } from '../../utils/i18n'
import './librarySoundfonts.css'

export default function LibrarySoundfonts({ height, hidden }: { height: number; hidden: boolean }) {
  const engine = useStore(s => s.audioEngine)
  const selected = useStore(s => s.selectedSoundfont)
  const extra = useSoundfontState(s => s.extra)
  const progress = useSoundfontState(s => s.samplesProgress)
  const status = useSoundfontState(s => s.samplesStatus)
  const [starting, setStarting] = useState(false)
  const loading = starting || status === 'loading'

  const choose = async (id: SoundfontId) => {
    if (engine !== 'gm') {
      await selectSoundfont(id)
      return
    }
    setStarting(true)
    try {
      if (await startSamples()) await selectSoundfont(id)
    } finally {
      setStarting(false)
    }
  }

  return (
    <section className="orfeo-library-soundfonts" hidden={hidden} style={{ height }} aria-label={t`Sound Fonts`}>
      <div className="orfeo-library-soundfonts-header">
        <span>{t`Sound Fonts`}</span>
        <span role="status">
          {loading ? t`Loading ${Math.round(progress * 100)}%`
            : status === 'error' && engine === 'gm' ? t`Studio unavailable`
            : engine === 'gm' ? t`Studio off` : ''}
        </span>
      </div>
      <div className="orfeo-library-soundfonts-list" role="group" aria-label={t`Installed Sound Fonts`}>
        {allSoundfonts(extra).filter(font => font.downloaded).map(font => {
          const active = engine !== 'gm' && selected === font.id
          return (
            <button key={font.id} type="button" aria-pressed={active} disabled={loading}
              onClick={() => { if (!active) void choose(font.id) }}>
              <span>{font.name}</span>
              {active && <Check size={14} aria-hidden />}
            </button>
          )
        })}
      </div>
    </section>
  )
}
