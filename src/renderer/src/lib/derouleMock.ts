import type { CurrentService, DerouleDocument, DerouleItem, DerouleLibrary, DerouleTemplateSummary } from '@shared/types'
import { derouleId, derouleItems, derouleName } from '@shared/deroule'

type Template = DerouleTemplateSummary & { items: DerouleItem[] }
type State = { currentServiceId: number; nextServiceId: number; nextTemplateId: number; services: DerouleDocument[]; templates: Template[] }
type Storage = { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void }
const STORAGE_KEY = 'ipl.deroule.library.v1'
const clone = <T>(value: T): T => value === undefined ? value : JSON.parse(JSON.stringify(value)) as T

/** Même contrat que SQLite, avec snapshots détachés et persistance du mode navigateur. */
export function createMockDerouleRepository(seed: DerouleItem[], storage?: Storage, now: () => Date = () => new Date()) {
  const date = (): string => now().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  let state: State = {
    currentServiceId: 1, nextServiceId: 2, nextTemplateId: 1,
    services: [{ id: 1, title: 'Culte du dimanche', date: date(), items: derouleItems(seed) }], templates: []
  }
  try {
    const saved = storage?.getItem(STORAGE_KEY)
    if (saved) {
      const restored = JSON.parse(saved) as State
      const services = restored.services.map((service) => {
        if (typeof service.date !== 'string') throw new Error('Date invalide')
        return { id: derouleId(service.id), title: derouleName(service.title), date: service.date, items: derouleItems(service.items) }
      })
      const templates = restored.templates.map((template) => {
        const items = derouleItems(template.items)
        return { id: derouleId(template.id), name: derouleName(template.name), items, itemCount: items.length }
      })
      if (new Set(services.map((service) => service.id)).size !== services.length || new Set(templates.map((template) => template.id)).size !== templates.length) throw new Error('Identifiants dupliqués')
      if (!services.some((service) => service.id === restored.currentServiceId)) throw new Error('Sélection invalide')
      state = {
        currentServiceId: derouleId(restored.currentServiceId), services, templates,
        nextServiceId: Math.max(derouleId(restored.nextServiceId), ...services.map((service) => service.id + 1)),
        nextTemplateId: Math.max(derouleId(restored.nextTemplateId), ...templates.map((template) => template.id + 1))
      }
    }
  } catch { /* Un ancien stockage démo absent ou invalide revient au jeu initial. */ }

  const selected = (source = state): DerouleDocument => source.services.find((service) => service.id === source.currentServiceId)!
  const commit = <T>(action: (next: State) => T): T => {
    const next = clone(state)
    const result = action(next)
    storage?.setItem(STORAGE_KEY, JSON.stringify(next))
    state = next
    return clone(result)
  }
  const create = (next: State, title: string, items: DerouleItem[], serviceDate = date()): DerouleDocument => {
    const document = { id: next.nextServiceId++, title, date: serviceDate, items: derouleItems(items) }
    next.services.unshift(document)
    next.currentServiceId = document.id
    return document
  }

  return {
    current: (): DerouleItem[] => clone(selected().items),
    document: (): DerouleDocument => clone(selected()),
    currentService: (): CurrentService => ({ title: selected().title, date: selected().date }),
    library: (): DerouleLibrary => ({
      currentServiceId: state.currentServiceId,
      services: state.services.map(({ id, title, date, items }) => ({ id, title, date, itemCount: items.length })),
      templates: state.templates.map(({ id, name, items }) => ({ id, name, itemCount: items.length }))
    }),
    save: (items: DerouleItem[], serviceId?: number): void => {
      const validated = derouleItems(items)
      if (serviceId !== undefined && derouleId(serviceId) !== state.currentServiceId) throw new Error('Le déroulé actif a changé. Rechargez-le avant d’enregistrer.')
      commit((next) => { selected(next).items = validated })
    },
    selectService: (id: number): DerouleDocument => {
      derouleId(id)
      return commit((next) => {
        const document = next.services.find((service) => service.id === id)
        if (!document) throw new Error('Ce déroulé n’existe plus.')
        next.currentServiceId = id
        return document
      })
    },
    duplicateService: (title: string): DerouleDocument => {
      const name = derouleName(title)
      return commit((next) => create(next, name, selected(next).items, selected(next).date))
    },
    saveTemplate: (name: string): DerouleTemplateSummary => {
      const title = derouleName(name)
      return commit((next) => {
        const items = clone(selected(next).items)
        const template = { id: next.nextTemplateId++, name: title, itemCount: items.length, items }
        next.templates.unshift(template)
        return { id: template.id, name: title, itemCount: items.length }
      })
    },
    createFromTemplate: (templateId: number, title: string): DerouleDocument => {
      derouleId(templateId)
      const name = derouleName(title)
      return commit((next) => {
        const template = next.templates.find((entry) => entry.id === templateId)
        if (!template) throw new Error('Ce modèle n’existe plus.')
        return create(next, name, template.items)
      })
    },
    removeTemplate: (id: number): void => {
      derouleId(id)
      commit((next) => {
        if (!next.templates.some((template) => template.id === id)) throw new Error('Ce modèle n’existe plus.')
        next.templates = next.templates.filter((template) => template.id !== id)
      })
    }
  }
}
