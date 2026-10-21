import type {
  ChurchBrand,
  ChurchBrandDisplayMode,
  ChurchBrandPosition,
  ChurchBrandSize,
  MediaItem,
  ProjectedChurchBrand,
  ProjectionPayload,
  ReferenceStyle
} from './types'
import { effectiveReferencePosition } from './referenceStyle'
import { enumValues as values, isPlainRecord as isRecord, pickValue as pick, sameFlatRecord } from './styleValues'

/**
 * Identité de l'église (nom et logo) sur la projection assemblée : valeurs permises, valeur par
 * défaut et normalisation, partagées par le main (réglages SQLite, relais aux sorties) et le
 * renderer (maquette, sorties, régie), comme le style de la référence biblique.
 */

export const CHURCH_BRAND_DISPLAYS = values<ChurchBrandDisplayMode>({ both: true, name: true, logo: true, hidden: true })
export const CHURCH_BRAND_POSITIONS = values<ChurchBrandPosition>({
  'bottom-right': true, 'bottom-left': true, 'top-right': true, 'top-left': true
})
export const CHURCH_BRAND_SIZES = values<ChurchBrandSize>({ small: true, medium: true, large: true })

/** Longueur maximale du nom, une fois les espaces rognés. */
export const CHURCH_NAME_MAX_LENGTH = 80

/** Médias proposés comme logo : images et logos de la médiathèque (jamais une vidéo). */
export const CHURCH_LOGO_MEDIA_TYPES: readonly MediaItem['type'][] = Object.freeze(['image', 'logo'])

/**
 * Rien de renseigné : la projection reste telle qu'avant (aucune identité affichée). « Logo et
 * nom » montre ce qui est renseigné, en bas à droite comme l'ancien libellé « Église ».
 */
export const DEFAULT_CHURCH_BRAND: Readonly<ChurchBrand> = Object.freeze({
  name: '',
  logoMediaId: null,
  display: 'both',
  position: 'bottom-right',
  size: 'medium',
  showOnHome: false
})

/** Nom sur une ligne : sauts de ligne et tabulations deviennent des espaces, bords rognés, 80 caractères au plus. */
export function normalizeChurchName(value: unknown): string {
  if (typeof value !== 'string') return ''
  const line = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  return line.slice(0, CHURCH_NAME_MAX_LENGTH).trimEnd()
}

/** Identifiant de média : entier strictement positif, sinon null. */
function mediaIdOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null
}

/**
 * Identité lisible quelle que soit l'entrée (réglage relu, JSON endommagé, version ultérieure) :
 * chaque champ inconnu reprend la valeur par défaut. Toujours une copie détachée.
 */
export function normalizeChurchBrand(value: unknown): ChurchBrand {
  const input = isRecord(value) ? value : {}
  return {
    name: normalizeChurchName(input.name),
    logoMediaId: mediaIdOrNull(input.logoMediaId),
    display: pick(CHURCH_BRAND_DISPLAYS, input.display, DEFAULT_CHURCH_BRAND.display),
    position: pick(CHURCH_BRAND_POSITIONS, input.position, DEFAULT_CHURCH_BRAND.position),
    size: pick(CHURCH_BRAND_SIZES, input.size, DEFAULT_CHURCH_BRAND.size),
    showOnHome: typeof input.showOnHome === 'boolean' ? input.showOnHome : DEFAULT_CHURCH_BRAND.showOnHome
  }
}

/**
 * Identité relayée aux sorties, normalisée : la source du logo n'est gardée que si un logo est
 * choisi et qu'elle est un texte non vide.
 */
export function normalizeProjectedChurchBrand(value: unknown): ProjectedChurchBrand {
  const brand: ProjectedChurchBrand = normalizeChurchBrand(value)
  const logoSrc = isRecord(value) ? value.logoSrc : undefined
  if (brand.logoMediaId !== null && typeof logoSrc === 'string' && logoSrc.trim()) brand.logoSrc = logoSrc
  return brand
}

/** Même rendu : comparaison champ par champ de deux identités normalisées (source du logo comprise). */
export function sameChurchBrand(a: ChurchBrand | ProjectedChurchBrand, b: ChurchBrand | ProjectedChurchBrand): boolean {
  return sameFlatRecord(a, b)
}

