import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/archivo'
import '@fontsource-variable/jetbrains-mono'
import Projection from './projection/Projection'
import { OutputBoundary } from './components/OutputBoundary'
import { applyStoredTheme } from './lib/theme'
import './styles/studio.css'
import './styles/verseReference.css'
import './styles/timerDisplay.css'
import './styles/churchBrand.css'

// Thème de la régie dès le premier rendu (fond --slide, jetons --p-*), avant le rejeu du main.
applyStoredTheme()

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <OutputBoundary target="projection">
      <Projection />
    </OutputBoundary>
  </React.StrictMode>
)
