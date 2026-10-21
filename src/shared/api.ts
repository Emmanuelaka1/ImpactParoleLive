import type {
  ActionResult,
  AiImageRequest,
  AiImageResult,
  AiImageSaveRequest,
  AiRealtimeTranscriptionToken,
  AiRealtimeTranscriptionTokenRequest,
  AiStatus,
  AiTranscriptionRequest,
  AiTranscriptionResult,
  AiTtsEnhanceRequest,
  AiTtsEnhanceResult,
  AppSettingsView,
  AudioSuggestionDraft,
  AudioSuggestionHistoryItem,
  AudioSuggestionStatus,
  BibleBook,
  BibleImportStatus,
  BibleVersion,
  BrowserBroadcastAnswer,
  BrowserBroadcastOffer,
  BrowserBroadcastSession,
  CountdownPreset,
  CountdownPresetDraft,
  CurrentService,
  DerouleDocument,
  DerouleItem,
  DerouleLibrary,
  DerouleTemplateSummary,
  DesktopCaptureSource,
  DisplayInfo,
  MediaItem,
  MediaPatch,
  PollServerStartRequest,
  PollServerState,
  ProjectionBackground,
  ProjectionPayload,
  ReferenceStyle,
  ReturnTimer,
  Song,
  SongCollection,
  SongDetail,
  ThemePayload,
  TimerDisplayStyle,
  ProjectedChurchBrand,
  TtsGenerateRequest,
  TtsGeneration,
  TtsStatus,
  TtsVoice,
  TtsVoiceSample,
  VerseComparison,
  VerseResult,
  VideoControl
} from './types'

/**
 * Contrat de `window.api`, partagé par le preload (qui l'implémente sur l'IPC Electron), la
 * maquette navigateur et le renderer. Volontairement sans import d'electron : le renderer
 * (tsconfig.web, types « vite/client » seulement) ne voit ainsi aucun type Node.
 */

/**
 * Argument ajouté par le main au processus des fenêtres de sortie (projection, miroirs, retour
 * pasteur) : leur preload n'expose alors que `OutputApi`, jamais les écritures de la régie.
 */
export const OUTPUT_WINDOW_ARGUMENT = '--ipl-output-window'

/** Abonnement à un canal poussé par le main ; renvoie la fonction de désabonnement. */
export type Subscribe<T> = (callback: (payload: T) => void) => () => void
/** Envoi opérateur → sorties, relayé par le main. */
export type Send<T> = (payload: T) => Promise<void>

