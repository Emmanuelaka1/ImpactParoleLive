function wordsOf(text: string): string[] {
  return text.split(/\s+/).map((w) => w.trim()).filter(Boolean)
}

/** Taille (caractères) de la fin de transcription analysée à chaque pause. */
export const RECENT_TRANSCRIPT_CHARS = 600

/**
 * Fin récente d'une transcription qui s'allonge pendant toute la prédication :
 * la détection ne relit que ce qui vient d'être dit. Un mot coupé par la fenêtre
 * est écarté pour ne pas fabriquer un faux livre (« …ean 3:16 »).
 */
export function recentTranscriptWindow(text: string, size = RECENT_TRANSCRIPT_CHARS): string {
  const clean = text.trim()
  if (clean.length <= size) return clean
  return clean.slice(-size).replace(/^\S*\s+/, '')
}

export function candidateAudioSearches(text: string): string[] {
  const segments = text
    .split(/[.!?\n;]/)
    .map((s) => s.trim())
    .filter((s) => {
      const words = wordsOf(s)
      return words.length >= 2 && s.length >= 6
    })
    .slice(-4)
    .reverse()
  const out = new Set<string>()
  for (const segment of segments) {
    const words = wordsOf(segment)
    out.add(words.slice(-8).join(' '))
    if (words.length > 5) out.add(words.slice(-5).join(' '))
  }
  return [...out].filter((s) => wordsOf(s).length >= 2 && s.length >= 6)
}
