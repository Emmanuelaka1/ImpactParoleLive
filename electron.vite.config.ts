import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    root: 'src/renderer',
    resolve: {
      alias: {
        '@': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    build: {
      // public/ (fonds par défaut, 28 Mo) ne sert qu'au serveur dev et au mock navigateur :
      // l'app packagée lit ces fonds dans resources/default-backgrounds (extraResources).
      copyPublicDir: false,
      rollupOptions: {
        input: {
          operator: resolve('src/renderer/index.html'),
          projection: resolve('src/renderer/projection.html'),
          return: resolve('src/renderer/return.html')
        }
      }
    },
    plugins: [react()]
  }
})
