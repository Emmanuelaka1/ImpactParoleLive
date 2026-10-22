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

/**
 * Préparation des Bibles embarquées : au premier lancement (ou quand une version manque),
 * elles s'importent en tâche de fond pendant que la console est déjà utilisable.
 */
export interface BibleImportStatus {
  /** running : import en cours · done : rien (ou plus rien) à importer · error : import interrompu ou version en échec, repris au prochain lancement. */
  state: 'running' | 'done' | 'error'
  /** Versions traitées (importées, ignorées ou en échec) sur le nombre de versions à préparer. */
  done: number
  total: number
  /** Code de la version en cours d'import, null entre deux versions. */
  current: string | null
  /** Croissant à chaque changement : l'état le plus récent l'emporte (événement contre lecture initiale). */
  revision: number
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
  thumb?: string // vignette réduite pour la grille (fonds intégrés) ; src reste l'image pleine taille
  poster?: string // image d'aperçu (vidéos)
  posterStatus?: 'ready' | 'unavailable' // cache local ; absence = vignette à générer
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

export interface DerouleDocument extends CurrentService {
  id: number
  items: DerouleItem[]
}

export interface DerouleServiceSummary extends CurrentService {
  id: number
  itemCount: number
}

export interface DerouleTemplateSummary {
  id: number
  name: string
  itemCount: number
}

export interface DerouleLibrary {
  currentServiceId: number
  services: DerouleServiceSummary[]
  templates: DerouleTemplateSummary[]
}

/** Compte à rebours enregistré et réutilisable depuis la régie. */
export interface CountdownPreset {
  id: number
  name: string
  durationSeconds: number
  warningThresholdSeconds: number
  createdAt: string
  updatedAt: string
}

export interface CountdownPresetDraft {
  name: string
  durationSeconds: number
  warningThresholdSeconds: number
}

export interface ActionResult {
  ok: boolean
  message: string
  /** Boîte de dialogue fermée par l'utilisateur : rien à signaler comme une erreur. */
  canceled?: boolean
}

export type VisualRatio = '16:9' | '9:16' | '1:1'

export interface AiStatus {
  configured: boolean
  textModel: string
  imageModel: string
  transcriptionModel: string
  realtimeTranscriptionModel: string
}

export interface AiImageRequest {
  prompt: string
  style: string
  ratio: VisualRatio
  quality?: 'low' | 'medium' | 'high'
  count?: number
  inputs?: AiImageInput[]
  rightsConfirmed?: boolean
}

export interface AiImageInput { mediaId: number; role: 'style' | 'color' | 'base' }
export interface AiImageInputSnapshot { mediaId: number; role: 'style' | 'color' | 'base' | 'logo'; title: string; usageRights: string }
export interface AiImageComposition {
  text: string
  fontSize: number
  color: string
  textX: number
  textY: number
  logoMediaId?: number
  logoX: number
  logoY: number
  logoWidth: number
  logoOpacity: number
  cropX: number
  cropY: number
  zoom: number
}
export interface AiImageSaveRequest {
  pngDataUrl: string
  prompt: string
  style: string
  ratio: VisualRatio
  sourceId?: string
  composition?: AiImageComposition
  rightsConfirmed?: boolean
}

export interface AiImageResult {
  src: string
  prompt: string
  style: string
  ratio: VisualRatio
  model: string
  mediaId?: number
  id?: string
  createdAt?: string
  inputs?: AiImageInputSnapshot[]
  parentId?: string
  operation?: 'generate' | 'edit' | 'composition' | 'local'
  composition?: AiImageComposition
  missing?: boolean
  rightsConfirmed?: boolean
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

export type TtsProvider = 'local' | 'elevenlabs'

export type TtsModelId =
  | 'chatterbox_multilingual_v3'
  | 'eleven_multilingual_v2'
  | 'eleven_flash_v2_5'
  | 'eleven_v3'

export type AiTtsEnhancementMode = 'natural_punctuation' | 'audio_tags'

export interface AiTtsEnhanceRequest {
  text: string
  language: 'fr' | 'en'
  provider: TtsProvider
  modelId: TtsModelId
  maxCharacters: number
}

export interface AiTtsEnhanceResult {
  text: string
  summary: string
  tags: string[]
  mode: AiTtsEnhancementMode
  model: string
}

export interface TtsModelOption {
  id: TtsModelId
  provider: TtsProvider
  name: string
  description: string
  maxCharacters: number
}

export interface TtsLocalStatus {
  configured: boolean
  engine: 'chatterbox'
  model: 'chatterbox_multilingual_v3'
  device: 'cpu' | 'cuda' | 'mps' | 'unknown'
  pythonPath?: string
  message: string
}

export interface TtsStatus {
  /** Au moins un fournisseur TTS est utilisable. */
  configured: boolean
  elevenLabsConfigured: boolean
  defaultProvider: TtsProvider
  defaultModel: TtsModelId
  outputFormat: string
  models: TtsModelOption[]
  local: TtsLocalStatus
}

export interface TtsVoice {
  id: string
  name: string
  category?: string
  description?: string
  previewUrl?: string
  labels: Record<string, string>
}

/** Réglages ElevenLabs normalisés entre 0 et 1, sauf la vitesse (0,7–1,2). */
export interface TtsVoiceSettings {
  stability: number
  similarityBoost: number
  style: number
  speed: number
  speakerBoost: boolean
}

export interface TtsGenerateRequest {
  provider?: TtsProvider
  text: string
  voiceId: string
  voiceName: string
  modelId: TtsModelId
  settings: TtsVoiceSettings
  /** Référence locale obligatoire pour Chatterbox. */
  sampleId?: number
  language?: 'fr' | 'en'
  /** Confirmation explicite, jamais déduite de l'import du fichier. */
  consentConfirmed?: boolean
}

export interface TtsGeneration {
  id: number
  provider: TtsProvider
  text: string
  voiceId: string
  voiceName: string
  modelId: TtsModelId
  settings: TtsVoiceSettings
  createdAt: string
  src: string
}

/** Fichier local utilisé uniquement comme repère d'écoute, jamais téléversé automatiquement. */
export interface TtsVoiceSample {
  id: number
  name: string
  fileName: string
  createdAt: string
  src: string
}

export type AiRealtimeTranscriptionDelay = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh'

export interface AiRealtimeTranscriptionTokenRequest {
  language?: string
  delay?: AiRealtimeTranscriptionDelay
}

/** Secret court utilisable uniquement pour ouvrir une session Realtime côté renderer. */
export interface AiRealtimeTranscriptionToken {
  value: string
  expiresAt: number
  model: string
  callsUrl: string
}

export type AudioSuggestionKind = 'explicit_reference' | 'exact_fragment' | 'keyword_match'
export type AudioSuggestionStatus = 'detected' | 'previewed' | 'queued' | 'projected' | 'ignored'

/** Suggestion IA Audio persistée pour audit et relecture après le culte. */
export interface AudioSuggestionDraft {
  transcript: string
  reference: string
  versionCode: string
  text: string
  confidence: number
  kind: AudioSuggestionKind
  matchedQuery: string
}

export interface AudioSuggestionHistoryItem extends AudioSuggestionDraft {
  id: number
  status: AudioSuggestionStatus
  createdAt: string
}

export type PollProjectionMode = 'question' | 'qr' | 'counter' | 'live' | 'final'

export interface PollServerOption {
  id: number
  label: string
  votes: number
}

export interface PollServerStartRequest {
  question: string
  options: PollServerOption[]
}

export interface PollServerState {
  active: boolean
  open: boolean
  url: string | null
  eventsUrl: string | null
  question: string
  options: PollServerOption[]
  total: number
  startedAt: string | null
  localOnly: boolean
  archivePath?: string
}

export interface DesktopCaptureSource {
  id: string
  name: string
  kind: 'screen' | 'window'
  thumbnail: string
}

export interface BrowserBroadcastSession {
  url: string
  token: string
}

export interface BrowserBroadcastOffer {
  id: string
  sdp: string
  type: 'offer'
}

export interface BrowserBroadcastAnswer {
  sdp: string
  type: 'answer'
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
  /** Thèmes créés par l'utilisateur ; `theme` les désigne par `custom:<id>`. */
  customThemes?: CustomTheme[]
  /**
   * Style de la référence biblique projetée. Toujours renseigné à la lecture (main et maquette,
   * normalisé) ; facultatif ici pour les correctifs partiels et les jeux d'essai antérieurs.
   */
  referenceStyle?: ReferenceStyle
  /**
   * Styles de l'horloge et du minuteur de l'écran pasteur, et du compte à rebours projeté.
   * Toujours renseigné à la lecture (main et maquette, normalisé) ; facultatif comme referenceStyle.
   */
  timerStyle?: TimerDisplayStyle
  /**
   * Identité de l'église (nom, logo, place) sur la projection assemblée. Toujours renseignée à la
   * lecture (main et maquette, normalisée) ; facultative comme referenceStyle.
   */
  churchBrand?: ChurchBrand
}

/** Modèle visuel de l'horloge et du minuteur pasteur (panneau actuel, capsule « verre », afficheur à segments…). */
export type TimerDisplayPreset = 'panneau' | 'capsule' | 'minimal' | 'contour' | 'segments' | 'neon' | 'classique'
/** Horloge : heures, minutes et secondes, ou heures et minutes. */
export type ClockFormat = 'hh:mm:ss' | 'hh:mm'
export type TimerDisplaySize = 'small' | 'medium' | 'large'
/** Couleurs tirées du thème (--p-accent, --p-warn, --p-danger), ou choisies par l'utilisateur. */
export type TimerDisplayColors = 'theme' | 'custom'
/** Libellé du minuteur (« Prédication ») : à côté de la valeur, au-dessus, ou masqué. */
export type TimerLabelPlacement = 'beside' | 'above' | 'hidden'
/** Modèle du compte à rebours projeté plein écran sur la sortie assemblée. */
export type CountdownDisplayPreset = 'grand' | 'panneau' | 'minimal' | 'neon'

/** Horloge de l'écran pasteur (en-tête, quand aucun minuteur n'est affiché). */
export interface ClockDisplayStyle {
  preset: TimerDisplayPreset
  format: ClockFormat
  /** 12 h avec AM/PM localisé ; sinon 24 h. */
  hour12: boolean
  size: TimerDisplaySize
  colors: TimerDisplayColors
  /** Couleur personnalisée (#rrggbb), appliquée quand `colors` vaut `custom` ; conservée sinon. */
  accent?: string
  /** Opacité du fond du style (0–1) ; absente : opacité propre au style. */
  background?: number
}

/** Minuteur affiché à la place de l'horloge sur l'écran pasteur (décompte de parole, heure cible…). */
export interface PastorTimerDisplayStyle {
  preset: TimerDisplayPreset
  label: TimerLabelPlacement
  size: TimerDisplaySize
  /** Barre de progression du temps écoulé sous la valeur (décomptes seulement). */
  progress: boolean
  colors: TimerDisplayColors
  /** Couleurs personnalisées (#rrggbb) des trois états, appliquées quand `colors` vaut `custom`. */
  normal?: string
  warn?: string
  over?: string
  /** Opacité du fond du style (0–1) ; absente : opacité propre au style. */
  background?: number
}

/** Compte à rebours projeté plein écran sur la sortie assemblée (contenu `kind: 'timer'`). */
export interface CountdownDisplayStyle {
  preset: CountdownDisplayPreset
  size: TimerDisplaySize
  /** Libellé sous la valeur (« Le culte commence dans »…), quand le contenu en porte un. */
  showLabel: boolean
}

/** Styles de l'horloge, du minuteur pasteur et du compte à rebours projeté : un seul réglage. */
export interface TimerDisplayStyle {
  clock: ClockDisplayStyle
  timer: PastorTimerDisplayStyle
  countdown: CountdownDisplayStyle
}

/** Modèle visuel de la référence biblique (badge actuel, capsule « verre », bandeau bas…). */
export type ReferencePreset = 'badge' | 'capsule' | 'minimal' | 'bandeau' | 'souligne' | 'encadre' | 'classique'
/** Place sur la projection assemblée ; `below-text` la pose juste après le verset. */
export type ReferencePosition =
  | 'top-left' | 'top-center' | 'top-right'
  | 'bottom-left' | 'bottom-center' | 'bottom-right'
  | 'below-text'
export type ReferenceSize = 'small' | 'medium' | 'large'
/** Version de la Bible : pastille, simple texte, ou masquée. */
export type ReferenceVersionDisplay = 'badge' | 'text' | 'hidden'
/** Casse : celle du thème (`--p-ref-transform`), majuscules, ou telle quelle. */
export type ReferenceTransform = 'theme' | 'uppercase' | 'none'
/** Couleurs tirées du thème, ou accent choisi par l'utilisateur. */
export type ReferenceColors = 'theme' | 'custom'

/** Style de la référence biblique, partagé par la projection, l'écran pasteur et les moniteurs. */
export interface ReferenceStyle {
  preset: ReferencePreset
  position: ReferencePosition
  size: ReferenceSize
  version: ReferenceVersionDisplay
  transform: ReferenceTransform
  colors: ReferenceColors
  /** Accent personnalisé (#rrggbb), appliqué quand `colors` vaut `custom` ; conservé sinon. */
  accent?: string
  /** Opacité du fond du style (0–1) ; absente : opacité propre au style. */
  background?: number
}

/** Identité de l'église sur la projection : logo et nom, nom seul, logo seul, ou rien. */
export type ChurchBrandDisplayMode = 'both' | 'name' | 'logo' | 'hidden'
/** Coin de la projection assemblée où se pose l'identité de l'église. */
export type ChurchBrandPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
export type ChurchBrandSize = 'small' | 'medium' | 'large'

/** Identité de l'église (Paramètres › Identité de l'église), enregistrée dans les réglages. */
export interface ChurchBrand {
  /** Nom affiché sur une ligne (espaces rognés, 80 caractères au plus) ; vide : pas de nom. */
  name: string
  /** Logo choisi dans la médiathèque (image ou logo) ; null : pas de logo. */
  logoMediaId: number | null
  display: ChurchBrandDisplayMode
  position: ChurchBrandPosition
  size: ChurchBrandSize
  /** Aussi sur l'écran d'accueil (H), qui reste sinon sans texte. */
  showOnHome: boolean
  /** Thème du mois : seconde image, placée par les mêmes règles que le logo. */
  monthTheme: MonthTheme
}

/** Thème du mois affiché dès qu'une image est choisie, ou masqué sans l'oublier. */
export type MonthThemeDisplay = 'shown' | 'hidden'
/** Thème du mois sur l'écran d'accueil : absent, dans son coin, ou grand et centré. */
export type MonthThemeHomeMode = 'hidden' | 'corner' | 'featured'

/** Thème du mois (Paramètres › Identité de l'église) : image de la médiathèque dans un coin de la projection. */
export interface MonthTheme {
  /** Image choisie dans la médiathèque (image ou logo) ; null : pas de thème. */
  mediaId: number | null
  display: MonthThemeDisplay
  position: ChurchBrandPosition
  size: ChurchBrandSize
  home: MonthThemeHomeMode
}

/**
 * Identité relayée aux sorties : leur preload restreint ne lit pas la médiathèque à chaque
 * relais, la régie leur transmet donc la source affichable déjà résolue (`media://m/<id>`),
 * jamais un chemin disque. Absente : logo introuvable ou non choisi. De même pour l'image du
 * thème du mois, accompagnée du titre de son média (texte alternatif).
 */
export interface ProjectedChurchBrand extends ChurchBrand {
  logoSrc?: string
  monthThemeSrc?: string
  monthThemeTitle?: string
}

/** Jeu de variables CSS d'un thème (`--bg`, `--accent`, `--p-color`…), appliqué sur :root. */
export type ThemeVars = Record<string, string>

/** Thème créé par l'utilisateur (éditeur ou généré depuis un fond), enregistré dans les réglages. */
export interface CustomTheme {
  /** Identifiant stable ; `AppSettingsView.theme` vaut `custom:<id>` quand ce thème est actif. */
  id: string
  /** Nom affiché (unique parmi les thèmes de l'utilisateur). */
  name: string
  /** Thème intégré de départ : les variables absentes de `vars` en sont reprises. */
  base: string
  /** Variables surchargées : sous-ensemble des clés des thèmes intégrés. */
  vars: ThemeVars
  /** Fond d'origine quand le thème a été généré depuis une image de la médiathèque. */
  source?: { mediaId: number; title: string }
}

/** Thème transmis aux sorties : référence (`Studio`, `custom:<id>`…) et variables déjà résolues par la régie. */
export interface ThemePayload {
  name: string
  vars: ThemeVars
}

/** Décompteur affiché sur l'écran de retour pasteur (§4.3). text vide = masquer. */
export interface ReturnTimer {
  text: string
  label?: string
  /** Niveau d'alerte : 'warn' = seuil atteint (jaune), 'over' = temps écoulé/dépassement (rouge). */
  alert?: 'warn' | 'over'
  /**
   * Part écoulée de la durée (0–1, 1 en dépassement) : barre de progression du minuteur. Absente
   * quand elle n'a pas de sens (horloge, chronomètre, heure cible).
   */
  progress?: number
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
  | {
      kind: 'poll'
      question: string
      options: { label: string; pct: number; votes: number }[]
      total: number
      mode?: PollProjectionMode
      joinUrl?: string
      qrDataUrl?: string
    }
  | { kind: 'text'; text: string }
  | { kind: 'liveCapture'; sourceId: string; sourceName: string }
  | { kind: 'home'; background?: ProjectionBackground }
  | { kind: 'black' }
  | { kind: 'blank' }
  | { kind: 'clear' }
