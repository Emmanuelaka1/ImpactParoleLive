// Codes des Bibles embarquées, lus dans le texte de src/shared/bibleCatalog.ts (une entrée par
// ligne) : les scripts Node (preflight, smoke-packaged) ne peuvent pas importer le .ts.
// test/packaging.test.ts vérifie que cette lecture reste égale à BUNDLED_BIBLE_CODES.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const BIBLE_CATALOG_PATH = 'src/shared/bibleCatalog.ts'

export function bundledBibleCodes(catalogSource) {
  return [...catalogSource.matchAll(/code: '(\w+)'[^}\n]*bundled: true/g)].map((match) => match[1])
}

export function readBundledBibleCodes(root = process.cwd()) {
  return bundledBibleCodes(readFileSync(join(root, BIBLE_CATALOG_PATH), 'utf8'))
}
