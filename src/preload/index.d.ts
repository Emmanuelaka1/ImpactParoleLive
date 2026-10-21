// Contrat partagé, sans import d'electron : le renderer ne voit aucun type Node à travers window.api.
import type { Api } from '../shared/api'

declare global {
  interface Window {
    api: Api
  }
}

export {}
