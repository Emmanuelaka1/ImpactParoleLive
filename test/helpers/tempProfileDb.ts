import { afterEach, beforeEach, vi } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'

/**
 * Profil temporaire et vraie base SQLite pour les tests de src/main/db.ts.
 *
 * vi.mock est remonté en tête du fichier de test : ses fabriques ne peuvent pas lire une
 * variable du fichier, mais peuvent importer ce module (même instance que l'import statique) :
 *
 *   vi.mock('electron', async () => (await import('./helpers/tempProfileDb')).electronMock())
 *
 * node:sqlite est délégué à Node pour tous les fichiers par test/setup.ts.
 *
 * Ce module n'importe pas db.ts : initDb et closeDb lui sont passés par le test (sinon le mock
 * d'electron, chargé par db.ts, attendrait ce module encore en cours d'évaluation).
 */

/** Chemins lus par le mock d'electron : profil (userData) et ressources (schéma, seed). */
export const profilePaths = { resources: '', profile: '' }

/** Mock d'electron : application non empaquetée, ressources et profil dans le dossier du test. */
export function electronMock(): { app: { isPackaged: boolean; getAppPath: () => string; getPath: () => string } } {
  return {
    app: {
      isPackaged: false,
      getAppPath: () => profilePaths.resources,
      getPath: () => profilePaths.profile
    }
  }
}

/** Module node:sqlite chargé par Node, pour ouvrir dans le test une base de contrôle à côté de celle de db.ts. */
export function nativeSqlite(): typeof import('node:sqlite') {
  return createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
}

export interface TempProfileDb {
  /** Dossier mkdtemp du test en cours (profil, ressources et fichiers annexes du test). */
  readonly root: string
  /** Connexion ouverte par initDb pour le test en cours. */
  readonly db: DatabaseSync
  /** Ferme puis rouvre la base, comme une relance de l'application. */
  reopen(): DatabaseSync
}

/**
 * Avant chaque test : nouveau profil dans un dossier mkdtemp `<tmpdir>/<prefix>…`, schéma et
 * seed copiés dans les ressources, puis initDb. Après : closeDb et suppression du dossier.
 * Sans les fichiers des fonds intégrés, la médiathèque ne contient que les médias du test
 * (l'avertissement correspondant est réduit au silence).
 */
export function useTempProfileDb(
  prefix: string,
  store: { initDb: () => DatabaseSync; closeDb: () => void }
): TempProfileDb {
  let root = ''
  let db: DatabaseSync | undefined

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), prefix))
    profilePaths.profile = join(root, 'profile')
    profilePaths.resources = join(root, 'resources')
    mkdirSync(join(profilePaths.resources, 'db'), { recursive: true })
    for (const file of ['schema_v1.sql', 'seed_v1.sql']) copyFileSync(resolve('db', file), join(profilePaths.resources, 'db', file))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    db = store.initDb()
  })

  afterEach(() => {
    store.closeDb()
    db = undefined
    vi.restoreAllMocks()
    // Seul le dossier mkdtemp du test peut être supprimé.
    if (root && resolve(root).startsWith(`${resolve(tmpdir())}${sep}${prefix}`)) rmSync(root, { recursive: true, force: true })
  })

  return {
    get root() {
      return root
    },
    get db() {
      if (!db) throw new Error('Base de test indisponible hors d’un test.')
      return db
    },
    reopen() {
      store.closeDb()
      db = store.initDb()
      return db
    }
  }
}
