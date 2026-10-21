import type {
  ChurchBrand,
  ChurchBrandDisplayMode,
  ChurchBrandPosition,
  ChurchBrandSize,
  MediaItem,
  MonthTheme,
  MonthThemeDisplay,
  MonthThemeHomeMode,
  ProjectedChurchBrand,
  ProjectionPayload,
  ReferenceStyle
} from './types'
import { effectiveReferencePosition } from './referenceStyle'
import { enumValues as values, isPlainRecord as isRecord, pickValue as pick, sameFlatRecord } from './styleValues'

/**
 * Identité de l'église (nom, logo et thème du mois) sur la projection assemblée : valeurs permises,
 * valeur par défaut et normalisation, partagées par le main (réglages SQLite, relais aux sorties) et
 * le renderer (maquette, sorties, régie), comme le style de la référence biblique.
 */

export const CHURCH_BRAND_DISPLAYS = values<ChurchBrandDisplayMode>({ both: true, name: true, logo: true, hidden: true })
export const CHURCH_BRAND_POSITIONS = values<ChurchBrandPosition>({
  'bottom-right': true, 'bottom-left': true, 'top-right': true, 'top-left': true
})
export const CHURCH_BRAND_SIZES = values<ChurchBrandSize>({ small: true, medium: true, large: true })
export const MONTH_THEME_DISPLAYS = values<MonthThemeDisplay>({ shown: true, hidden: true })
export const MONTH_THEME_HOME_MODES = values<MonthThemeHomeMode>({ hidden: true, corner: true, featured: true })

/** Longueur maximale du nom, une fois les espaces rognés. */
export const CHURCH_NAME_MAX_LENGTH = 80
/** Longueur maximale du titre du thème relayé aux sorties (texte alternatif de l'image). */
export const MONTH_THEME_TITLE_MAX_LENGTH = 200

/** Médias proposés comme logo ou thème du mois : images et logos de la médiathèque (jamais une vidéo). */
export const CHURCH_LOGO_MEDIA_TYPES: readonly MediaItem['type'][] = Object.freeze(['image', 'logo'])

/**
 * Thème du mois : aucune image choisie, donc rien d'affiché. Une image choisie s'affiche aussitôt,
 * en haut à droite (le logo garde le bas à droite), jamais sur l'écran d'accueil sauf demande.
 */
export const DEFAULT_MONTH_THEME: Readonly<MonthTheme> = Object.freeze({
  mediaId: null,
  display: 'shown',
  position: 'top-right',
  size: 'medium',
  home: 'hidden'
})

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
  showOnHome: false,
  monthTheme: DEFAULT_MONTH_THEME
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

/** Thème du mois lisible quelle que soit l'entrée ; chaque champ inconnu reprend la valeur par défaut. */
export function normalizeMonthTheme(value: unknown): MonthTheme {
  const input = isRecord(value) ? value : {}
  return {
    mediaId: mediaIdOrNull(input.mediaId),
    display: pick(MONTH_THEME_DISPLAYS, input.display, DEFAULT_MONTH_THEME.display),
    position: pick(CHURCH_BRAND_POSITIONS, input.position, DEFAULT_MONTH_THEME.position),
    size: pick(CHURCH_BRAND_SIZES, input.size, DEFAULT_MONTH_THEME.size),
    home: pick(MONTH_THEME_HOME_MODES, input.home, DEFAULT_MONTH_THEME.home)
  }
}

/**
 * Identité lisible quelle que soit l'entrée (réglage relu, JSON endommagé, version ultérieure) :
 * chaque champ inconnu reprend la valeur par défaut ; une identité enregistrée avant le thème du
 * mois reçoit le thème par défaut. Toujours une copie détachée.
 */
export function normalizeChurchBrand(value: unknown): ChurchBrand {
  const input = isRecord(value) ? value : {}
  return {
    name: normalizeChurchName(input.name),
    logoMediaId: mediaIdOrNull(input.logoMediaId),
    display: pick(CHURCH_BRAND_DISPLAYS, input.display, DEFAULT_CHURCH_BRAND.display),
    position: pick(CHURCH_BRAND_POSITIONS, input.position, DEFAULT_CHURCH_BRAND.position),
    size: pick(CHURCH_BRAND_SIZES, input.size, DEFAULT_CHURCH_BRAND.size),
    showOnHome: typeof input.showOnHome === 'boolean' ? input.showOnHome : DEFAULT_CHURCH_BRAND.showOnHome,
    monthTheme: normalizeMonthTheme(input.monthTheme)
  }
}

