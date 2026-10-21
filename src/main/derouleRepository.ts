import type { DatabaseSync } from 'node:sqlite'
import type { CurrentService, DerouleDocument, DerouleItem, DerouleLibrary, DerouleTemplateSummary } from '../shared/types'
import { derouleId, derouleItems, derouleName } from '../shared/deroule'

type ServiceRow = { id: number; title: string; date: string | null }
type ItemRow = { id: number; order: number; type: DerouleItem['type']; label: string; duration: string | null; payload: string | null; background: string | null }

/** Dépôt autonome pour tester migrations et transactions sans démarrer Electron. */
export function createDerouleRepository(db: DatabaseSync, now: () => Date = () => new Date()) {
  /**
   * Écriture hors transaction : BEGIN IMMEDIATE prend d'emblée le verrou d'écriture, en attendant
   * au plus busy_timeout qu'une autre connexion (worker d'import des Bibles) libère le sien ; une
   * transaction différée qui lit puis écrit échouerait aussitôt en SQLITE_BUSY. Une lecture
   * (write = false) reste différée et ne fait jamais la queue derrière cet écrivain (WAL) ; son
   * seul cas d'écriture, la création du culte courant, est fait par initDb avant l'import.
   * Imbriquée, un SAVEPOINT suffit.
   */
  const transaction = <T>(action: () => T, write = true): T => {
    const outer = !db.isTransaction
    db.exec(!outer ? 'SAVEPOINT deroule_write' : write ? 'BEGIN IMMEDIATE' : 'BEGIN')
    try {
      const result = action()
      db.exec(outer ? 'COMMIT' : 'RELEASE deroule_write')
      return result
    } catch (error) {
      if (!outer) {
        db.exec('ROLLBACK TO deroule_write')
        db.exec('RELEASE deroule_write')
      } else if (db.isTransaction) {
        // SQLite a pu annuler seul la transaction (FULL/IOERR/BUSY) : pas de second ROLLBACK.
        db.exec('ROLLBACK')
      }
      throw error
    }
  }

  transaction(() => {
    const columns = new Set((db.prepare('PRAGMA table_info(service_items)').all() as { name: string }[]).map((column) => column.name))
    for (const [name, type] of [['payload', 'TEXT'], ['local_id', 'INTEGER'], ['duration', 'TEXT'], ['background', 'TEXT']]) {
      if (!columns.has(name)) db.exec(`ALTER TABLE service_items ADD COLUMN ${name} ${type}`)
    }
    db.exec(`
      UPDATE service_items SET local_id = id WHERE local_id IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_service_items_local ON service_items(service_id, local_id);
      CREATE TABLE IF NOT EXISTS deroule_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        current_service_id INTEGER REFERENCES services(id) ON DELETE SET NULL
      );
      CREATE TABLE IF NOT EXISTS deroule_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        items_json TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      INSERT OR IGNORE INTO deroule_state (id) VALUES (1);
    `)
  })

  const displayDate = (date: string | null): string => date ?? now().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  const service = (id: number): ServiceRow => {
    const row = db.prepare('SELECT id, title, service_date AS date FROM services WHERE id = ?').get(derouleId(id)) as ServiceRow | undefined
    if (!row) throw new Error('Ce déroulé n’existe plus.')
    return row
  }
  const activate = (id: number): void => {
    db.prepare('UPDATE deroule_state SET current_service_id = ? WHERE id = 1').run(id)
  }
  const activeId = (): number => {
    const active = db.prepare('SELECT s.id FROM deroule_state d JOIN services s ON s.id = d.current_service_id WHERE d.id = 1').get() as { id: number } | undefined
    if (active) return active.id
    return transaction(() => {
      const latest = db.prepare('SELECT id FROM services ORDER BY created_at DESC, id DESC LIMIT 1').get() as { id: number } | undefined
      const id = latest?.id ?? Number(db.prepare("INSERT INTO services (title, service_date) VALUES ('Culte du dimanche', ?)").run(displayDate(null)).lastInsertRowid)
      activate(id)
      return id
    })
  }
  const itemsOf = (id: number): DerouleItem[] => {
    const rows = db.prepare(`SELECT local_id AS id, display_order AS "order", item_type AS type,
      COALESCE(notes, item_type) AS label, duration, payload, background
      FROM service_items WHERE service_id = ? ORDER BY display_order, id`).all(id) as ItemRow[]
    return rows.map(({ duration, payload, background, ...item }) => ({
      ...item,
      ...(duration !== null ? { duration } : {}),
      ...(payload !== null ? { payload: JSON.parse(payload) } : {}),
      ...(background !== null ? { background: JSON.parse(background) } : {})
    }))
  }
  const document = (id: number): DerouleDocument => {
    const row = service(id)
    return { ...row, date: displayDate(row.date), items: itemsOf(id) }
  }
  const writeItems = (serviceId: number, items: DerouleItem[]): void => {
    const desired = new Set(items.map((item) => item.id))
    const previous = db.prepare('SELECT local_id FROM service_items WHERE service_id = ?').all(serviceId) as { local_id: number }[]
    const remove = db.prepare('DELETE FROM service_items WHERE service_id = ? AND local_id = ?')
    for (const row of previous) if (!desired.has(row.local_id)) remove.run(serviceId, row.local_id)
    const upsert = db.prepare(`INSERT INTO service_items (service_id, local_id, item_type, display_order, notes, duration, payload, background)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(service_id, local_id) DO UPDATE SET item_type=excluded.item_type,
        display_order=excluded.display_order, notes=excluded.notes, duration=excluded.duration,
        payload=excluded.payload, background=excluded.background`)
    for (const item of items) upsert.run(serviceId, item.id, item.type, item.order, item.label,
      item.duration ?? null, item.payload !== undefined ? JSON.stringify(item.payload) : null,
      item.background !== undefined ? JSON.stringify(item.background) : null)
    db.prepare("UPDATE services SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(serviceId)
  }
  const create = (title: string, items: DerouleItem[], date = displayDate(null)): DerouleDocument => {
    const id = Number(db.prepare('INSERT INTO services (title, service_date) VALUES (?, ?)').run(title, date).lastInsertRowid)
    writeItems(id, items)
    activate(id)
    return document(id)
  }

  return {
    current: (): DerouleItem[] => transaction(() => itemsOf(activeId()), false),
    document: (): DerouleDocument => transaction(() => document(activeId()), false),
    currentService: (): CurrentService => {
      const row = service(activeId())
      return { title: row.title, date: displayDate(row.date) }
    },
    library: (): DerouleLibrary => transaction(() => ({
      currentServiceId: activeId(),
      services: (db.prepare(`SELECT s.id, s.title, s.service_date AS date, COUNT(i.id) AS itemCount
        FROM services s LEFT JOIN service_items i ON i.service_id = s.id
        GROUP BY s.id ORDER BY s.created_at DESC, s.id DESC`).all() as (ServiceRow & { itemCount: number })[])
        .map((row) => ({ ...row, date: displayDate(row.date) })),
      templates: (db.prepare('SELECT id, name, items_json FROM deroule_templates ORDER BY id DESC').all() as { id: number; name: string; items_json: string }[])
        .map((row) => ({ id: row.id, name: row.name, itemCount: (JSON.parse(row.items_json) as DerouleItem[]).length }))
    }), false),
    save: (items: DerouleItem[], serviceId?: number): void => {
      const validated = derouleItems(items)
      if (serviceId !== undefined) derouleId(serviceId)
      transaction(() => {
        const current = activeId()
        if (serviceId !== undefined && serviceId !== current) throw new Error('Le déroulé actif a changé. Rechargez-le avant d’enregistrer.')
        writeItems(current, validated)
      })
    },
    selectService: (id: number): DerouleDocument => transaction(() => {
      const selected = document(id)
      activate(selected.id)
      return selected
    }),
    duplicateService: (title: string): DerouleDocument => {
      const name = derouleName(title)
      return transaction(() => {
        const source = document(activeId())
        return create(name, derouleItems(source.items), source.date)
      })
    },
    saveTemplate: (name: string): DerouleTemplateSummary => {
      const title = derouleName(name)
      return transaction(() => {
        const items = derouleItems(itemsOf(activeId()))
        const id = Number(db.prepare('INSERT INTO deroule_templates (name, items_json) VALUES (?, ?)').run(title, JSON.stringify(items)).lastInsertRowid)
        return { id, name: title, itemCount: items.length }
      })
    },
    createFromTemplate: (templateId: number, title: string): DerouleDocument => {
      derouleId(templateId)
      const name = derouleName(title)
      return transaction(() => {
        const template = db.prepare('SELECT items_json FROM deroule_templates WHERE id = ?').get(templateId) as { items_json: string } | undefined
        if (!template) throw new Error('Ce modèle n’existe plus.')
        return create(name, derouleItems(JSON.parse(template.items_json) as DerouleItem[]))
      })
    },
    removeTemplate: (id: number): void => {
      derouleId(id)
      if (db.prepare('DELETE FROM deroule_templates WHERE id = ?').run(id).changes === 0) throw new Error('Ce modèle n’existe plus.')
    }
  }
}
