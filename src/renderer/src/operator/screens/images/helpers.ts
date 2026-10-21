/** Constantes et fonctions pures du studio de visuels IA. */
import type { AiImageComposition, VisualRatio } from '@shared/types'
import type { Translator } from '@/lib/i18n'

export const RATIOS: VisualRatio[] = ['16:9', '9:16', '1:1']

/** Modèles de description : texte traduit (`visual.template.<id>.*`), style et format proposés. */
export const PROMPT_TEMPLATES = [
  { id: 'welcome', style: 'Lumineux', ratio: '16:9' },
  { id: 'sermon', style: 'Sobre', ratio: '16:9' },
  { id: 'announcement', style: 'Abstrait', ratio: '1:1' }
] as const

/** Réglages numériques de la composition (texte, recadrage, logo). */
export type NumberKey = keyof Pick<AiImageComposition,
  'fontSize' | 'textX' | 'textY' | 'cropX' | 'cropY' | 'zoom' | 'logoX' | 'logoY' | 'logoWidth' | 'logoOpacity'>

/** Brouillon remplacé par un modèle, restaurable. */
export interface PromptDraft {
  prompt: string
  style: string
  ratio: VisualRatio
}

export const styleKey = (style: string): string => `visual.style.${style}`

/** Libellé d'un style : traduit s'il est connu, sinon tel qu'il a été enregistré. */
export function styleLabel(t: Translator, style: string): string {
  return t(styleKey(style)) === styleKey(style) ? style : t(styleKey(style))
}

/** Détail lisible d'une erreur, sans l'enveloppe IPC d'Electron, borné à 2 000 caractères. */
export function errorDetail(reason: unknown): string {
  return (reason instanceof Error ? reason.message : String(reason))
    .replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '')
    .slice(0, 2000)
}
