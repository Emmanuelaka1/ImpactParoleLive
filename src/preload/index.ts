import { contextBridge, ipcRenderer } from 'electron'
import { subscribeLatest } from './subscribeLatest'
import type {
  BibleVersion,
  BibleBook,
  BibleImportStatus,
  VerseResult,
  VerseComparison,
  VideoControl,
  ProjectionBackground,
  ReturnTimer,
  DisplayInfo,
  ProjectionPayload,
  Song,
  SongDetail,
  SongCollection,
  MediaItem,
  MediaPatch,
  DerouleItem,
  DerouleDocument,
  DerouleLibrary,
  DerouleTemplateSummary,
  CountdownPreset,
  CountdownPresetDraft,
  AppSettingsView,
  CurrentService,
  ActionResult,
  AiStatus,
  AiImageRequest,
  AiImageResult,
  AiImageSaveRequest,
  AiRealtimeTranscriptionToken,
  AiRealtimeTranscriptionTokenRequest,
  AiTtsEnhanceRequest,
  AiTtsEnhanceResult,
  AiTranscriptionRequest,
  AiTranscriptionResult,
  AudioSuggestionDraft,
  AudioSuggestionHistoryItem,
  AudioSuggestionStatus,
  DesktopCaptureSource,
  BrowserBroadcastSession,
  BrowserBroadcastOffer,
  BrowserBroadcastAnswer,
  PollServerStartRequest,
  PollServerState,
  TtsGenerateRequest,
  TtsGeneration,
  TtsStatus,
  TtsVoice,
  TtsVoiceSample,
  ThemePayload,
  ReferenceStyle,
  TimerDisplayStyle,
  ProjectedChurchBrand
} from '../shared/types'
import { OUTPUT_WINDOW_ARGUMENT, type Api, type OutputApi } from '../shared/api'

