/** Référence lisible d'un ensemble de versets : [16,17,18] → "16-18" (contigu), sinon "16, 18, 20". */
export function refRange(verses: number[]): string {
  if (verses.length === 0) return ''
  const sorted = [...verses].sort((a, b) => a - b)
  const contiguous = sorted.every((v, i) => i === 0 || v === sorted[i - 1] + 1)
  return contiguous && sorted.length > 1 ? `${sorted[0]}-${sorted[sorted.length - 1]}` : sorted.join(', ')
}
