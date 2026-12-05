import type { ParsedMidi } from '../types'
import type { TrustResult } from '../utils/tempoTrust'
import { analyzeParsed } from '../utils/tempoTrustAnalyze'
import { findLeadCut } from '../utils/leadCut'

// ── Timing, for the Lesson check (5. 12. review: a song whose bar lines and
// metronome miss the music passed as "nothing to fix"). Reuses what Orfeo
// already measures: the tempo check behind the tempo warning (tempoTrust.ts)
// and the empty bars at the start (leadCut.ts). The drums' meter is already a
// problem of its own (songCheck.ts › meter). Neither of these can tell a
// tempo written at half or double speed from the right one, so the check
// says that in words and offers Tap Tempo. ─────────────────────────────────

/** a silent start shorter than this isn't worth a word */
export const SILENT_MIN_SEC = 2

export interface TimingCheck {
  /** the bar lines and metronome miss the music's beat */
  tempo: TrustResult | null
  /** seconds of silence before the music starts, when they could be skipped */
  silentSec: number | null
}

export function timingCheck(midi: ParsedMidi, o: { kept: boolean; dismissed: boolean; skipping: boolean; keepCountIn: boolean }): TimingCheck {
  // a kept Tap Tempo, or "it's fine, don't warn me": dealt with
  let tempo: TrustResult | null = null
  if (!o.kept && !o.dismissed) {
    try { const r = analyzeParsed(midi); if (r.flagged) tempo = r } catch { /* no verdict */ }
  }
  let silentSec: number | null = null
  if (!o.skipping) {
    // said as the silence you'd hear (to the first note), skipped by whole bars
    const cut = findLeadCut(midi, o.keepCountIn)
    const first = Math.min(...midi.tracks.flatMap(t => t.notes.map(n => n.time)))
    if (cut && Number.isFinite(first) && first >= SILENT_MIN_SEC) silentSec = Math.round(first)
  }
  return { tempo, silentSec }
}
