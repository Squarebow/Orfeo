// ── The tablet or phone page: practice mode from Orfeo on the computer ──────
import React from 'react'
import ReactDOM from 'react-dom/client'
import '../../index.css'
import { applyRememberedTheme } from '../../theme/applyTheme'
import { startTabletLink } from './tabletLink'
import TabletApp from './TabletApp'

applyRememberedTheme()
startTabletLink()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <TabletApp />
  </React.StrictMode>
)
