import type { SongNavItem, SongNavigator } from '@/operator/stage'

/** Une page d'affichage, sans modification de la strophe enregistrée. */
export interface SongPage extends SongNavItem {
  source: SongNavItem
  sourceIndex: number
  pageIndex: number
  pageCount: number
  /** Correspondance entre les indices de split(/(\s+)/) de la page et de la source. */
  tokenIndices: number[]
}

interface TextSpan { start: number; end: number }

const LINES_PER_PAGE = 6
const CHARACTERS_PER_LINE = 44
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/**
 * Estime les renvois visuels d'une ligne. Les coupes restent entre les mots,
 * sauf lorsqu'un mot seul dépasse la largeur : on préserve alors ses graphèmes.
 * Les séparateurs restent dans les sous-chaînes, sans perte de paroles.
 */
function wrapLine(text: string, start: number, end: number): TextSpan[] {
  const line = text.slice(start, end)
  const newline = line.match(/(?:\r\n|\r|\n)$/)?.[0] ?? ''
  const content = line.slice(0, line.length - newline.length)
  const segments = Array.from(graphemes.segment(content))
  if (!segments.length) return [{ start, end }]

  const rows: TextSpan[] = []
  let first = 0
  while (first < segments.length) {
    let next = Math.min(first + CHARACTERS_PER_LINE, segments.length)
    if (next < segments.length) {
      // Le prochain mot entier passe sur la ligne suivante quand c'est possible.
      for (let i = next - 1; i > first; i--) {
        if (/^\s+$/.test(segments[i].segment)) {
          next = i + 1
          break
        }
      }
      // Un espace n'occupe pas à lui seul le début de la ligne suivante.
      while (next < segments.length && /^\s+$/.test(segments[next].segment)) next++
    }
    rows.push({
      start: start + segments[first].index,
      end: next === segments.length ? end : start + segments[next].index
    })
    first = next
  }
  return rows
}

function pageSpans(text: string): TextSpan[] {
  if (!text.trim()) return [{ start: 0, end: text.length }]

  const pages: TextSpan[] = []
  let pending: TextSpan | null = null
  let lineCount = 0
  const flush = (): void => {
    if (pending) pages.push(pending)
    pending = null
    lineCount = 0
  }
  const append = (rows: TextSpan[]): void => {
    if (!pending) pending = { start: rows[0].start, end: rows[rows.length - 1].end }
    else pending.end = rows[rows.length - 1].end
    lineCount += rows.length
  }

  for (const match of text.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)) {
    if (!match[0].length) continue
    const start = match.index
    const rows = wrapLine(text, start, start + match[0].length)
    if (rows.length <= LINES_PER_PAGE) {
      // Une ligne de paroles qui tient sur une page reste entière.
      if (lineCount + rows.length > LINES_PER_PAGE) flush()
      append(rows)
    } else {
      flush()
      for (let i = 0; i < rows.length; i += LINES_PER_PAGE) {
        append(rows.slice(i, i + LINES_PER_PAGE))
        if (lineCount === LINES_PER_PAGE) flush()
      }
    }
  }
  flush()
  return pages
}

/** Découpe une strophe en pages lisibles tout en gardant sa source et ses mots surlignés. */
export function paginateSongItem(source: SongNavItem, sourceIndex = 0): SongPage[] {
  const spans = pageSpans(source.text)
  const sourceTokens = source.text.split(/(\s+)/)
  const sourceEmphasis = new Set(source.emphasis)
  const tokenStarts: number[] = []
  let offset = 0
  for (const token of sourceTokens) {
    tokenStarts.push(offset)
    offset += token.length
  }
  let sourceTokenIndex = 0

  return spans.map((span, pageIndex) => {
    const text = source.text.slice(span.start, span.end)
    const tokens = text.split(/(\s+)/)
    const tokenIndices: number[] = []
    const emphasis: string[] = []
    let position = span.start
    for (const [localIndex, token] of tokens.entries()) {
      while (
        sourceTokenIndex < sourceTokens.length - 1
        && tokenStarts[sourceTokenIndex] + sourceTokens[sourceTokenIndex].length <= position
      ) sourceTokenIndex++
      // Sur une page unique, même les jetons vides gardent leur indice exact.
      const sourceIndexOfToken = spans.length === 1 ? localIndex : sourceTokenIndex
      tokenIndices.push(sourceIndexOfToken)
      if (token.trim() && sourceEmphasis.has(`0:${sourceIndexOfToken}`)) emphasis.push(`0:${localIndex}`)
      position += token.length
    }

    return {
      ...source,
      title: spans.length > 1 ? `${source.title} · ${pageIndex + 1}/${spans.length}` : source.title,
      text,
      emphasis: emphasis.length ? emphasis : undefined,
      source,
      sourceIndex,
      pageIndex,
      pageCount: spans.length,
      tokenIndices
    }
  })
}

/** Aplatit les pages d'un chant et place la sélection sur la première page de sa strophe. */
export function paginateSongNavigator(nav: SongNavigator): { items: SongPage[]; idx: number } {
  const items = nav.items.flatMap((item, index) => paginateSongItem(item, index))
  const selected = Number.isFinite(nav.idx) ? Math.max(0, Math.min(nav.items.length - 1, Math.trunc(nav.idx))) : 0
  return { items, idx: Math.max(0, items.findIndex((page) => page.sourceIndex === selected)) }
}
