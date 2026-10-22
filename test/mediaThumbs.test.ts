import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import {
  DEFAULT_BACKGROUND_ASSETS,
  DEFAULT_BACKGROUND_DEV_RESOURCE_DIR,
  defaultBackgroundSource,
  defaultBackgroundThumbFileName
} from '../src/shared/defaultBackgrounds'

const electron = vi.hoisted(() => ({
  resources: '',
  profile: '',
  handler: null as ((request: Request) => Response) | null
}))
vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => electron.resources, getPath: () => electron.profile },
  protocol: { handle: (_scheme: string, handler: (request: Request) => Response) => { electron.handler = handler } }
}))
vi.mock('node:sqlite', async () => {
  const { createRequire } = await import('node:module')
  return createRequire(import.meta.url)('node:sqlite')
})

import { closeDb, getMediaThumbPath, initDb, insertMedia, listMedia } from '../src/main/db'
import { handleMediaProtocol } from '../src/main/mediaProtocol'

describe('vignettes des fonds intégrés', () => {
  let root = ''
  let database: DatabaseSync | undefined
  const [withThumb, withoutThumb] = DEFAULT_BACKGROUND_ASSETS
  const backgrounds = (): string => join(electron.resources, DEFAULT_BACKGROUND_DEV_RESOURCE_DIR)
  const mediaIdOf = (fileName: string): number =>
    (database!.prepare('SELECT media_file_id AS id FROM image_assets WHERE source = ?').get(defaultBackgroundSource(fileName)) as { id: number }).id

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'impact-media-thumbs-'))
    electron.profile = join(root, 'profile')
    electron.resources = join(root, 'resources')
    mkdirSync(join(electron.resources, 'db'), { recursive: true })
    for (const file of ['schema_v1.sql', 'seed_v1.sql']) copyFileSync(resolve('db', file), join(electron.resources, 'db', file))
    mkdirSync(join(backgrounds(), 'thumbs'), { recursive: true })
    for (const background of DEFAULT_BACKGROUND_ASSETS) writeFileSync(join(backgrounds(), background.fileName), 'png')
    // Une seule vignette présente : l'autre fond retombe sur son image entière.
    writeFileSync(join(backgrounds(), defaultBackgroundThumbFileName(withThumb.fileName)), 'webp')
    database = initDb()
  })

  afterEach(() => {
    if (database?.isOpen) database.close()
    database = undefined
    closeDb()
    if (resolve(root).startsWith(`${resolve(tmpdir())}${sep}impact-media-thumbs-`)) rmSync(root, { recursive: true, force: true })
  })

  it('expose la vignette des fonds intégrés et garde src pour l’image entière', () => {
    const imported = join(root, 'importee.webp')
    writeFileSync(imported, 'image')
    const [own] = insertMedia([{ path: imported, title: 'Importée' }])
    const media = listMedia()
    const thumbed = mediaIdOf(withThumb.fileName)
    expect(media.find((item) => item.id === thumbed)).toMatchObject({ src: `media://m/${thumbed}`, thumb: `media://thumb/${thumbed}` })
    const plain = media.find((item) => item.id === mediaIdOf(withoutThumb.fileName))
    expect(plain?.src).toBeDefined()
    expect(plain?.thumb).toBeUndefined()
    // Les images importées par l'utilisateur n'ont pas de vignette précalculée.
    expect(media.find((item) => item.id === own.id)?.thumb).toBeUndefined()
    expect(getMediaThumbPath(thumbed)).toBe(join(backgrounds(), 'thumbs', withThumb.fileName.replace(/\.png$/, '.webp')))
    expect(getMediaThumbPath(own.id)).toBeNull()
  })

  it('sert la vignette par media://thumb/<id>, et rien pour un média sans vignette', async () => {
    handleMediaProtocol()
    const thumbed = mediaIdOf(withThumb.fileName)
    const response = electron.handler!(new Request(`media://thumb/${thumbed}`))
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('image/webp')
    expect(await response.text()).toBe('webp')
    expect(electron.handler!(new Request(`media://thumb/${mediaIdOf(withoutThumb.fileName)}`)).status).toBe(404)
    // L'image entière reste servie par media://m/<id>.
    expect(await electron.handler!(new Request(`media://m/${thumbed}`)).text()).toBe('png')
  })
})
