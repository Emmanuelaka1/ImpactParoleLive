import type { BibleVersion } from '@shared/types'
import { BIBLE_VERSION_ORDER } from '@shared/bibleCatalog'

export const versionCode = (value?: string): string => value?.match(/\(([A-Za-z0-9]+)\)\s*$/)?.[1] ?? value?.trim() ?? ''

export function orderBibleVersions(versions: BibleVersion[]): BibleVersion[] {
  return [...versions].sort((a, b) => {
    const oa = BIBLE_VERSION_ORDER.get(a.code) ?? 50
    const ob = BIBLE_VERSION_ORDER.get(b.code) ?? 50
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

export function filterVisibleBibleVersions(
  versions: BibleVersion[],
  visibleCodes?: string[],
  configuredDefault?: string
): BibleVersion[] {
  if (!visibleCodes?.length) return versions
  const defaultCode = versionCode(configuredDefault)
  const selected = new Set(visibleCodes)
  if (defaultCode) selected.add(defaultCode)
  const filtered = versions.filter((v) => selected.has(v.code))
  return filtered.length ? filtered : versions
}
