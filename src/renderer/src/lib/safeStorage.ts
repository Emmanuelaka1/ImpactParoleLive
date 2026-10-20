/**
 * Préférences d'affichage locales (menu, dock…). Le stockage peut être indisponible
 * (fenêtre privée, données bloquées) : la lecture retombe sur null, l'écriture est ignorée.
 */
export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Préférence non mémorisée : l'interface garde l'état courant.
  }
}
