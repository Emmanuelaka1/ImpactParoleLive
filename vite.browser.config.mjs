import { realpathSync } from 'fs'
import { resolve } from 'path'
import { defineConfig, searchForWorkspaceRoot } from 'vite'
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
  server: {
    port: 5180,
    strictPort: true,
    // Polices et icônes servies depuis node_modules : dans un worktree, node_modules est une jonction vers
    // celui du checkout principal, hors de la racine autorisée par défaut (réponse 403 « outside of Vite
    // serving allow list », icônes en carrés et police de repli dans les goldens). On autorise son chemin réel.
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), realpathSync('node_modules')] }
  },
  // Dépendance chargée par un écran à la demande (Sondages) : pré-optimisée au démarrage, sinon Vite
  // la découvre à l'ouverture de l'écran et recharge la page.
  optimizeDeps: { include: ['qrcode/lib/browser'] },
  plugins: [react()]
})