/** Texte non vide, sinon absent. */
const filledText = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value : undefined)

/**
 * Identité relayée aux sorties, normalisée : la source du logo (et celle du thème, avec son titre)
 * n'est gardée que si l'image est choisie et qu'elle est un texte non vide.
 */
export function normalizeProjectedChurchBrand(value: unknown): ProjectedChurchBrand {
  const brand: ProjectedChurchBrand = normalizeChurchBrand(value)
  const input = isRecord(value) ? value : {}
  const logoSrc = filledText(input.logoSrc)
  if (brand.logoMediaId !== null && logoSrc) brand.logoSrc = logoSrc
  const themeSrc = filledText(input.monthThemeSrc)
  if (brand.monthTheme.mediaId !== null && themeSrc) {
    brand.monthThemeSrc = themeSrc
    const title = filledText(input.monthThemeTitle)
    if (title) brand.monthThemeTitle = title.slice(0, MONTH_THEME_TITLE_MAX_LENGTH)
  }
  return brand
}

/** Même rendu : comparaison champ par champ de deux identités normalisées (sources et thème compris). */
export function sameChurchBrand(a: ChurchBrand | ProjectedChurchBrand, b: ChurchBrand | ProjectedChurchBrand): boolean {
  const { monthTheme: themeA, ...restA } = a
  const { monthTheme: themeB, ...restB } = b
  return sameFlatRecord(restA, restB) && sameFlatRecord(themeA, themeB)
}

/** Média utilisable comme logo ou thème du mois : image ou logo de la médiathèque. */
export function isChurchLogoCandidate(item: MediaItem): boolean {
  return CHURCH_LOGO_MEDIA_TYPES.includes(item.type)
}

/** Média choisi (logo ou thème du mois), s'il existe encore dans la médiathèque et peut servir d'image. */
export function findChurchLogo(media: readonly MediaItem[], mediaId: number | null): MediaItem | undefined {
  return mediaId === null ? undefined : media.find((item) => item.id === mediaId && isChurchLogoCandidate(item))
}

/**
 * Identité à relayer aux sorties : sources affichables du logo et du thème résolues dans la
 * médiathèque. Un média supprimé, introuvable, vidéo ou sans fichier lisible ne donne pas d'image
 * (sans erreur).
 */
