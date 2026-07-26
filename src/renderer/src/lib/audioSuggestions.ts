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
    const key = `${normalize(suggestion.reference)}|${suggestion.versionCode.toLowerCase()}`
    const previous = best.get(key)
    if (!previous || suggestion.confidence > previous.confidence) best.set(key, suggestion)
  }
  return [...best.values()]
    .sort((a, b) => b.confidence - a.confidence || a.reference.localeCompare(b.reference, 'fr'))
    .slice(0, Math.max(0, limit))
}
