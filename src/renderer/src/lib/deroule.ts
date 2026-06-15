import { api } from './api'
import type { DerouleItem, ProjectionPayload } from '@shared/types'

/** Ajoute un élément à la fin du déroulé courant et le persiste (avec son contenu projetable). */
export async function addToDeroule(
  label: string,
  type: DerouleItem['type'] = 'verse',
  payload?: ProjectionPayload
): Promise<void> {
  const items = await api.deroule.current()
  const id = Math.max(0, ...items.map((x) => x.id)) + 1
  await api.deroule.save([...items, { id, order: items.length + 1, type, label, payload }])
}

/** Met à jour un élément du déroulé existant (par id) et persiste. */
export async function updateDerouleItem(id: number, patch: Partial<DerouleItem>): Promise<void> {
  const items = await api.deroule.current()
  await api.deroule.save(items.map((it) => (it.id === id ? { ...it, ...patch } : it)))
}
