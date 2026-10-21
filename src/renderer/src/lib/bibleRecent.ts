import type { VerseResult } from '@shared/types'
import { readStored, writeStored } from './safeStorage'
import { refRange } from './verses'

/**
 * Dernières références bibliques trouvées (écran Bible, mode Recherche), mémorisées sur ce poste.
 * Simple confort d'accueil : un stockage indisponible donne une liste vide, sans erreur.
 */
export const BIBLE_RECENT_KEY = 'ipl.bible.recent'
export const BIBLE_RECENT_LIMIT = 8

const tidy = (value: string): string => value.trim().replace(/\s+/g, ' ')
const sameReference = (a: string, b: string): boolean => a.toLocaleLowerCase('fr') === b.toLocaleLowerCase('fr')

/** Liste mémorisée, la plus récente en tête (entrées invalides et doublons ignorés). */
export function readRecentReferences(): string[] {
  const raw = readStored(BIBLE_RECENT_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is string => typeof item === 'string' && tidy(item) !== '')
      .map(tidy)
      // Un stockage retouché ne doit pas afficher deux fois la même référence (clé React en double).
      .filter((item, index, list) => list.findIndex((other) => sameReference(other, item)) === index)
      .slice(0, BIBLE_RECENT_LIMIT)
  } catch {
    return []
  }
}

export function writeRecentReferences(list: string[]): void {
  writeStored(BIBLE_RECENT_KEY, JSON.stringify(list.slice(0, BIBLE_RECENT_LIMIT)))
}

/** Place une référence en tête ; un doublon (casse et espaces ignorés) remonte au lieu de se répéter. */
export function withRecentReference(list: string[], reference: string): string[] {
  const label = tidy(reference)
  if (!label) return list
  return [label, ...list.filter((item) => !sameReference(item, label))].slice(0, BIBLE_RECENT_LIMIT)
}

/**
 * Libellé à mémoriser pour une recherche par référence réussie : la référence résolue
 * (« Jean 3:16 », « Psaumes 23:1-6 ») plutôt que la saisie brute, sauf passage sur plusieurs chapitres.
 */
export function recentReferenceLabel(results: VerseResult[], query: string): string {
  const [first] = results
  if (!first) return tidy(query)
  if (results.length === 1) return first.reference
  const sameChapter = results.every((r) => r.book === first.book && r.chapter === first.chapter)
  return sameChapter ? `${first.book} ${first.chapter}:${refRange(results.map((r) => r.verse))}` : tidy(query)
}
