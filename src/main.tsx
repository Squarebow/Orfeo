import './utils/imeGuard'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
// The saved theme before the first paint, so Orfeo never flashes another one
import { applyRememberedTheme } from './theme/applyTheme'
applyRememberedTheme()
// Dev builds only: simulated USB keyboards (Settings -> MIDI Keyboard), installed
// before the app first asks for MIDI access
import './utils/midiSimulator'
// The trained hand model reads the hands, in every build, always (6. 12., the
// user: no switch; the Lessons view and every test depend on it), and the
// Library is read ahead in the background
import { setHandModelOn } from './utils/handModelReader'
import { startHandPrescan } from './practice/handPrescan'
setHandModelOn(true); startHandPrescan()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
