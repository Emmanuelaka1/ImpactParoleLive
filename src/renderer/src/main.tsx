import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/archivo'
import '@fontsource-variable/jetbrains-mono'
import '@tabler/icons-webfont/dist/tabler-icons.min.css'
import App from './operator/App'
import { RootBoundary } from './operator/RootBoundary'
import { installExternalDropGuard } from './lib/externalDropGuard'
import { applyStoredTheme } from './lib/theme'
import './styles/studio.css'
import './styles/verseReference.css'
import './styles/timerDisplay.css'
import './styles/churchBrand.css'
import './styles/operatorDesign.css'
import './styles/contentMenus.css'
import './styles/creationMenus.css'
import './styles/liveMenus.css'

// Un fichier lâché hors des zones prévues ne doit jamais remplacer la console.
installExternalDropGuard()
// Dernier thème connu posé avant le premier rendu : la console ne passe plus par Studio le temps
// de lire les réglages, qui restent la source de vérité une fois chargés.
applyStoredTheme()

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <RootBoundary>
      <App />
    </RootBoundary>
  </React.StrictMode>
)
