export interface BibleVersion {
  id: number
  code: string
  name: string
  language: string
}

export interface VerseResult {
  reference: string      // "Jean 3:16"
  versionCode: string    // "LSG"
  text: string
  book: string
  chapter: number
  verse: number
  /** Score de pertinence 0-100 pour les resultats de recherche par reference/mots-cles. */
  score?: number
}

/** Un verset numéroté, pour la projection groupée (un verset par ligne + badge). */
export interface VerseLine {
  n: number
  text: string
}

/** Texte d'un verset dans une version donnée (comparaison de versions, §5.4). */
export interface VerseVersionText {
  versionCode: string
  language: string
  text: string
}

/** Un verset comparé à travers plusieurs versions. */
export interface VerseComparison {
  reference: string
  rows: VerseVersionText[]
}

/** Livre d'une version, pour le navigateur (grille colorée par section). */
export interface BibleBook {
  id: number
  osis: string
  name: string
  chapters: number
  /** Section pour la couleur : pentateuque · historiques · poetiques · prophetes · evangiles · actes · epitres · apocalypse */
  group: string
}

export interface DisplayInfo {
  id: number
  label: string          // "Moniteur 1"
  width: number
  height: number
  primary: boolean
}

export interface Song {
  id: number
  title: string
  author: string | null
  language: string | null
  ccli: string | null
}

/** Recueil de chants (collection). */
export interface SongCollection {
  id: number
  name: string
  count: number
}

export interface SongSection {
  type: string // couplet, refrain, pont…
  order: number
  lyrics: string
}

export interface SongDetail extends Song {
  sections: SongSection[]
}

export interface MediaItem {
  id: number
  type: 'image' | 'video' | 'logo'
  title: string
  category: string
  color: string // couleur de repli si pas de visuel
  src?: string // URL du fichier (protocole media://) pour l'aperçu réel
  poster?: string // image d'aperçu (vidéos)
  tags?: string[] // mots-clés libres (§9.1)
  usageRights?: string // droits d'utilisation / licence (§9.1)
}

/** Champs modifiables d'un média (catégorie, tags, droits). */
export interface MediaPatch {
  category?: string
  tags?: string[]
  usageRights?: string
}

export interface DerouleItem {
  id: number
  order: number
  type: 'verse' | 'song' | 'image' | 'video' | 'announcement' | 'timer' | 'black'
  label: string
  duration?: string
  /** Contenu projetable exact (ex. passage biblique) pour rejouer l'élément depuis le déroulé. */
  payload?: ProjectionPayload
  /** Fond d'image/vidéo + voile propre à cet élément (surcharge le fond global, §15.1). */
  background?: ProjectionBackground
}

export interface CurrentService {
  title: string
  date: string
}

export interface ActionResult {
  ok: boolean
  message: string
}

export type VisualRatio = '16:9' | '9:16' | '1:1'

export interface AiStatus {
  configured: boolean
  imageModel: string
  transcriptionModel: string
}

export interface AiImageRequest {
  prompt: string
  style: string
  ratio: VisualRatio
  quality?: 'low' | 'medium' | 'high'
}

export interface AiImageResult {
  src: string
  prompt: string
  style: string
  ratio: VisualRatio
  model: string
  mediaId?: number
}

export interface AiTranscriptionRequest {
  audioBase64: string
  mimeType: string
  prompt?: string
}

export interface AiTranscriptionResult {
  text: string
  model: string
}

export interface AppSettingsView {
  appLanguage: string
  bibleLanguage: string
  defaultVersion: string
  visibleBibleVersionCodes?: string[]
  theme: string
  projectionScreen: string
  returnScreen: string | null
  mediaFolder: string
  defaultProjectionBackgroundId: number | null
  defaultProjectionScrim: number
  defaultHomeBackgroundId?: number | null
  defaultHomeScrim?: number
  defaultReturnBackgroundId: number | null
  defaultReturnScrim: number
  defaultReturnHomeBackgroundId?: number | null
  defaultReturnHomeScrim?: number
  verseLineBreak: boolean
}

/** Décompteur affiché sur l'écran de retour pasteur (§4.3). text vide = masquer. */
export interface ReturnTimer {
  text: string
  label?: string
  /** Niveau d'alerte : 'warn' = seuil atteint (jaune), 'over' = temps écoulé/dépassement (rouge). */
  alert?: 'warn' | 'over'
}

/** Fond d'image/vidéo + voile de lisibilité appliqués derrière le texte projeté (§15.1, REQ-DISP-001/002). */
export interface ProjectionBackground {
  src?: string // media:// d'une image/vidéo ; absent = pas de fond
  mediaType?: 'image' | 'video'
  scrim: number // opacité du voile sombre (0–1)
}

/** Commande de contrôle de la vidéo projetée (opérateur → fenêtre de projection). */
export interface VideoControl {
  action: 'toggle' | 'play' | 'pause' | 'stop' | 'mute' | 'volume' | 'loop' | 'seek'
  value?: number
}

export type ProjectionPayload =
  // emphasis = clés de position "<verset>:<index-mot>" (insensible à la pagination) ; emphasisColor = couleur du surlignage
  | { kind: 'verse'; text: string; reference: string; emphasis?: string[]; emphasisColor?: string; verses?: VerseLine[]; verseLineBreak?: boolean }
  | { kind: 'song'; text: string; title: string; emphasis?: string[]; emphasisColor?: string }
  | { kind: 'image'; label: string; color?: string; src?: string; mediaType?: 'image' | 'video'; poster?: string }
  | { kind: 'timer'; text: string; label?: string }
  | { kind: 'poll'; question: string; options: { label: string; pct: number; votes: number }[]; total: number }
  | { kind: 'text'; text: string }
  | { kind: 'home'; background?: ProjectionBackground }
  | { kind: 'black' }
  | { kind: 'blank' }
  | { kind: 'clear' }
