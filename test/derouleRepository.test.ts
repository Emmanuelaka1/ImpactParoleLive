import { afterEach, describe, expect, it } from 'vitest'
import type { DatabaseSync as SqliteDatabase } from 'node:sqlite'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDerouleRepository } from '../src/main/derouleRepository'
import { createMockDerouleRepository } from '../src/renderer/src/lib/derouleMock'
import type { DerouleItem } from '../src/shared/types'

// Vite 5 ne reconnaît pas encore node:sqlite comme module natif ; chargement par Node.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const databases = new Set<SqliteDatabase>()
const temporaryDirectories: string[] = []
const now = (): Date => new Date('2026-10-19T12:00:00Z')
const fixture = (): DerouleItem[] => [
  { id: 4, order: 1, type: 'verse', label: 'Jean 3:16', duration: '02:15',
    payload: { kind: 'verse', reference: 'Jean 3:16 · LSG', text: 'Car Dieu', verses: [{ n: 16, text: 'Car Dieu' }], emphasis: ['16:2'], emphasisColor: '#f1c875', verseLineBreak: true },
    background: { src: 'media://m/7', mediaType: 'video', scrim: 0.65 } },
  { id: 9, order: 2, type: 'video', label: 'Témoignage', duration: '05:00', payload: { kind: 'image', label: 'Témoignage', src: 'media://m/8', mediaType: 'video', poster: 'media://m/9' } }
]
const open = (path = ':memory:', initialize = true): SqliteDatabase => {
  const db = new DatabaseSync(path)
  databases.add(db)
  db.exec('PRAGMA foreign_keys = ON')
  if (initialize) db.exec(readFileSync(join(process.cwd(), 'db/schema_v1.sql'), 'utf8'))
  return db
}
const close = (db: SqliteDatabase): void => { db.close(); databases.delete(db) }
afterEach(() => {
  for (const db of databases) db.close()
  databases.clear()
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe.each([
  ['SQLite', () => createDerouleRepository(open(), now)],
  ['navigateur', () => createMockDerouleRepository([], undefined, now)]
] as const)('contrat déroulés — %s', (_name, createRepository) => {
  it('duplique le déroulé entier puis réutilise un modèle indépendant sans toucher à la source', () => {
    const repo = createRepository()
    const original = repo.document()
    repo.save(fixture(), original.id)
    const model = repo.saveTemplate('  Culte habituel  ')
    expect(model).toMatchObject({ name: 'Culte habituel', itemCount: 2 })
    const copy = repo.duplicateService('  Répétition  ')
    expect(copy).toMatchObject({ title: 'Répétition', date: original.date, items: fixture() })
    expect(copy.id).not.toBe(original.id)
    expect(repo.library().currentServiceId).toBe(copy.id)
    expect(repo.currentService()).toEqual({ title: copy.title, date: copy.date })
    repo.save([{ ...copy.items[1], order: 1, label: 'Version modifiée' }], copy.id)
    expect(repo.selectService(original.id).items).toEqual(fixture())
    const fromModel = repo.createFromTemplate(model.id, 'Culte suivant')
    expect(fromModel.items).toEqual(fixture())
    expect(fromModel.id).not.toBe(copy.id)
    repo.removeTemplate(model.id)
    expect(repo.library().templates).toEqual([])
    expect(repo.document()).toEqual(fromModel)
    expect(repo.library().services).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: original.id, itemCount: 2 }),
      expect.objectContaining({ id: copy.id, itemCount: 1 }),
      expect.objectContaining({ id: fromModel.id, itemCount: 2 })
    ]))
  })

  it('détache les objets imbriqués à la sauvegarde et à chaque lecture', () => {
    const repo = createRepository()
    const input = fixture()
    repo.save(input)
    input[0].background!.scrim = 0
    expect(repo.current()).toEqual(fixture())
    const model = repo.saveTemplate('Modèle')
    const read = repo.current()
    read[0].background!.src = 'changé'
    const loaded = repo.createFromTemplate(model.id, 'Copie')
    loaded.items[0].background!.scrim = 1
    expect(repo.current()).toEqual(fixture())
    expect(repo.createFromTemplate(model.id, 'Autre copie').items).toEqual(fixture())
  })

  it('rejette une écriture périmée, les noms/IDs invalides et les doublons sans perte de données', () => {
    const repo = createRepository()
    repo.save(fixture())
    const source = repo.document()
    const other = repo.duplicateService('Copie')
    expect(() => repo.save([], source.id)).toThrow(/actif a changé/)
    for (const id of [0, -1, 1.5, NaN, 999]) expect(() => repo.selectService(id)).toThrow()
    for (const title of ['', '   ', 'a'.repeat(121)]) {
      expect(() => repo.duplicateService(title)).toThrow()
      expect(() => repo.saveTemplate(title)).toThrow()
    }
    expect(() => repo.createFromTemplate(999, 'Inexistant')).toThrow()
    expect(() => repo.removeTemplate(999)).toThrow()
    expect(() => repo.save([{ ...fixture()[0], id: 0 }])).toThrow()
    expect(() => repo.save([fixture()[0], fixture()[0]])).toThrow(/uniques/)
    expect(repo.document()).toEqual(other)
    expect(repo.library().services).toHaveLength(2)
    expect(repo.library().templates).toHaveLength(0)
  })

  it('accepte un modèle vide et conserve les IDs locaux après réordonnancement et ajout', () => {
    const repo = createRepository()
    const empty = repo.saveTemplate('Déroulé vide')
    expect(repo.createFromTemplate(empty.id, 'Nouveau culte').items).toEqual([])
    repo.save(fixture())
    const reordered = [fixture()[1], fixture()[0], { id: 10, order: 3, type: 'black' as const, label: 'Fin' }]
    repo.save(reordered)
    expect(repo.current().map(({ id, order }) => ({ id, order }))).toEqual([
      { id: 9, order: 1 }, { id: 4, order: 2 }, { id: 10, order: 3 }
    ])
  })
})

