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

const hasLyrics = (lines: string[]): boolean => lines.some((line) => line.trim().length > 0)

export function parseStructuredSongText(text: string): SongSection[] {
  const sections: SongSection[] = []
  let current: { type: string; lines: string[] } | null = null

  const pushCurrent = (): void => {
    if (!current) return
    if (!current.type.trim() && !hasLyrics(current.lines)) return
    sections.push({
      type: current.type.trim() || `Strophe ${sections.length + 1}`,
      order: sections.length + 1,
      lyrics: current.lines.join('\n').trim()
    })
  }

  for (const rawLine of text.replace(/\r\n?/g, '\n').split('\n')) {
    const heading = sectionHeadingOf(rawLine)
    if (heading) {
      pushCurrent()
      current = { type: heading, lines: [] }
      continue
    }

    if (!current) current = { type: 'Strophe 1', lines: [] }
    current.lines.push(rawLine.replace(/[ \t]+$/g, ''))
  }

  pushCurrent()
  return sections
}

export function sectionsToStructuredSongText(sections: SongSection[]): string {
  return sections
    .map((section) => `${section.type || 'Strophe'}\n${section.lyrics ?? ''}`.trimEnd())
    .join('\n\n')
}