/** Émetteur opérateur → main pour un canal projection (invoke). */
const send = <T>(channel: string) => (payload: T): Promise<void> => ipcRenderer.invoke(channel, payload)
/** Abonnement côté fenêtre de projection à un canal (renvoie la fonction de désabonnement). */
const subscribe = <T>(channel: string) => (cb: (payload: T) => void): (() => void) => {
  const handler = (_e: unknown, payload: T): void => cb(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

// These listeners are active before the renderer module loads. A main-process
// replay at did-finish-load must survive a later React useEffect subscription.
const returnContent = subscribeLatest<ProjectionPayload | null>(ipcRenderer, 'return:content')
const projectionUpdate = subscribeLatest<ProjectionPayload>(ipcRenderer, 'projection:update', () => {
  // A room projection takes over the pastor mirror. Do not replay an older
  // dedicated pastor payload after the newer projection when ReturnView mounts.
  returnContent.clear()
})
const projectionBackground = subscribeLatest<ProjectionBackground>(ipcRenderer, 'projection:background')
const projectionTheme = subscribeLatest<ThemePayload>(ipcRenderer, 'projection:theme')
const projectionReferenceStyle = subscribeLatest<ReferenceStyle>(ipcRenderer, 'projection:referenceStyle')
const projectionTimerStyle = subscribeLatest<TimerDisplayStyle>(ipcRenderer, 'projection:timerStyle')
const projectionChurchBrand = subscribeLatest<ProjectedChurchBrand>(ipcRenderer, 'projection:churchBrand')
const returnTimer = subscribeLatest<ReturnTimer>(ipcRenderer, 'return:timer')
const returnBackground = subscribeLatest<ProjectionBackground>(ipcRenderer, 'return:background')

// Contrat explicite (src/shared/api.ts), sans import d'electron : le renderer n'importe que lui.
const api: Api = {
  bible: {
    versions: (): Promise<BibleVersion[]> => ipcRenderer.invoke('bible:versions'),
    searchReference: (query: string, versionId?: number): Promise<VerseResult[]> =>
      ipcRenderer.invoke('bible:searchReference', query, versionId),
    search: (query: string, versionId?: number): Promise<VerseResult[]> =>
      ipcRenderer.invoke('bible:search', query, versionId),
    books: (versionId?: number): Promise<BibleBook[]> => ipcRenderer.invoke('bible:books', versionId),
    chapterVerses: (versionId: number, bookId: number, chapter: number): Promise<VerseResult[]> =>
      ipcRenderer.invoke('bible:chapterVerses', versionId, bookId, chapter),
    compare: (query: string): Promise<VerseComparison[]> => ipcRenderer.invoke('bible:compare', query),
    import: (): Promise<ActionResult> => ipcRenderer.invoke('bible:import'),
    // Préparation des Bibles embarquées (worker du premier lancement) : état courant, puis évolutions.
    importStatus: (): Promise<BibleImportStatus> => ipcRenderer.invoke('bible:importStatus'),
    onImportStatus: subscribe<BibleImportStatus>('bible:importStatus')
  },
  service: {
    current: (): Promise<CurrentService> => ipcRenderer.invoke('service:current')
  },
  backup: {
    create: (): Promise<ActionResult> => ipcRenderer.invoke('backup:create'),
    restore: (): Promise<ActionResult> => ipcRenderer.invoke('backup:restore')
  },
  songs: {
    list: (query?: string): Promise<Song[]> => ipcRenderer.invoke('songs:list', query),
    get: (id: number): Promise<SongDetail | null> => ipcRenderer.invoke('songs:get', id),
    create: (title: string): Promise<SongDetail> => ipcRenderer.invoke('songs:create', title),
    save: (song: SongDetail): Promise<SongDetail> => ipcRenderer.invoke('songs:save', song),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('songs:remove', id),
    importFile: (): Promise<SongDetail | null> => ipcRenderer.invoke('songs:importFile'),
    exportFile: (id: number): Promise<ActionResult> => ipcRenderer.invoke('songs:exportFile', id),
    collections: (id: number): Promise<number[]> => ipcRenderer.invoke('songs:collections', id),
    setCollections: (id: number, ids: number[]): Promise<void> => ipcRenderer.invoke('songs:setCollections', id, ids)
  },
  collections: {
    list: (): Promise<SongCollection[]> => ipcRenderer.invoke('collections:list'),
    create: (name: string): Promise<SongCollection> => ipcRenderer.invoke('collections:create', name),
    rename: (id: number, name: string): Promise<void> => ipcRenderer.invoke('collections:rename', id, name),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('collections:remove', id),
    songs: (id: number): Promise<Song[]> => ipcRenderer.invoke('collections:songs', id),
    add: (collectionId: number, songId: number): Promise<void> => ipcRenderer.invoke('collections:add', collectionId, songId),
    reorder: (collectionId: number, songIds: number[]): Promise<void> => ipcRenderer.invoke('collections:reorder', collectionId, songIds)
  },
  media: {
    list: (category?: string): Promise<MediaItem[]> => ipcRenderer.invoke('media:list', category),
    import: (): Promise<MediaItem[]> => ipcRenderer.invoke('media:import'),
    generatePoster: (id: number, retry?: boolean): Promise<MediaItem | null> => ipcRenderer.invoke('media:generatePoster', id, retry),
    update: (id: number, patch: MediaPatch): Promise<MediaItem | null> => ipcRenderer.invoke('media:update', id, patch),
    remove: (id: number): Promise<boolean> => ipcRenderer.invoke('media:remove', id),
    mostUsedBackground: (): Promise<MediaItem | null> => ipcRenderer.invoke('media:mostUsedBackground'),
    posterData: (id: number): Promise<string | null> => ipcRenderer.invoke('media:posterData', id),
    imageData: (id: number): Promise<string | null> => ipcRenderer.invoke('media:imageData', id)
  },
  ai: {
    status: (): Promise<AiStatus> => ipcRenderer.invoke('ai:status'),
    generateImage: (request: AiImageRequest): Promise<AiImageResult> => ipcRenderer.invoke('ai:generateImage', request),
    generateImages: (request: AiImageRequest): Promise<AiImageResult[]> => ipcRenderer.invoke('ai:generateImages', request),
    imageHistory: (): Promise<AiImageResult[]> => ipcRenderer.invoke('ai:imageHistory'),
    archiveImage: (id: string): Promise<boolean> => ipcRenderer.invoke('ai:archiveImage', id),
    imageData: (mediaId: number): Promise<string> => ipcRenderer.invoke('ai:imageData', mediaId),
    saveImage: (request: AiImageSaveRequest): Promise<AiImageResult> => ipcRenderer.invoke('ai:saveImage', request),
    transcribeAudio: (request: AiTranscriptionRequest): Promise<AiTranscriptionResult> =>
      ipcRenderer.invoke('ai:transcribeAudio', request),
    enhanceTtsText: (request: AiTtsEnhanceRequest): Promise<AiTtsEnhanceResult> =>
      ipcRenderer.invoke('ai:enhanceTtsText', request),
    createRealtimeTranscriptionToken: (
      request?: AiRealtimeTranscriptionTokenRequest
    ): Promise<AiRealtimeTranscriptionToken> =>
      ipcRenderer.invoke('ai:createRealtimeTranscriptionToken', request)
  },
  tts: {
    status: (force?: boolean): Promise<TtsStatus> => ipcRenderer.invoke('tts:status', force),
    voices: (): Promise<TtsVoice[]> => ipcRenderer.invoke('tts:voices'),
    history: (limit?: number): Promise<TtsGeneration[]> => ipcRenderer.invoke('tts:history', limit),
    generate: (request: TtsGenerateRequest): Promise<TtsGeneration> => ipcRenderer.invoke('tts:generate', request),
    export: (id: number): Promise<ActionResult> => ipcRenderer.invoke('tts:export', id),
    remove: (id: number): Promise<boolean> => ipcRenderer.invoke('tts:remove', id),
    samples: (): Promise<TtsVoiceSample[]> => ipcRenderer.invoke('tts:samples'),
    importSamples: (): Promise<TtsVoiceSample[]> => ipcRenderer.invoke('tts:importSamples'),
    removeSample: (id: number): Promise<boolean> => ipcRenderer.invoke('tts:removeSample', id)
  },
  audioHistory: {
    list: (limit?: number): Promise<AudioSuggestionHistoryItem[]> => ipcRenderer.invoke('audioHistory:list', limit),
    record: (items: AudioSuggestionDraft[]): Promise<AudioSuggestionHistoryItem[]> =>
      ipcRenderer.invoke('audioHistory:record', items),
    updateStatus: (id: number, status: AudioSuggestionStatus): Promise<AudioSuggestionHistoryItem | null> =>
      ipcRenderer.invoke('audioHistory:updateStatus', id, status),
    clear: (): Promise<void> => ipcRenderer.invoke('audioHistory:clear')
  },
  polls: {
    start: (request: PollServerStartRequest): Promise<PollServerState> => ipcRenderer.invoke('polls:start', request),
    status: (): Promise<PollServerState> => ipcRenderer.invoke('polls:status'),
    close: (): Promise<PollServerState> => ipcRenderer.invoke('polls:close'),
    reopen: (): Promise<PollServerState> => ipcRenderer.invoke('polls:reopen'),
    stop: (): Promise<void> => ipcRenderer.invoke('polls:stop'),
    adjustVote: (optionId: number, delta: number): Promise<PollServerState> =>
      ipcRenderer.invoke('polls:adjustVote', optionId, delta),
    reset: (): Promise<PollServerState> => ipcRenderer.invoke('polls:reset'),
    deleteArchive: (): Promise<PollServerState> => ipcRenderer.invoke('polls:deleteArchive'),
    export: (format: 'json' | 'csv'): Promise<ActionResult> => ipcRenderer.invoke('polls:export', format)
  },
  capture: {
    sources: (kind: 'screen' | 'window'): Promise<DesktopCaptureSource[]> => ipcRenderer.invoke('capture:sources', kind)
  },
  broadcast: {
    start: (): Promise<BrowserBroadcastSession> => ipcRenderer.invoke('broadcast:start'),
    stop: (): Promise<void> => ipcRenderer.invoke('broadcast:stop'),
    offers: (): Promise<BrowserBroadcastOffer[]> => ipcRenderer.invoke('broadcast:offers'),
    answer: (id: string, answer: BrowserBroadcastAnswer): Promise<boolean> => ipcRenderer.invoke('broadcast:answer', id, answer)
  },
  deroule: {
    current: (): Promise<DerouleItem[]> => ipcRenderer.invoke('deroule:current'),
    document: (): Promise<DerouleDocument> => ipcRenderer.invoke('deroule:document'),
    save: (items: DerouleItem[], serviceId?: number): Promise<void> => ipcRenderer.invoke('deroule:save', items, serviceId),
    library: (): Promise<DerouleLibrary> => ipcRenderer.invoke('deroule:library'),
    selectService: (id: number): Promise<DerouleDocument> => ipcRenderer.invoke('deroule:selectService', id),
    duplicateService: (title: string): Promise<DerouleDocument> => ipcRenderer.invoke('deroule:duplicateService', title),
    saveTemplate: (name: string): Promise<DerouleTemplateSummary> => ipcRenderer.invoke('deroule:saveTemplate', name),
    createFromTemplate: (templateId: number, title: string): Promise<DerouleDocument> => ipcRenderer.invoke('deroule:createFromTemplate', templateId, title),
    removeTemplate: (id: number): Promise<void> => ipcRenderer.invoke('deroule:removeTemplate', id)
  },
  timers: {
    list: (): Promise<CountdownPreset[]> => ipcRenderer.invoke('timers:list'),
    create: (draft: CountdownPresetDraft): Promise<CountdownPreset> => ipcRenderer.invoke('timers:create', draft),
    remove: (id: number): Promise<boolean> => ipcRenderer.invoke('timers:remove', id)
  },
  settings: {
    get: (): Promise<AppSettingsView> => ipcRenderer.invoke('settings:get'),
    save: (patch: Partial<AppSettingsView>): Promise<AppSettingsView> => ipcRenderer.invoke('settings:save', patch)
  },
  projection: {
    show: (payload: ProjectionPayload, options?: { preserveReturn?: boolean }): Promise<boolean> => ipcRenderer.invoke('projection:show', payload, options),
    onUpdate: projectionUpdate.subscribe,
    // Contrôle de la vidéo projetée
    control: send<VideoControl>('projection:control'),
    onControl: subscribe<VideoControl>('projection:control'),
    // Fond d'image/voile (opérateur → projection)
    setBackground: send<ProjectionBackground>('projection:background'),
    onBackground: projectionBackground.subscribe,
    // Thème (opérateur → sorties, application à chaud) : référence et variables résolues par la régie
    setTheme: send<ThemePayload>('projection:theme'),
    onTheme: projectionTheme.subscribe,
    // Style de la référence biblique (opérateur → sorties), rejoué par le main au (re)chargement
    setReferenceStyle: send<ReferenceStyle>('projection:referenceStyle'),
    onReferenceStyle: projectionReferenceStyle.subscribe,
    // Styles de l'horloge et des minuteurs (opérateur → sorties), rejoués par le main au (re)chargement
    setTimerStyle: send<TimerDisplayStyle>('projection:timerStyle'),
    onTimerStyle: projectionTimerStyle.subscribe,
    // Identité de l'église (opérateur → sorties, logo déjà résolu), rejouée par le main au (re)chargement
    setChurchBrand: send<ProjectedChurchBrand>('projection:churchBrand'),
    onChurchBrand: projectionChurchBrand.subscribe
  },
  returnScreen: {
    setTimer: send<ReturnTimer>('return:timer'),
    onTimer: returnTimer.subscribe,
    // Contenu dédié à l'écran de retour pasteur (indépendant de la projection assemblée)
    setContent: send<ProjectionPayload | null>('return:content'),
    onContent: returnContent.subscribe,
    // Fond/voile dédié à l'écran pasteur, distinct de la projection assemblée
    setBackground: send<ProjectionBackground>('return:background'),
    onBackground: returnBackground.subscribe
  },
  screens: {
    list: (): Promise<DisplayInfo[]> => ipcRenderer.invoke('screens:list'),
    setProjection: (displayId: number): Promise<void> => ipcRenderer.invoke('screens:setProjection', displayId),
    setMirror: (displayIds: number[]): Promise<void> => ipcRenderer.invoke('screens:setMirror', displayIds),
    setReturn: (displayId: number | null): Promise<void> => ipcRenderer.invoke('screens:setReturn', displayId)
  }
}

// Fenêtres de sortie (projection, miroirs, retour pasteur), désignées par le main via
// additionalArguments : abonnements au direct et lectures d'affichage seulement.
const outputApi: OutputApi = {
  projection: {
    onUpdate: api.projection.onUpdate,
    onControl: api.projection.onControl,
    onBackground: api.projection.onBackground,
    onTheme: api.projection.onTheme,
    onReferenceStyle: api.projection.onReferenceStyle,
    onTimerStyle: api.projection.onTimerStyle,
    onChurchBrand: api.projection.onChurchBrand
  },
  returnScreen: {
    onTimer: api.returnScreen.onTimer,
    onContent: api.returnScreen.onContent,
    onBackground: api.returnScreen.onBackground
  },
  settings: { get: api.settings.get },
  media: { list: api.media.list }
}

contextBridge.exposeInMainWorld('api', process.argv.includes(OUTPUT_WINDOW_ARGUMENT) ? outputApi : api)

export type { Api }