export function projectChurchBrand(brand: unknown, media: readonly MediaItem[]): ProjectedChurchBrand {
  const projected: ProjectedChurchBrand = normalizeChurchBrand(brand)
  const src = findChurchLogo(media, projected.logoMediaId)?.src
  if (src) projected.logoSrc = src
  const theme = findChurchLogo(media, projected.monthTheme.mediaId)
  if (theme?.src) {
    projected.monthThemeSrc = theme.src
    const title = theme.title.trim()
    if (title) projected.monthThemeTitle = title.slice(0, MONTH_THEME_TITLE_MAX_LENGTH)
  }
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

/** Écrans sans aucune identité : l'écran noir, l'écran vide et le partage d'une fenêtre. */
const isBareScreen = (screen: ChurchBrandScreen): boolean => screen === 'black' || screen === 'blank' || screen === 'liveCapture'

/**
 * Écrans qui portent l'identité : tous les contenus, l'accueil par défaut et l'effacement, mais
 * jamais l'écran noir, l'écran vide ni le partage d'une fenêtre ; l'écran d'accueil (H) seulement
 * sur demande.
 */
export function churchBrandShownOn(screen: ChurchBrandScreen, showOnHome: boolean): boolean {
  if (isBareScreen(screen)) return false
  return screen !== 'home' || showOnHome
}

/**
 * Place du thème du mois sur un écran : aucune sans image (ou masqué) et sur les écrans sans
 * identité ; sur les écrans d'accueil (l'accueil H, et « Bienvenue » au lancement comme après un
 * effacement, qui l'affiche à l'identique), celle choisie pour l'accueil ; ailleurs, son coin.
 */
export function monthThemeMode(
  brand: Pick<ProjectedChurchBrand, 'monthTheme' | 'monthThemeSrc'>,
  screen: ChurchBrandScreen
): MonthThemeHomeMode {
  if (!brand.monthThemeSrc || brand.monthTheme.display === 'hidden' || isBareScreen(screen)) return 'hidden'
  return screen === 'home' || screen === 'welcome' || screen === 'clear' ? brand.monthTheme.home : 'corner'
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
 * Coin réellement occupé (logo et nom, ou thème du mois) : la référence biblique (verset projeté)
 * garde sa place. Si elle occupe le même bord (même coin, centre, coin opposé d'une référence
 * longue, ou bandeau en bas), l'image passe au coin vertical opposé, du même côté : jusqu'à 44 % de
 * la largeur, elle croiserait sinon une référence centrée ou longue.
 */
export function churchBrandPlacement(
  position: ChurchBrandPosition,
  reference?: Pick<ReferenceStyle, 'preset' | 'position'> | null
): ChurchBrandPosition {
  if (!reference) return position
  return edgeOf(effectiveReferencePosition(reference)) === edgeOf(position) ? OPPOSITE_CORNER[position] : position
}

/** Logo et/ou nom réellement affichés : coin occupé, taille et parties. */
export interface ChurchBrandMarkPlace {
  position: ChurchBrandPosition
  size: ChurchBrandSize
  logo: boolean
  name: boolean
}

/**
 * Thème du mois réellement affiché : dans un coin (`stacked` : empilé côté centre de l'écran sur le
 * logo et nom du même coin), ou grand et centré sur l'écran d'accueil.
 */
export type MonthThemePlace =
  | { mode: 'corner'; position: ChurchBrandPosition; size: ChurchBrandSize; stacked: boolean }
  | { mode: 'featured' }

/**
 * Seul moteur de placement des deux images de l'identité sur un écran : chacune change de bord
 * face à la référence biblique, indépendamment de l'autre ; tombées dans le même coin, elles
 * s'empilent (le thème du côté du centre de l'écran : au-dessus du logo en bas, en dessous en
 * haut) au lieu de se chevaucher. null : rien à afficher.
 */
export function churchBrandMarks(
  brand: ProjectedChurchBrand,
  screen: ChurchBrandScreen,
  reference?: Pick<ReferenceStyle, 'preset' | 'position'> | null
): { brand: ChurchBrandMarkPlace | null; theme: MonthThemePlace | null } {
  const parts = churchBrandParts(brand)
  const mark = churchBrandShownOn(screen, brand.showOnHome) && (parts.logo || parts.name)
    ? { position: churchBrandPlacement(brand.position, reference), size: brand.size, ...parts }
    : null
  const mode = monthThemeMode(brand, screen)
  if (mode === 'hidden') return { brand: mark, theme: null }
  if (mode === 'featured') return { brand: mark, theme: { mode } }
  const position = churchBrandPlacement(brand.monthTheme.position, reference)
  return { brand: mark, theme: { mode, position, size: brand.monthTheme.size, stacked: mark?.position === position } }
}

/**
 * Encombrement de l'identité réellement affichée sur un écran (coins, tailles, logo, thème empilé) ;
 * vide quand rien n'y est. Le texte ajusté (verset, chant, texte libre) réserve leur bord à ces
 * images : une autre valeur relance l'ajustement.
 */
export function churchBrandLayout(
  brand: ProjectedChurchBrand,
  screen: ChurchBrandScreen,
  reference?: Pick<ReferenceStyle, 'preset' | 'position'> | null
): string {
  const { brand: mark, theme } = churchBrandMarks(brand, screen, reference)
  const brandKey = mark ? `${mark.position}:${mark.size}:${mark.logo ? 'logo' : 'name'}` : ''
  if (theme?.mode !== 'corner') return brandKey
  return `${brandKey}|theme:${theme.position}:${theme.size}${theme.stacked ? ':stacked' : ''}`
}

/**
 * Identité relayée sans un média supprimé de la médiathèque : son image (logo ou thème du mois)
 * disparaît, l'autre reste résolue telle quelle. Toujours une copie détachée.
 */
export function churchBrandWithoutMedia(brand: ProjectedChurchBrand, mediaId: number): ProjectedChurchBrand {
  const next: ProjectedChurchBrand = { ...brand, monthTheme: { ...brand.monthTheme } }
  if (next.logoMediaId === mediaId) {
    next.logoMediaId = null
    delete next.logoSrc
  }
  if (next.monthTheme.mediaId === mediaId) {
    next.monthTheme.mediaId = null
    delete next.monthThemeSrc
    delete next.monthThemeTitle
  }
  return next
}
