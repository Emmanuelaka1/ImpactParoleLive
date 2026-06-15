/**
 * Décompose une liste de versets : "17-19" → [17,18,19], "16;18;20" → [16,18,20],
 * "16-18;20" → [16,17,18,20]. Séparateurs `;` ou `,`, plages avec `-` ou `–`.
 * Résultat trié, dédupliqué, plage bornée à 300 versets.
 */
export function parseVerseSpec(spec: string): number[] {
  const out: number[] = []
  for (const part of spec.split(/[;,]/)) {
    const p = part.trim()
    if (!p) continue
    const r = p.match(/^(\d+)\s*[-–]\s*(\d+)$/)
    if (r) {
      let a = Number(r[1])
      let b = Number(r[2])
      if (a > b) [a, b] = [b, a]
      for (let v = a; v <= b && v - a < 300; v++) out.push(v)
    } else if (/^\d+$/.test(p)) {
      out.push(Number(p))
    }
  }
  return [...new Set(out)].sort((a, b) => a - b)
}
