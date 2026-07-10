import React from 'react'
import ReactDOM from 'react-dom/client'
import '@tabler/icons-webfont/dist/tabler-icons.min.css'
import App from './operator/App'
import './styles/studio.css'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
