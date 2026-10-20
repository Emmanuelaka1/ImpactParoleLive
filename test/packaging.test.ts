import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'fs'
import { builtinModules } from 'module'
import { join } from 'path'
import { BUNDLED_BIBLE_CODES } from '../src/shared/bibleCatalog'
import { BIBLE_CATALOG_PATH, bundledBibleCodes } from '../scripts/bundled-bibles.mjs'

// Garde-fous du packaging (package.json, electron-builder.yml, scripts/) : ce qui part dans
// l'installateur et ce dont les scripts de distribution ont besoin.
const root = process.cwd()
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8')
const pkg = JSON.parse(read('package.json')) as {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  engines?: { node?: string }
}
const declared = new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})])

/** Paquets npm (hors modules Node) importés ou requis par les fichiers donnés. */
function packageImports(files: string[]): Set<string> {
  const names = new Set<string>()
  for (const file of files) {
    for (const [, spec] of read(file).matchAll(/(?:from |import\(|require\()'([^'./][^']*)'/g)) {
      if (spec.startsWith('node:') || builtinModules.includes(spec)) continue
      names.add(spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/'))
    }
  }
  return names
}

const sourcesOf = (dir: string, pattern: RegExp): string[] =>
  readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' }).filter((name) => pattern.test(name)).map((name) => join(dir, name))

describe('packaging', () => {
  it('déclare chaque paquet chargé par les scripts (7zip-bin, @electron/asar…)', () => {
    const used = packageImports(sourcesOf('scripts', /\.mjs$/))
    expect(used).toContain('7zip-bin')
    expect(used).toContain('@electron/asar')
    for (const name of used) expect(declared, name).toContain(name)
  })

  it('réserve les dependencies au main et au preload : le renderer est déjà bundlé par Vite', () => {
    const runtime = packageImports(['src/main', 'src/preload', 'src/shared'].flatMap((dir) => sourcesOf(dir, /\.ts$/)))
    for (const name of Object.keys(pkg.dependencies ?? {})) expect(runtime, name).toContain(name)
    // Sens inverse : un paquet chargé par le main ou le preload (hors electron, fourni par le
    // runtime) doit rester dans dependencies, seules externalisées et emballées dans app.asar.
    for (const name of runtime) if (name !== 'electron') expect(pkg.dependencies ?? {}, name).toHaveProperty([name])
    for (const name of ['@tabler/icons-webfont', '@fontsource-variable/archivo', '@fontsource-variable/jetbrains-mono', 'qrcode']) {
      expect(pkg.dependencies ?? {}).not.toHaveProperty(name)
    }
    // Les fonds par défaut sont livrés par extraResources, pas recopiés depuis public/ dans app.asar.
    expect(read('electron.vite.config.ts')).toMatch(/copyPublicDir:\s*false/)
  })

  it('aligne la version de Node sur node:sqlite et Electron 41', () => {
    expect(pkg.engines?.node).toBe('^22.13.0 || >=24')
    expect(Number(read('.nvmrc').trim())).toBe(24)
  })

  it('lit dans le catalogue toutes les Bibles embarquées, présentes dans bibles/', () => {
    const codes = bundledBibleCodes(read(BIBLE_CATALOG_PATH))
    expect(codes).toEqual(BUNDLED_BIBLE_CODES)
    expect(codes.length).toBeGreaterThan(7)
    for (const code of codes) expect(existsSync(join(root, 'bibles', `${code}.json.gz`)), code).toBe(true)
    expect(bundledBibleCodes("{ code: 'SEM', name: 'Semeur', accessMode: 'user_imported' },")).toEqual([])
  })

  it("fournit une icône d'application multi-tailles et référencée par electron-builder", () => {
    const builder = read('electron-builder.yml')
    expect(builder).not.toMatch(/asarUnpack/)
    const icons = [...builder.matchAll(/^\s+(?:icon|- from): (build\/\S+)$/gm)].map(([, path]) => path)
    expect(icons).toEqual(expect.arrayContaining(['build/icon.ico', 'build/icon.png']))
    for (const icon of icons) expect(existsSync(join(root, icon)), icon).toBe(true)

    const png = readFileSync(join(root, 'build/icon.png'))
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([512, 512])
    const ico = readFileSync(join(root, 'build/icon.ico'))
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + i * 16] || 256)
    expect(sizes).toEqual(expect.arrayContaining([16, 32, 48, 256]))
  })
})
