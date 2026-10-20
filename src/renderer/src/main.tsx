import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/archivo'
import '@fontsource-variable/jetbrains-mono'
import '@tabler/icons-webfont/dist/tabler-icons.min.css'
import App from './operator/App'
import { RootBoundary } from './operator/RootBoundary'
import './styles/studio.css'
import './styles/operatorDesign.css'
import './styles/contentMenus.css'
import './styles/creationMenus.css'
import './styles/liveMenus.css'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <RootBoundary>
      <App />
    </RootBoundary>
  </React.StrictMode>
)