describe('persistance et migration SQLite', () => {
  it('migre une ancienne base sans payload et conserve le service et les identifiants existants', () => {
    const db = new DatabaseSync(':memory:')
    databases.add(db)
    db.exec(`CREATE TABLE services (id INTEGER PRIMARY KEY, title TEXT NOT NULL, service_date TEXT,
      created_at TEXT NOT NULL DEFAULT '2026-01-01', updated_at TEXT);
      CREATE TABLE service_items (id INTEGER PRIMARY KEY, service_id INTEGER NOT NULL REFERENCES services(id),
      item_type TEXT NOT NULL, item_ref_id INTEGER, display_order INTEGER NOT NULL, notes TEXT);
      INSERT INTO services (id, title, service_date) VALUES (3, 'Ancien culte', '2026-01-01');
      INSERT INTO service_items VALUES (42, 3, 'song', 7, 1, 'Chant ancien');`)
    const repo = createDerouleRepository(db, now)
    expect(repo.document()).toEqual({ id: 3, title: 'Ancien culte', date: '2026-01-01', items: [{ id: 42, order: 1, type: 'song', label: 'Chant ancien' }] })
    repo.save(repo.current(), 3)
    const migratedAgain = createDerouleRepository(db, now)
    expect(migratedAgain.document()).toEqual(repo.document())
    expect(db.prepare('SELECT id, local_id, item_ref_id FROM service_items').get()).toMatchObject({ id: 42, local_id: 42, item_ref_id: 7 })
  })

  it('sépare les IDs locaux des clés globales et conserve les clés des éléments existants', () => {
    const db = open()
    const repo = createDerouleRepository(db, now)
    repo.save(fixture())
    const original = repo.document()
    const physical = db.prepare('SELECT id FROM service_items WHERE service_id = ? ORDER BY display_order').all(original.id)
    const copy = repo.duplicateService('Copie')
    expect(copy.items.map((item) => item.id)).toEqual([4, 9])
    repo.save([...copy.items, { id: 10, order: 3, type: 'black', label: 'Fin' }], copy.id)
    expect(repo.selectService(original.id).items).toEqual(fixture())
    repo.save([fixture()[1], fixture()[0]], original.id)
    expect(db.prepare('SELECT id FROM service_items WHERE service_id = ? ORDER BY id').all(original.id)).toEqual(physical)
    const keys = db.prepare('SELECT id FROM service_items').all().map((row) => row.id)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('restaure sélection, modèles et contenu complet après fermeture et réouverture SQLite', () => {
    const directory = mkdtempSync(join(tmpdir(), 'ipl-deroule-'))
    temporaryDirectories.push(directory)
    const path = join(directory, 'test.db')
    const db = open(path)
    const repo = createDerouleRepository(db, now)
    repo.save(fixture())
    const original = repo.document()
    const model = repo.saveTemplate('Persistant')
    repo.duplicateService('Autre')
    repo.selectService(original.id)
    close(db)
    const restored = createDerouleRepository(open(path, false), now)
    expect(restored.document()).toEqual(original)
    expect(restored.library().templates).toEqual([model])
    expect(restored.createFromTemplate(model.id, 'Après relance').items).toEqual(fixture())
  })

  it('annule toute la copie et toute sauvegarde lorsque SQLite refuse un élément', () => {
    const db = open()
    const repo = createDerouleRepository(db, now)
    const saved = fixture()
    saved[1].label = 'Interdit'
    repo.save(saved)
    const original = repo.document()
    db.exec("CREATE TRIGGER fail_item BEFORE INSERT ON service_items WHEN NEW.notes = 'Interdit' BEGIN SELECT RAISE(ABORT, 'Écriture refusée'); END")
    expect(() => repo.duplicateService('Copie impossible')).toThrow(/refusée/)
    expect(repo.library().services).toHaveLength(1)
    expect(repo.document()).toEqual(original)
    expect(() => repo.save([{ ...saved[0], label: 'Modification partielle' }, saved[1]], original.id)).toThrow(/refusée/)
    expect(repo.document()).toEqual(original)
  })
})

describe('persistance du mock navigateur', () => {
  it('restaure les documents, modèles et sélection depuis le stockage navigateur', () => {
    const data = new Map<string, string>()
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } }
    const repo = createMockDerouleRepository(fixture(), storage, now)
    const model = repo.saveTemplate('Dimanche')
    const copy = repo.duplicateService('Mercredi')
    const restored = createMockDerouleRepository([], storage, now)
    expect(restored.document()).toEqual(copy)
    expect(restored.library().templates).toEqual([model])
    expect(restored.selectService(1).items).toEqual(fixture())
  })

  it('ne modifie pas la sélection ni les données lorsque la persistance échoue', () => {
    const storage = { getItem: () => null, setItem: () => { throw new Error('Stockage plein') } }
    const repo = createMockDerouleRepository(fixture(), storage, now)
    const before = repo.document()
    expect(() => repo.duplicateService('Copie')).toThrow(/plein/)
    expect(repo.document()).toEqual(before)
    expect(repo.library().services).toHaveLength(1)
  })
})
