import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

const DEFAULT_OPENAI_ORIGIN = 'https://api.openai.com'

/**
 * Content-Security-Policy des trois pages du renderer (régie, projection, retour).
 * - media: sert images, vidéos, vignettes et audio TTS ; data: les SVG/PNG générés et le QR
 *   des sondages ; blob: les enregistrements de captation ; mediastream: la capture d'écran.
 * - connect-src : le seul fetch du renderer est la négociation Realtime vers l'API OpenAI.
 *   Son origine dérive d'OPENAI_BASE_URL lu AU BUILD (le main relit la variable à
 *   l'exécution) : une surcharge vers une autre origine impose de reconstruire avec elle.
 */
export function rendererContentSecurityPolicy(openaiBaseUrl = process.env['OPENAI_BASE_URL']): string {
  let openaiOrigin = DEFAULT_OPENAI_ORIGIN
  try {
    if (openaiBaseUrl?.trim()) openaiOrigin = new URL(openaiBaseUrl.trim()).origin
  } catch {
    // URL invalide : les appels du main échoueront de toute façon ; on garde l'origine officielle.
  }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: media:",
    "media-src 'self' data: blob: media: mediastream:",
    "font-src 'self' data:",
    `connect-src 'self' media: ${openaiOrigin}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'"
  ].join('; ')
}

/** CSP injectée au build seulement : en dev, le préambule react-refresh est un script inline. */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'ipl-content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [{
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: rendererContentSecurityPolicy() }
    }]
  }
}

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
    // Dépendance d'un écran chargé à la demande (Sondages) : pré-optimisée en dev pour éviter un rechargement.
    optimizeDeps: { include: ['qrcode/lib/browser'] },
    plugins: [react(), contentSecurityPolicy()]
  }
})
