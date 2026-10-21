import { describe, expect, it } from 'vitest'
import { dirname, resolve } from 'node:path'
import ts from 'typescript'

/**
 * Le renderer est sandboxé, sans Node : son projet TypeScript (tsconfig.web.json, types
 * « vite/client » seulement) ne doit voir ni `process` ni `Buffer`. Un import d'electron (via
 * le preload) ou d'un paquet dont les types référencent Node (@types/qrcode) les y ferait
 * revenir silencieusement ; on vérifie donc les fichiers réellement chargés par le projet.
 */
describe('isolation des types du renderer', () => {
  it('loads neither the Node nor the Electron type definitions', () => {
    const configFile = resolve('tsconfig.web.json')
    const { config } = ts.readConfigFile(configFile, (path) => ts.sys.readFile(path))
    const parsed = ts.parseJsonConfigFileContent(config, ts.sys, dirname(configFile))
    expect(parsed.options.types).toEqual(['vite/client'])
    const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options })
    const leaks = program.getSourceFiles()
      .map((file) => file.fileName.replace(/\\/g, '/'))
      .filter((file) => /\/node_modules\/(@types\/node|electron|@types\/qrcode)\//.test(file))
    expect(leaks).toEqual([])
    // Le contrat de window.api fait bien partie du projet.
    expect(program.getSourceFile(resolve('src/shared/api.ts'))).toBeDefined()
  }, 60_000)
})
