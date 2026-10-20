import type { SongSection } from '@shared/types'

const normalizeMarks = (value: string): string => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

function sectionHeadingOf(line: string): string | null {
  const cleaned = line
    .trim()
    .replace(/^[\[{(]\s*/, '')
    .replace(/\s*[\]})]$/, '')
    .replace(/\s*[:：.-]\s*$/, '')
    .replace(/\s+/g, ' ')

  if (!cleaned || cleaned.length > 42) return null

  const match = cleaned.match(/^(.+?)(?:\s+(\d+))?$/)
  if (!match) return null

  const base = normalizeMarks(match[1].toLowerCase()).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  const num = match[2] ? ` ${match[2]}` : ''

  if (base === 'strophe') return `Strophe${num}`
  if (base === 'couplet' || base === 'verse' || base === 'verset') return `Couplet${num}`
  if (base === 'refrain' || base === 'chorus') return `Refrain${num}`
  if (base === 'pont' || base === 'bridge') return `Pont${num}`
  if (base === 'pre refrain' || base === 'prechorus') return `Pré-refrain${num}`
  if (base === 'intro') return `Intro${num}`
  if (base === 'outro') return `Outro${num}`
  if (base === 'final' || base === 'fin' || base === 'ending') return `Final${num}`
  if (base === 'tag' || base === 'coda') return `Tag${num}`
  return null
}

const sectionTypeAt = (type: string, order: number): string =>
  !type.trim() || /^strophe\s+\d+$/i.test(type.trim()) ? `Strophe ${order}` : type

/** Sépare les paragraphes déjà enregistrés sans interpréter les paroles comme des titres. */
export function splitSongSections(sections: SongSection[]): SongSection[] {
  const result: SongSection[] = []
  for (const section of sections) {
    const paragraphs = section.lyrics.replace(/\r\n?/g, '\n')
      .split(/\n(?:[^\S\n]*\n)+/)
      .map((paragraph) => paragraph.split('\n').map((line) => line.trimEnd()).join('\n').trim())
      .filter(Boolean)
    // Une section vide ajoutée manuellement reste disponible dans l'éditeur.
    for (const [index, lyrics] of (paragraphs.length ? paragraphs : ['']).entries()) {
      const order = result.length + 1
      result.push({ type: sectionTypeAt(index === 0 ? section.type : '', order), order, lyrics })
    }
  }
  return result
}

const headingKey = (line: string): string => line.trim().replace(/\s+/g, ' ')

/**
 * `knownHeadings` : noms de section libres déjà présents dans le chant (« Solo », « Refrain final »…).
 * Ils ne sont reconnus comme titres qu'en tête de paragraphe, là où `sectionsToStructuredSongText` les écrit.
 */
export function parseStructuredSongText(text: string, knownHeadings: Iterable<string> = []): SongSection[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const known = new Set([...knownHeadings].map(headingKey).filter(Boolean))
  const sections: SongSection[] = []
  let type = ''
  let lyrics: string[] = []
  let paragraphStart = true

  const pushCurrent = (): void => {
    if (lyrics.length === 0) return
    const order = sections.length + 1
    sections.push({
      type: sectionTypeAt(type, order),
      order,
      lyrics: lyrics.join('\n').trim()
    })
    type = ''
    lyrics = []
  }

  for (const rawLine of lines) {
    if (!rawLine.trim()) {
      // Un blanc termine les paroles, mais laisse un titre seul attaché au bloc à venir.
      pushCurrent()
      paragraphStart = true
      continue
    }
    const atParagraphStart = paragraphStart
    paragraphStart = false
    const heading = sectionHeadingOf(rawLine) ?? (atParagraphStart && known.has(headingKey(rawLine)) ? headingKey(rawLine) : null)
    if (heading) {
      pushCurrent()
      type = heading
      continue
    }

    lyrics.push(rawLine.trimEnd())
  }

  pushCurrent()
  return sections
}

export function sectionsToStructuredSongText(sections: SongSection[]): string {
  return sections
    .map((section) => `${section.type || 'Strophe'}\n${section.lyrics ?? ''}`.trimEnd())
    .join('\n\n')
}
