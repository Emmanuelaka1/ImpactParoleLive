import { api } from './api'
import type { DerouleItem, ProjectionPayload } from '@shared/types'

const ITEM_ICONS: Record<DerouleItem['type'], string> = {
  verse: 'ti-book', song: 'ti-music', image: 'ti-photo', video: 'ti-video',
  announcement: 'ti-speakerphone', timer: 'ti-hourglass', black: 'ti-square-x'
}

/** Icône Tabler d'un élément ; les types hérités encore acceptés à l'écriture ('passage', 'text', 'blank') ont un repli. */
export function derouleIcon(type: string): string {
  return Object.hasOwn(ITEM_ICONS, type) ? ITEM_ICONS[type as DerouleItem['type']] : 'ti-file-text'
}

/** Code d'erreur (non affichable tel quel) : le déroulé courant a changé entre le clic et l'écriture. */
export const DEROULE_SERVICE_CHANGED = 'service-changed'

/** Clé i18n à afficher pour un échec d'écriture du déroulé : message dédié au changement de déroulé, sinon `fallbackKey`. */
export function derouleErrorKey(error: unknown, fallbackKey: string): string {
  return error instanceof Error && error.message === DEROULE_SERVICE_CHANGED ? 'deroule.serviceChanged' : fallbackKey
}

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
    if (current.id !== origin.serviceId) throw new Error(DEROULE_SERVICE_CHANGED)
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