/** Média utilisable comme logo : image ou logo de la médiathèque. */
export function isChurchLogoCandidate(item: MediaItem): boolean {
  return CHURCH_LOGO_MEDIA_TYPES.includes(item.type)
}

/** Média du logo choisi, s'il existe encore dans la médiathèque et peut servir de logo. */
export function findChurchLogo(media: readonly MediaItem[], logoMediaId: number | null): MediaItem | undefined {
  return logoMediaId === null ? undefined : media.find((item) => item.id === logoMediaId && isChurchLogoCandidate(item))
}

/**
 * Identité à relayer aux sorties : source affichable du logo résolue dans la médiathèque. Un
 * média supprimé, introuvable, vidéo ou sans fichier lisible ne donne pas de logo (sans erreur).
 */
export function projectChurchBrand(brand: unknown, media: readonly MediaItem[]): ProjectedChurchBrand {
  const projected: ProjectedChurchBrand = normalizeChurchBrand(brand)
  const src = findChurchLogo(media, projected.logoMediaId)?.src
  if (src) projected.logoSrc = src
  return projected
}

/** Parties réellement affichées selon le mode choisi et ce qui est renseigné. */
export function churchBrandParts(brand: Pick<ProjectedChurchBrand, 'display' | 'name' | 'logoSrc'>): { logo: boolean; name: boolean } {
  const logo = !!brand.logoSrc && (brand.display === 'both' || brand.display === 'logo')
  const name = !!brand.name && (brand.display === 'both' || brand.display === 'name')
  return { logo, name }
}

/** Écran de la projection assemblée : un contenu projeté, ou l'accueil par défaut (« Bienvenue »). */
export type ChurchBrandScreen = ProjectionPayload['kind'] | 'welcome'

/**
 * Écrans qui portent l'identité : tous les contenus, l'accueil par défaut et l'effacement, mais
 * jamais l'écran noir, l'écran vide ni le partage d'une fenêtre ; l'écran d'accueil (H) seulement
 * sur demande.
 */
export function churchBrandShownOn(screen: ChurchBrandScreen, showOnHome: boolean): boolean {
  if (screen === 'black' || screen === 'blank' || screen === 'liveCapture') return false
  return screen !== 'home' || showOnHome
}

const OPPOSITE_CORNER: Readonly<Record<ChurchBrandPosition, ChurchBrandPosition>> = Object.freeze({
  'bottom-right': 'top-right',
  'bottom-left': 'top-left',
  'top-right': 'bottom-right',
  'top-left': 'bottom-left'
})

/** Bord (haut ou bas) d'une place de l'identité ou de la référence ; aucun pour « sous le verset ». */
function edgeOf(position: string): 'top' | 'bottom' | null {
  return position.startsWith('top') ? 'top' : position.startsWith('bottom') ? 'bottom' : null
}

/**
 * Coin réellement occupé : la référence biblique (verset projeté) garde sa place. Si elle occupe
 * le même bord (même coin, centre, coin opposé d'une référence longue, ou bandeau en bas), l'identité
 * passe au coin vertical opposé, du même côté : jusqu'à 44 % de la largeur, elle croiserait sinon une
 * référence centrée ou longue.
 */
export function churchBrandPlacement(
  position: ChurchBrandPosition,
  reference?: Pick<ReferenceStyle, 'preset' | 'position'> | null
): ChurchBrandPosition {
  if (!reference) return position
  return edgeOf(effectiveReferencePosition(reference)) === edgeOf(position) ? OPPOSITE_CORNER[position] : position
}

/**
 * Encombrement de l'identité réellement affichée sur un écran (coin, taille, logo) ; vide quand elle
 * n'y est pas. Le texte ajusté (verset, chant, texte libre) lui réserve son bord : une autre valeur
 * relance l'ajustement.
 */
export function churchBrandLayout(
  brand: ProjectedChurchBrand,
  screen: ChurchBrandScreen,
  reference?: Pick<ReferenceStyle, 'preset' | 'position'> | null
): string {
  const parts = churchBrandParts(brand)
  if (!churchBrandShownOn(screen, brand.showOnHome) || (!parts.logo && !parts.name)) return ''
  return `${churchBrandPlacement(brand.position, reference)}:${brand.size}:${parts.logo ? 'logo' : 'name'}`
}
