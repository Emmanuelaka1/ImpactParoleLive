import type { ProjectionPayload, VerseResult } from '@shared/types'
import type { Slide } from '@/operator/stage'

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

type VerseIdentity = Pick<VerseResult, 'reference' | 'versionCode'>

/** Titre projeté d'un verset : « Jean 3:16 · LSG ». */
export const verseTitle = (verse: VerseIdentity): string => `${verse.reference} · ${verse.versionCode}`

/** Libellé de déroulé d'un verset : « Jean 3:16 (LSG) ». */
export const verseLabel = (verse: VerseIdentity): string => `${verse.reference} (${verse.versionCode})`

/** Contenu prêt à prévisualiser, projeter ou ajouter au déroulé. */
export interface VerseSelection {
  slide: Slide
  payload: ProjectionPayload
  label: string
}

/** Verset seul : texte brut, sans badge numéroté. */
export function singleVerseSelection(verse: VerseIdentity & Pick<VerseResult, 'text'>): VerseSelection {
  const title = verseTitle(verse)
  return {
    slide: { title, text: verse.text },
    payload: { kind: 'verse', text: verse.text, reference: title },
    label: verseLabel(verse)
  }
}

/**
 * Versets d'un même chapitre (« Jean 3:16-18 · LSG »), un par ligne avec badge numéroté.
 * Le texte à plat garde les numéros en chiffres normaux (« 16 Car Dieu… »), comme la
 * pagination d'App : retour pasteur, synthèse vocale et déroulé reçoivent le même texte,
 * que la sélection vienne de la recherche ou du navigateur.
 */
export function buildVerseSelection(list: VerseResult[]): VerseSelection | null {
  if (!list.length) return null
  const sorted = [...list].sort((a, b) => a.verse - b.verse)
  const { book, chapter, versionCode } = sorted[0]
  const passage = `${book} ${chapter}:${refRange(sorted.map((v) => v.verse))}`
  const reference = `${passage} · ${versionCode}`
  const verses = sorted.map((v) => ({ n: v.verse, text: v.text }))
  const text = verses.map((v) => `${v.n} ${v.text}`).join(' ')
  return {
    slide: { title: reference, text, verses },
    payload: { kind: 'verse', text, reference, verses },
    label: `${passage} (${versionCode})`
  }
}
