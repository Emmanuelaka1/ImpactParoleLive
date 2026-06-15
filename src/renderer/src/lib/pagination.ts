import type { VerseLine } from '@shared/types'
import { refRange } from './verses'

/**
 * Découpe un passage en pages. `perPage` = nombre fixe de versets par page, ou `'auto'`
 * (pages tenant dans un budget de caractères, sans couper un verset).
 */
export function paginate(verses: VerseLine[], perPage: number | 'auto'): VerseLine[][] {
  if (typeof perPage === 'number' && perPage > 0) {
    const pages: VerseLine[][] = []
    for (let i = 0; i < verses.length; i += perPage) pages.push(verses.slice(i, i + perPage))
    return pages
  }
  const budget = 340
  const pages: VerseLine[][] = []
  let cur: VerseLine[] = []
  let len = 0
  for (const v of verses) {
    const vlen = v.text.length + 4
    if (cur.length && len + vlen > budget) {
      pages.push(cur)
      cur = []
      len = 0
    }
    cur.push(v)
    len += vlen
  }
  if (cur.length) pages.push(cur)
  return pages
}

/** Référence d'une page : remplace la plage globale par celle de la page, + « i/n ». */
export function pageReference(fullRef: string, pageVerses: VerseLine[], idx: number, total: number): string {
  const m = fullRef.match(/^(.*?:)(.*?)( · .*)$/)
  const range = refRange(pageVerses.map((v) => v.n))
  const base = m ? `${m[1]}${range}${m[3]}` : fullRef
  return total > 1 ? `${base} · ${idx + 1}/${total}` : base
}
