/** Formate une durée en secondes au format « MM:SS » (minutes paddées, négatifs ramenés à 0). */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
