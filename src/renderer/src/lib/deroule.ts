import { api } from './api'
import type { DerouleItem, ProjectionPayload } from '@shared/types'

let pendingWrite: Promise<unknown> = Promise.resolve()

/** Serialize read/modify/write helpers without changing the service chosen at
 * click time. A queued action rereads the items after the preceding save, but
 * refuses to follow the user into another service. Rejections never stall it. */
function changeDeroule(change: (items: DerouleItem[]) => DerouleItem[]): Promise<void> {
  // Attach the rejection handler immediately, including while another save is
  // pending, so a failed capture cannot become an unhandled rejection.
  const requested = api.deroule.document().then(
    (document) => ({ ok: true as const, serviceId: document.id }),
    (error: unknown) => ({ ok: false as const, error })
  )
  const operation = pendingWrite.then(async () => {
    const origin = await requested
    if (!origin.ok) throw origin.error
    const current = await api.deroule.document()
    if (current.id !== origin.serviceId) throw new Error('Le déroulé courant a changé.')
    await api.deroule.save(change(current.items), origin.serviceId)
  })
  pendingWrite = operation.catch(() => undefined)
  return operation
}

/** Ajoute un élément à la fin du déroulé courant et le persiste (avec son contenu projetable). */
export async function addToDeroule(
  label: string,
  type: DerouleItem['type'] = 'verse',
  payload?: ProjectionPayload
): Promise<void> {
  await changeDeroule((items) => {
    const id = Math.max(0, ...items.map((x) => x.id)) + 1
    return [...items, { id, order: items.length + 1, type, label, payload }]
  })
}

/** Met à jour un élément du déroulé existant (par id) et persiste. */
export async function updateDerouleItem(id: number, patch: Partial<DerouleItem>): Promise<void> {
  await changeDeroule((items) => items.map((it) => (it.id === id ? { ...it, ...patch } : it)))
}
