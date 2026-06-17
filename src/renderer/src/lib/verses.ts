/** Reference lisible d'un ensemble de versets : [10,11,12,13,14,15,18] -> "10-15;18". */
export function refRange(verses: number[]): string {
  const sorted = [...new Set(verses)].sort((a, b) => a - b)
  if (sorted.length === 0) return ''

  const ranges: string[] = []
  let start = sorted[0]
  let end = sorted[0]

  for (let i = 1; i < sorted.length; i += 1) {
    const current = sorted[i]
    if (current === end + 1) {
      end = current
      continue
    }

    ranges.push(start === end ? String(start) : `${start}-${end}`)
    start = current
    end = current
  }

  ranges.push(start === end ? String(start) : `${start}-${end}`)
  return ranges.join(';')
}