export interface Api {
  bible: {
    versions: () => Promise<BibleVersion[]>
    searchReference: (query: string, versionId?: number) => Promise<VerseResult[]>
    search: (query: string, versionId?: number) => Promise<VerseResult[]>
    books: (versionId?: number) => Promise<BibleBook[]>
    chapterVerses: (versionId: number, bookId: number, chapter: number) => Promise<VerseResult[]>
    compare: (query: string) => Promise<VerseComparison[]>
    import: () => Promise<ActionResult>
    /** Préparation des Bibles embarquées (worker du premier lancement) : état courant, puis évolutions. */
    importStatus: () => Promise<BibleImportStatus>
    onImportStatus: Subscribe<BibleImportStatus>
  }
  service: {
    current: () => Promise<CurrentService>
  }
  backup: {
    create: () => Promise<ActionResult>
    restore: () => Promise<ActionResult>
  }
  songs: {
    list: (query?: string) => Promise<Song[]>
    get: (id: number) => Promise<SongDetail | null>
    create: (title: string) => Promise<SongDetail>
    save: (song: SongDetail) => Promise<SongDetail>
    remove: (id: number) => Promise<void>
    importFile: () => Promise<SongDetail | null>
    exportFile: (id: number) => Promise<ActionResult>
    collections: (id: number) => Promise<number[]>
    setCollections: (id: number, ids: number[]) => Promise<void>
  }
  collections: {
    list: () => Promise<SongCollection[]>
    create: (name: string) => Promise<SongCollection>
    rename: (id: number, name: string) => Promise<void>
    remove: (id: number) => Promise<void>
    songs: (id: number) => Promise<Song[]>
    add: (collectionId: number, songId: number) => Promise<void>
    reorder: (collectionId: number, songIds: number[]) => Promise<void>
  }
  media: {
    list: (category?: string) => Promise<MediaItem[]>
    import: () => Promise<MediaItem[]>
    generatePoster: (id: number, retry?: boolean) => Promise<MediaItem | null>
    update: (id: number, patch: MediaPatch) => Promise<MediaItem | null>
    remove: (id: number) => Promise<boolean>
    /**
     * Fond le plus appliqué aux sorties (puis fond par défaut de la projection, de l'accueil,
     * première image) dont on peut lire les couleurs : une image, ou une vidéo avec vignette
     * (`poster`). null si la médiathèque n'en contient aucun.
     */
    mostUsedBackground: () => Promise<MediaItem | null>
    /**
     * Vignette d'une vidéo en data: URL PNG, lisible dans un canvas (contrairement à `media://`,
     * d'une autre origine que les fenêtres) : sert à tirer un thème de ses couleurs. null si la
     * vidéo n'a pas (encore) de vignette ou si le média n'est pas une vidéo.
     */
    posterData: (id: number) => Promise<string | null>
    /** Image d'un fond en data: URL pour en lire la palette (PNG, JPEG, WebP, GIF ≤ 20 Mo), ou null. */
    imageData: (id: number) => Promise<string | null>
  }
  ai: {
    status: () => Promise<AiStatus>
    generateImage: (request: AiImageRequest) => Promise<AiImageResult>
    generateImages: (request: AiImageRequest) => Promise<AiImageResult[]>
    imageHistory: () => Promise<AiImageResult[]>
    archiveImage: (id: string) => Promise<boolean>
    imageData: (mediaId: number) => Promise<string>
    saveImage: (request: AiImageSaveRequest) => Promise<AiImageResult>
    transcribeAudio: (request: AiTranscriptionRequest) => Promise<AiTranscriptionResult>
    enhanceTtsText: (request: AiTtsEnhanceRequest) => Promise<AiTtsEnhanceResult>
    createRealtimeTranscriptionToken: (request?: AiRealtimeTranscriptionTokenRequest) => Promise<AiRealtimeTranscriptionToken>
  }
  tts: {
    status: (force?: boolean) => Promise<TtsStatus>
    voices: () => Promise<TtsVoice[]>
    history: (limit?: number) => Promise<TtsGeneration[]>
    generate: (request: TtsGenerateRequest) => Promise<TtsGeneration>
    export: (id: number) => Promise<ActionResult>
    remove: (id: number) => Promise<boolean>
    samples: () => Promise<TtsVoiceSample[]>
    importSamples: () => Promise<TtsVoiceSample[]>
    removeSample: (id: number) => Promise<boolean>
  }
  audioHistory: {
    list: (limit?: number) => Promise<AudioSuggestionHistoryItem[]>
    record: (items: AudioSuggestionDraft[]) => Promise<AudioSuggestionHistoryItem[]>
    updateStatus: (id: number, status: AudioSuggestionStatus) => Promise<AudioSuggestionHistoryItem | null>
    clear: () => Promise<void>
  }
  polls: {
    start: (request: PollServerStartRequest) => Promise<PollServerState>
    status: () => Promise<PollServerState>
    close: () => Promise<PollServerState>
    reopen: () => Promise<PollServerState>
    stop: () => Promise<void>
    adjustVote: (optionId: number, delta: number) => Promise<PollServerState>
    reset: () => Promise<PollServerState>
    deleteArchive: () => Promise<PollServerState>
    export: (format: 'json' | 'csv') => Promise<ActionResult>
  }
  capture: {
    sources: (kind: 'screen' | 'window') => Promise<DesktopCaptureSource[]>
  }
  broadcast: {
    start: () => Promise<BrowserBroadcastSession>
    stop: () => Promise<void>
    offers: () => Promise<BrowserBroadcastOffer[]>
    answer: (id: string, answer: BrowserBroadcastAnswer) => Promise<boolean>
  }
  deroule: {
    current: () => Promise<DerouleItem[]>
    document: () => Promise<DerouleDocument>
    save: (items: DerouleItem[], serviceId?: number) => Promise<void>
    library: () => Promise<DerouleLibrary>
    selectService: (id: number) => Promise<DerouleDocument>
    duplicateService: (title: string) => Promise<DerouleDocument>
    saveTemplate: (name: string) => Promise<DerouleTemplateSummary>
    createFromTemplate: (templateId: number, title: string) => Promise<DerouleDocument>
    removeTemplate: (id: number) => Promise<void>
  }
  timers: {
    list: () => Promise<CountdownPreset[]>
    create: (draft: CountdownPresetDraft) => Promise<CountdownPreset>
    remove: (id: number) => Promise<boolean>
  }
  settings: {
    get: () => Promise<AppSettingsView>
    save: (patch: Partial<AppSettingsView>) => Promise<AppSettingsView>
  }
  projection: {
    show: (payload: ProjectionPayload, options?: { preserveReturn?: boolean }) => Promise<boolean>
    onUpdate: Subscribe<ProjectionPayload>
    /** Contrôle de la vidéo projetée. */
    control: Send<VideoControl>
    onControl: Subscribe<VideoControl>
    /** Fond d'image/voile (opérateur → projection). */
    setBackground: Send<ProjectionBackground>
    onBackground: Subscribe<ProjectionBackground>
    /**
     * Thème (opérateur → sorties, application à chaud) : référence et variables déjà résolues
     * par la régie, pour qu'un thème personnalisé s'affiche sans relire les réglages.
     */
    setTheme: Send<ThemePayload>
    onTheme: Subscribe<ThemePayload>
    /**
     * Style de la référence biblique (opérateur → toutes les sorties, application à chaud) ;
     * le main mémorise le dernier et le rejoue aux sorties qui s'ouvrent ou se rechargent.
     */
    setReferenceStyle: Send<ReferenceStyle>
    onReferenceStyle: Subscribe<ReferenceStyle>
    /**
     * Styles de l'horloge et du minuteur pasteur, et du compte à rebours projeté (opérateur →
     * toutes les sorties) ; mémorisés et rejoués par le main comme le style de la référence.
     */
    setTimerStyle: Send<TimerDisplayStyle>
    onTimerStyle: Subscribe<TimerDisplayStyle>
    /** Identité de l'église (nom, logo résolu en media://m/<id>), rejouée par le main au (re)chargement. */
    setChurchBrand: Send<ProjectedChurchBrand>
    onChurchBrand: Subscribe<ProjectedChurchBrand>
  }
  returnScreen: {
    setTimer: Send<ReturnTimer>
    onTimer: Subscribe<ReturnTimer>
    /** Contenu dédié à l'écran de retour pasteur (indépendant de la projection assemblée). */
    setContent: Send<ProjectionPayload | null>
    onContent: Subscribe<ProjectionPayload | null>
    /** Fond/voile dédié à l'écran pasteur, distinct de la projection assemblée. */
    setBackground: Send<ProjectionBackground>
    onBackground: Subscribe<ProjectionBackground>
  }
  screens: {
    list: () => Promise<DisplayInfo[]>
    setProjection: (displayId: number) => Promise<void>
    setMirror: (displayIds: number[]) => Promise<void>
    setReturn: (displayId: number | null) => Promise<void>
  }
}

/**
 * Sous-ensemble exposé aux fenêtres de sortie : le direct (abonnements) et les lectures dont
 * l'affichage a besoin (thème, langue, fonds par défaut). Une page de sortie compromise ne peut
 * ainsi ni écrire en base, ni ouvrir de boîte de dialogue, ni piloter les écrans.
 */
export interface OutputApi {
  projection: Pick<Api['projection'], 'onUpdate' | 'onControl' | 'onBackground' | 'onTheme' | 'onReferenceStyle' | 'onTimerStyle' | 'onChurchBrand'>
  returnScreen: Pick<Api['returnScreen'], 'onTimer' | 'onContent' | 'onBackground'>
  settings: Pick<Api['settings'], 'get'>
  media: Pick<Api['media'], 'list'>
}
