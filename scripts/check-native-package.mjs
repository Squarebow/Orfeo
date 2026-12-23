// Checks that a packaged Orfeo carries a working Native sound engine: loads the
// add-on from the package's own resources folder, plays a C major chord through
// its FluidSynth with the bundled sound set (offline: no sound card needed) and
// checks that real sound came out. Run it with the packaged app's own runtime, so
// the add-on is loaded exactly as Orfeo loads it:
//
//   ELECTRON_RUN_AS_NODE=1 release/linux-unpacked/orfeo scripts/check-native-package.mjs release/linux-unpacked/resources
//
// Exits 1 with the reason when anything is missing or silent. Used by linux.yml.

import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const resources = resolve(process.argv[2] ?? '')
const addon = join(resources, 'native', 'orfeo_audio.node')
const fluidDir = join(resources, 'native', 'fluidsynth')
const soundSet = join(resources, 'app.asar.unpacked', 'out', 'renderer', 'GeneralUser-GS.sf2')

const fail = (why) => { console.error(`::error::Native engine check: ${why}`); process.exit(1) }
for (const f of [addon, fluidDir, soundSet]) if (!existsSync(f)) fail(`${f} is missing from the package`)

let OfflineRender
try { ({ OfflineRender } = createRequire(import.meta.url)(addon)) }
catch (e) { fail(`the add-on doesn't load: ${e.message}`) }

// C, E and G on channel 1 for one second, from half a second in
const notes = [60, 64, 67]
const events = [
  ...notes.map(n => [0.5, 0x90, n, 100]),
  ...notes.map(n => [1.5, 0x80, n, 0]),
]
const times = new Float64Array(events.map(e => e[0]))
const tracks = new Uint16Array(events.length)
const bytes = new Uint8Array(events.flatMap(e => e.slice(1)))
const channels = Array.from({ length: 16 }, (_, i) => i === 0 ? { volume: 1, pan: 0, reverb: 0, chorus: 0 } : null)
const job = { fluidDir, soundfonts: [soundSet], sampleRate: 44100, tailSec: 0.5, channels, masterGain: 1, toneDb: 0, compEnabled: false, compPreset: 0 }

let out
try {
  const r = new OfflineRender(job, times, tracks, bytes, 1, 2)
  const started = Date.now()
  while (!(out = r.take())) {
    if (Date.now() - started > 60_000) fail('the render took longer than a minute')
    await new Promise(res => setTimeout(res, 50))
  }
} catch (e) { fail(`the render failed: ${e.message}`) }

const [l, r] = out
const peak = (a, from, to) => { let p = 0; for (let i = from; i < to; i++) p = Math.max(p, Math.abs(a[i])); return p }
const before = peak(l, 0, Math.round(0.45 * 44100))
const chord = Math.max(peak(l, Math.round(0.5 * 44100), Math.round(1.5 * 44100)), peak(r, Math.round(0.5 * 44100), Math.round(1.5 * 44100)))
console.log(`Native engine check: ${l.length} samples, silence before the chord ${before.toFixed(5)}, chord peak ${chord.toFixed(3)}`)
if (l.length !== r.length || Math.abs(l.length - 2.5 * 44100) > 1) fail(`unexpected length ${l.length}`)
if (before > 0.001) fail('sound before the first note')
if (chord < 0.05) fail('the chord came out silent')
console.log('Native engine check: the add-on loads, FluidSynth plays the bundled sound set ✓')
