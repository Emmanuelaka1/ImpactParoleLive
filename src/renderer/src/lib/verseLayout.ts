import type { ProjectionPayload } from '@shared/types'

/** Ce qu'il faut d'un contenu pour décider de la mise en page de ses versets. */
export type VerseLayoutSource = { kind: ProjectionPayload['kind']; verseLineBreak?: boolean }

/**
 * « Un verset par ligne » réellement appliqué : le réglage figé dans le payload à l'envoi
 * l'emporte (ce que la salle et l'écran pasteur affichent), sinon le réglage courant.
 */
export function verseLineBreakOf(source: VerseLayoutSource | null | undefined, fallbackLineBreak: boolean): boolean {
  return source?.kind === 'verse' ? source.verseLineBreak ?? fallbackLineBreak : fallbackLineBreak
}

/**
 * Classe de mise en page posée sur le cadre d'un verset (sorties et moniteurs de la régie) :
 * ` verse-lines` ou ` verse-inline`, et rien pour un autre contenu.
 */
export function verseLayoutClass(source: VerseLayoutSource | null | undefined, fallbackLineBreak: boolean): string {
  if (source?.kind !== 'verse') return ''
  return verseLineBreakOf(source, fallbackLineBreak) ? ' verse-lines' : ' verse-inline'
}
