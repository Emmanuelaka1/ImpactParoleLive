/** Formate une durée en secondes au format « MM:SS » ; un temps négatif (dépassement) donne « -MM:SS ». */
export function formatDuration(seconds: number): string {
  const s = Math.floor(Math.abs(seconds))
  return `${seconds < 0 ? '-' : ''}${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
