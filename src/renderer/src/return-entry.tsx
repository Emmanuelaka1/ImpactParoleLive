import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/archivo'
import '@fontsource-variable/jetbrains-mono'
import ReturnView from './return/ReturnView'
import { OutputBoundary } from './components/OutputBoundary'
import './styles/studio.css'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <OutputBoundary target="return">
      <ReturnView />
    </OutputBoundary>
  </React.StrictMode>
)
