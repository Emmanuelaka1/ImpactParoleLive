import type {
  AudioSuggestionDraft,
  AudioSuggestionKind,
  VerseResult
} from '@shared/types'

export interface AudioSearchResult {
  source: 'reference' | 'fragment'
  query: string
  result: VerseResult
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function classify(candidate: AudioSearchResult): AudioSuggestionKind {
  if (candidate.source === 'reference') return 'explicit_reference'
  const query = normalize(candidate.query)
  const verse = normalize(candidate.result.text)
  return query.length >= 6 && verse.includes(query) ? 'exact_fragment' : 'keyword_match'
}

function confidenceFor(candidate: AudioSearchResult, kind: AudioSuggestionKind): number {
  if (kind === 'explicit_reference') {
    const sameReference = normalize(candidate.result.reference) === normalize(candidate.query)
    return sameReference ? 100 : 96
  }
  const searchScore = Math.max(0, Math.min(100, Math.round(candidate.result.score ?? 55)))
  if (kind === 'exact_fragment') return Math.max(82, Math.min(96, searchScore))
  return Math.max(35, Math.min(81, searchScore))
}

/** Clé d'unicité d'une suggestion : même référence (accents/casse ignorés) et même version. */
export function audioSuggestionKey(item: { reference: string; versionCode: string }): string {
  return `${normalize(item.reference)}|${item.versionCode.toLowerCase()}`
}

/**
 * Classe, explique et déduplique les résultats IA Audio.
 * Une même référence/version n'apparaît qu'une fois, avec la preuve la plus forte.
 */
export function rankAudioSuggestions(
  transcript: string,
  candidates: AudioSearchResult[],
  limit = 8
): AudioSuggestionDraft[] {
  const best = new Map<string, AudioSuggestionDraft>()
  for (const candidate of candidates) {
    const kind = classify(candidate)
    const suggestion: AudioSuggestionDraft = {
      transcript: transcript.trim(),
      reference: candidate.result.reference,
      versionCode: candidate.result.versionCode,
      text: candidate.result.text,
      confidence: confidenceFor(candidate, kind),
      kind,
      matchedQuery: candidate.query.trim()
    }
    const key = audioSuggestionKey(suggestion)
    const previous = best.get(key)
    if (!previous || suggestion.confidence > previous.confidence) best.set(key, suggestion)
  }
  return [...best.values()]
    .sort((a, b) => b.confidence - a.confidence || a.reference.localeCompare(b.reference, 'fr'))
    .slice(0, Math.max(0, limit))
}

/**
 * Suggestions affichées pendant le direct : celles de la fenêtre courante d'abord,
 * puis les précédentes (déjà historisées, statut conservé), par confiance décroissante.
 * Une référence citée plus tôt reste donc visible tant que de meilleures ne la poussent pas.
 */
export function mergeAudioHits<T extends { id: number; confidence: number }>(current: T[], previous: T[], limit = 8): T[] {
  const ids = new Set(current.map((item) => item.id))
  return [...current, ...previous.filter((item) => !ids.has(item.id))]
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, Math.max(0, limit))
}
