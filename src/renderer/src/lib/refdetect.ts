/**
 * Détection de références bibliques dans un texte (transcription audio, §7).
 * Volontairement permissif (n'importe quel « mot + chapitre[:verset] ») : la validation
 * réelle se fait ensuite via la recherche biblique (un faux livre ne renvoie aucun verset),
 * de sorte qu'on ne projette jamais un texte inventé (§7.6).
 */
export interface DetectedRef {
  reference: string // « Jean 3:16 » ou « Romains 8 »
  book: string
  chapter: number
  verse?: number
}

const REF_RE = /\b((?:[1-3]\s)?[A-Za-zÀ-ÿ]{3,})\s+(\d{1,3})(?:\s*[:.\s]\s*(\d{1,3}))?/g

export function detectReferences(text: string): DetectedRef[] {
  const out: DetectedRef[] = []
  const seen = new Set<string>()
  let m: RegExpExecArray | null
  REF_RE.lastIndex = 0
  while ((m = REF_RE.exec(text)) !== null) {
    const book = m[1].replace(/\s+/g, ' ').trim()
    const chapter = Number(m[2])
    const verse = m[3] ? Number(m[3]) : undefined
    const reference = verse ? `${book} ${chapter}:${verse}` : `${book} ${chapter}`
    const key = reference.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ reference, book, chapter, verse })
  }
  return out
}
