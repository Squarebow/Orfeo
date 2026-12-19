// ── Which keys light on the on-screen keyboard, and in which colour ──────────
// Four things can light it: the keys being played now, the paused song's notes
// ("Reflect piano roll on keyboard"), an Explorer's tiles and a locked chord.
// A locked chord is studied on its own, through its inversions: while one is
// on, the paused song's notes step aside, or every inversion would stand in a
// row of keys in all the tracks' colours. Nothing else is dropped.

export interface KeyLights { keys: Set<number>; colors: Map<number, string> }

const NONE: KeyLights = { keys: new Set(), colors: new Map() }

/** Later ones win on a key they share: the song, then the Explorers, then the lock */
export function mergeKeyLights(o: { active: KeyLights; song: KeyLights; explorer: KeyLights; locked: KeyLights }): KeyLights {
  const song = o.locked.keys.size > 0 ? NONE : o.song
  const keys = new Set<number>(), colors = new Map<number, string>()
  for (const part of [o.active, song, o.explorer, o.locked]) {
    part.keys.forEach(k => keys.add(k))
    part.colors.forEach((c, k) => colors.set(k, c))
  }
  return { keys, colors }
}
