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
const DEROULE_SERVICE_CHANGED = 'service-changed'

/** Clé i18n à afficher pour un échec d'écriture du déroulé : message dédié au changement de déroulé, sinon `fallbackKey`. */
export function derouleErrorKey(error: unknown, fallbackKey: string): string {
  return error instanceof Error && error.message === DEROULE_SERVICE_CHANGED ? 'deroule.serviceChanged' : fallbackKey
}

let pendingWrite: Promise<unknown> = Promise.resolve()
const listeners = new Set<() => void>()

/** Prévient les vues abonnées (ex. panneau Déroulé de l'écran Bible) après chaque
 * écriture réussie de ces helpers, quel que soit l'écran qui l'a demandée. */
export function subscribeDeroule(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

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
    for (const listener of [...listeners]) listener()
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

/** Renumérote `order` après un déplacement, une copie ou une suppression. */
const renumber = (items: DerouleItem[]): DerouleItem[] => items.map((item, index) => ({ ...item, order: index + 1 }))

/** Déplace un élément d'un cran (par id), sur la liste relue en base ; sans effet en bout de liste. */
export async function moveDerouleItem(id: number, dir: -1 | 1): Promise<void> {
  await changeDeroule((items) => {
    const index = items.findIndex((item) => item.id === id)
    const target = index + dir
    if (index < 0 || target < 0 || target >= items.length) return items
    const next = items.slice()
    ;[next[index], next[target]] = [next[target], next[index]]
    return renumber(next)
  })
}

/** Insère une copie de l'élément juste après lui (nouvel id = max + 1). */
export async function duplicateDerouleItem(id: number): Promise<void> {
  await changeDeroule((items) => {
    const index = items.findIndex((item) => item.id === id)
    if (index < 0) return items
    const next = items.slice()
    next.splice(index + 1, 0, { ...items[index], id: Math.max(0, ...items.map((item) => item.id)) + 1 })
    return renumber(next)
  })
}

/** Retire un élément (par id) du déroulé courant. */
export async function removeDerouleItem(id: number): Promise<void> {
  await changeDeroule((items) => renumber(items.filter((item) => item.id !== id)))
}
