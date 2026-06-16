import type { BibleVersion } from '@shared/types'

const PREFERRED_ORDER = new Map([
  ['LSG', 0],
  ['DRB', 1],
  ['OST', 2],
  ['FMAR', 3],
  ['KJV', 4],
  ['WEB', 5],
  ['ASV', 6]
])

export const versionCode = (value?: string): string => value?.match(/\(([A-Z0-9]+)\)\s*$/)?.[1] ?? value?.trim() ?? ''

export function orderBibleVersions(versions: BibleVersion[]): BibleVersion[] {
  return [...versions].sort((a, b) => {
    const oa = PREFERRED_ORDER.get(a.code) ?? 50
    const ob = PREFERRED_ORDER.get(b.code) ?? 50
    if (oa !== ob) return oa - ob
    if (a.language !== b.language) return a.language === 'fr' ? -1 : 1
    return a.code.localeCompare(b.code)
  })
}

export function pickDefaultBibleVersion(versions: BibleVersion[], configured?: string): BibleVersion | undefined {
  const ordered = orderBibleVersions(versions)
  const code = versionCode(configured)
  return ordered.find((v) => v.code === code) ?? ordered.find((v) => v.code === 'LSG') ?? ordered[0]
}
