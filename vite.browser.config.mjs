import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Serveur Vite autonome (navigateur) pour vérifier le rendu réel du renderer hors Electron.
// Le mock `@/lib/api` prend le relais quand `window.api` est absent. Non utilisé par l'app packagée.
export default defineConfig({
  root: 'src/renderer',
  resolve: {
    alias: {
      '@': resolve('src/renderer/src'),
      '@shared': resolve('src/shared')
    }
  },
  server: { port: 5180, strictPort: true },
  // Dépendance chargée par un écran à la demande (Sondages) : pré-optimisée au démarrage, sinon Vite
  // la découvre à l'ouverture de l'écran et recharge la page.
  optimizeDeps: { include: ['qrcode/lib/browser'] },
  plugins: [react()]
})
