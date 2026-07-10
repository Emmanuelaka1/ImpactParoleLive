/** Formate une durée en secondes au format « MM:SS » ; un temps négatif (dépassement) donne « -MM:SS ». */
export function formatDuration(seconds: number): string {
  const s = Math.floor(Math.abs(seconds))
  const sign = seconds < 0 ? '-' : ''
  if (s >= 3600) {
    const hours = Math.floor(s / 3600)
    const minutes = Math.floor((s % 3600) / 60)
    return `${sign}${hours}:${String(minutes).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  }
  return `${sign}${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** Reference affichee sur scene : "Jean 3:10-11 · LSG · 2/4" -> "Jean 3:10-11". */
export function stageReference(reference: string): string {
  return reference.split(/\s*(?:·|Â·)\s*/)[0]?.trim() ?? reference.trim()
}
