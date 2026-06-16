function wordsOf(text: string): string[] {
  return text.split(/\s+/).map((w) => w.trim()).filter(Boolean)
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
