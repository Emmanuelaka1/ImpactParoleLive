import type { DerouleItem } from './types'

export function derouleId(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error('Identifiant de déroulé invalide.')
  return value
}

export function derouleName(value: string): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 120) {
    throw new Error('Le nom doit contenir entre 1 et 120 caractères.')
  }
  return value.trim()
}

/** Valide une écriture IPC et détache les objets imbriqués de l'appelant. */
export function derouleItems(value: DerouleItem[]): DerouleItem[] {
  if (!Array.isArray(value)) throw new Error('Le contenu du déroulé est invalide.')
  const ids = new Set<number>()
  const types = new Set(['verse', 'passage', 'song', 'image', 'video', 'announcement', 'text', 'timer', 'black', 'blank'])
  return value.map((item, index) => {
    if (!item || typeof item !== 'object') throw new Error('Un élément du déroulé est invalide.')
    const id = derouleId(item.id)
    if (ids.has(id)) throw new Error('Les identifiants des éléments doivent être uniques dans un déroulé.')
    ids.add(id)
    if (!types.has(item.type) || typeof item.label !== 'string' || (item.duration !== undefined && typeof item.duration !== 'string')) {
      throw new Error('Un élément du déroulé est invalide.')
    }
    if (item.payload !== undefined && (!item.payload || typeof item.payload !== 'object' || Array.isArray(item.payload))) {
      throw new Error('Le contenu projetable est invalide.')
    }
    if (item.background !== undefined && (!item.background || typeof item.background !== 'object' || Array.isArray(item.background))) {
      throw new Error('Le fond du déroulé est invalide.')
    }
    try {
      return JSON.parse(JSON.stringify({
        id, order: index + 1, type: item.type, label: item.label,
        duration: item.duration, payload: item.payload, background: item.background
      })) as DerouleItem
    } catch {
      throw new Error('Le contenu du déroulé ne peut pas être enregistré.')
    }
  })
}
