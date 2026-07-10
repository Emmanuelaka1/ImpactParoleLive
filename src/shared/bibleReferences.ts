export interface BibleBookLookupCandidate {
  name: string
  shortName?: string | null
  aliases?: string[] | string | null
}

export function normalizeBibleBookLookup(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseAliases(value: string[] | string | null | undefined): string[] {
  if (!value) return []
  if (Array.isArray(value)) return value
  try {
    const parsed = JSON.parse(value) as unknown
    return Array.isArray(parsed) ? parsed.filter((alias): alias is string => typeof alias === 'string') : []
  } catch {
    return value
      .split(/[;,]/)
      .map((alias) => alias.trim())
      .filter(Boolean)
  }
}

export function bibleBookMatchesReference(candidate: BibleBookLookupCandidate, normalizedBookQuery: string): boolean {
  if (!normalizedBookQuery) return false
  const values = [candidate.name, candidate.shortName ?? '', ...parseAliases(candidate.aliases)]
  return values.some((value) => {
    const normalized = normalizeBibleBookLookup(value)
    return normalized === normalizedBookQuery || normalized.startsWith(normalizedBookQuery)
  })
}
