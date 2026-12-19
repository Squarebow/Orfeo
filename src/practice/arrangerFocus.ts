// ── Focus while you arrange ─────────────────────────────────────────────────
// With the Lesson arranger open (its window, its strips over the roll, Fix
// notes) Focus is on by itself: you hear the keys, bass and drums, and the roll
// shows only the piano: once there are two hands, just those two tracks
// (19. 12., the user's 3rd test). It's the same Focus as the button in the
// Tracks panel, so that button turns it off, and off it stays until the
// arranger closes. Closing puts back what you had. Off altogether with
// Settings › Focus mode, and on a song without keys (nothing would show).
import { useStore } from '../store'
import { focusRole } from '../utils/keyboardGroups'
import { currentSongPractice } from './practiceMode'

type State = ReturnType<typeof useStore.getState>
const arranging = (s: State) => s.lessonArranger.open || s.lessonArranger.back

let ours = false      // Focus was turned on here
let yours = false     // ... or was already on when the arranger opened
let refused = false   // you turned it off while arranging
let timer: ReturnType<typeof setTimeout> | null = null

/** The roll shows the two hands only, not the other keys */
function showOnlyTheHands(): void {
  const st = currentSongPractice()
  if (!st || (st.state !== 'check' && st.state !== 'ready')) return
  const hands = [st.left, st.right]
  useStore.setState(s => ({ tracks: s.tracks.map(tr => (tr.visible && !hands.includes(tr.index) ? { ...tr, visible: false } : tr)) }))
}

function turnOn(): void {
  timer = null
  const s = useStore.getState()
  // the Note Editor shows just the piano by itself; Focus follows when it closes
  if (!arranging(s) || refused || !s.midi || !s.autoMuteNonKeyboard || s.practiceActive || s.noteEditorActive) return
  if (!s.tracks.some(tr => focusRole(tr) === 'keys')) return
  if (s.focusActive && ours) return
  if (!s.focusActive) ours = true
  s.setTrackMuteFilter(true)
  showOnlyTheHands()
}
// a moment later: a save reloads the song, then puts your own eyes and mutes
// back (utils/sessionSave.ts); Focus goes on top of those, never in between
const soon = () => { if (timer) clearTimeout(timer); timer = setTimeout(turnOn, 80) }

useStore.subscribe((s, prev) => {
  const now = arranging(s), was = arranging(prev)
  if (now && !was) { ours = false; refused = false; yours = s.focusActive; soon(); return }
  if (!now && was) {
    if (timer) { clearTimeout(timer); timer = null }
    const mine = ours
    ours = false
    // at once: practice mode may start right after (it keeps Focus as it finds it)
    if (s.focusActive && s.midi) s.setTrackMuteFilter(yours || !mine)
    return
  }
  if (!now) return
  if (s.midi !== prev.midi) { ours = false; soon(); return }
  if (prev.focusActive && !s.focusActive) { refused = true; ours = false; return }
  if (!prev.focusActive && s.focusActive) refused = false
  if (prev.noteEditorActive && !s.noteEditorActive) soon()
})
