import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// Une classe `ti-…` absente de la police Tabler n'affiche rien, sans erreur : on confronte chaque
// littéral du renderer au CSS réellement installé (celui qu'importe src/renderer/src/main.tsx).
const ROOT = process.cwd()
const TABLER_CSS = join(ROOT, 'node_modules/@tabler/icons-webfont/dist/tabler-icons.min.css')
const SOURCES = join(ROOT, 'src/renderer/src')

/** Fichiers .ts et .tsx sous `dir`, récursivement. */
const sourceFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name)
  if (entry.isDirectory()) return sourceFiles(path)
  return /\.tsx?$/.test(entry.name) ? [path] : []
})

/** Classes d'icônes définies par le CSS installé (`.ti-nom:before`). */
const definedIcons = (css: string): Set<string> => new Set([...css.matchAll(/\.(ti-[a-z0-9-]+):before/g)].map((match) => match[1]))

/**
 * Littéraux `ti-…` d'un source. Un préfixe de gabarit (`ti-chevron-${…}`) se termine par « - » et
 * n'est pas une classe : il est ignoré, comme les noms entièrement interpolés (`ti-${icon}`).
 */
const iconLiterals = (source: string): string[] =>
  [...source.matchAll(/(?<![\w-])ti-[a-z0-9-]+/g)].map((match) => match[0]).filter((name) => !name.endsWith('-'))

describe('icônes Tabler', () => {
  const defined = definedIcons(readFileSync(TABLER_CSS, 'utf8'))

  it('lit bien la police installée', () => {
    expect(defined.size).toBeGreaterThan(5000)
    expect(defined.has('ti-layout-off')).toBe(true)
  })

  it('n’emploie dans le renderer que des classes d’icônes qui existent', () => {
    const unknown: string[] = []
    let count = 0
    for (const file of sourceFiles(SOURCES)) {
      for (const name of iconLiterals(readFileSync(file, 'utf8'))) {
        count++
        if (!defined.has(name)) unknown.push(`${relative(ROOT, file).replace(/\\/g, '/')} : ${name}`)
      }
    }
    expect(count).toBeGreaterThan(100)
    expect(unknown).toEqual([])
  })

  it('repère une icône inexistante et ignore un préfixe de gabarit (garde-fou du test)', () => {
    const literals = iconLiterals('<i className="ti ti-layout-empty" /><i className={`ti ti-chevron-${open ? \'down\' : \'right\'}`} /> multi-ti-x')
    expect(literals).toEqual(['ti-layout-empty'])
    expect(literals.filter((name) => !defined.has(name))).toEqual(['ti-layout-empty'])
  })
})
