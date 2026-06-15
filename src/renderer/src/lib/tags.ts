/** Normalise une saisie de tags séparés par des virgules : trim, sans vide, dédupliquée (insensible à la casse). */
export function parseTags(input: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of input.split(',')) {
    const t = raw.trim()
    if (!t) continue
    const key = t.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(t)
  }
  return out
}

/** Présente une liste de tags pour l'édition (séparés par « , »). */
export function formatTags(tags: string[] | undefined): string {
  return (tags ?? []).join(', ')
}
