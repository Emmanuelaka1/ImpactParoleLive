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

/** Enveloppe qu'Electron ajoute au message d'une erreur levée dans un gestionnaire ipcMain.handle. */
const IPC_ERROR_ENVELOPE = /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/

/**
 * Seul point d'appel IPC du preload. Un rejet du processus principal arrive sous la forme
 * « Error invoking remote method 'canal': Error: message » : on relance une Error portant le
 * seul message (en français côté main), même quand le rejet n'est pas une Error.
 */
function invoke(channel: string, ...args: unknown[]): ReturnType<typeof ipcRenderer.invoke> {
  return ipcRenderer.invoke(channel, ...args).catch((reason: unknown) => {
    const message = reason instanceof Error ? reason.message : String(reason)
    throw new Error(message.replace(IPC_ERROR_ENVELOPE, ''))
  })
}

/** Émetteur opérateur → main pour un canal projection (invoke). */
const send = <T>(channel: string) => (payload: T): Promise<void> => invoke(channel, payload)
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
    versions: (): Promise<BibleVersion[]> => invoke('bible:versions'),
    searchReference: (query: string, versionId?: number): Promise<VerseResult[]> =>
      invoke('bible:searchReference', query, versionId),
    search: (query: string, versionId?: number): Promise<VerseResult[]> =>
      invoke('bible:search', query, versionId),
    books: (versionId?: number): Promise<BibleBook[]> => invoke('bible:books', versionId),
    chapterVerses: (versionId: number, bookId: number, chapter: number): Promise<VerseResult[]> =>
      invoke('bible:chapterVerses', versionId, bookId, chapter),
    compare: (query: string): Promise<VerseComparison[]> => invoke('bible:compare', query),
    import: (): Promise<ActionResult> => invoke('bible:import'),
    // Préparation des Bibles embarquées (worker du premier lancement) : état courant, puis évolutions.
    importStatus: (): Promise<BibleImportStatus> => invoke('bible:importStatus'),
    onImportStatus: subscribe<BibleImportStatus>('bible:importStatus')
  },
  service: {
    current: (): Promise<CurrentService> => invoke('service:current')
  },
  backup: {
    create: (): Promise<ActionResult> => invoke('backup:create'),
    restore: (): Promise<ActionResult> => invoke('backup:restore')
  },
  songs: {
    list: (query?: string): Promise<Song[]> => invoke('songs:list', query),
    get: (id: number): Promise<SongDetail | null> => invoke('songs:get', id),
    create: (title: string): Promise<SongDetail> => invoke('songs:create', title),
    save: (song: SongDetail): Promise<SongDetail> => invoke('songs:save', song),
    remove: (id: number): Promise<void> => invoke('songs:remove', id),
    importFile: (): Promise<SongDetail | null> => invoke('songs:importFile'),
    exportFile: (id: number): Promise<ActionResult> => invoke('songs:exportFile', id),
    collections: (id: number): Promise<number[]> => invoke('songs:collections', id),
    setCollections: (id: number, ids: number[]): Promise<void> => invoke('songs:setCollections', id, ids)
  },
  collections: {
    list: (): Promise<SongCollection[]> => invoke('collections:list'),
    create: (name: string): Promise<SongCollection> => invoke('collections:create', name),
    rename: (id: number, name: string): Promise<void> => invoke('collections:rename', id, name),
    remove: (id: number): Promise<void> => invoke('collections:remove', id),
    songs: (id: number): Promise<Song[]> => invoke('collections:songs', id),
    add: (collectionId: number, songId: number): Promise<void> => invoke('collections:add', collectionId, songId),
    reorder: (collectionId: number, songIds: number[]): Promise<void> => invoke('collections:reorder', collectionId, songIds)
  },
  media: {
    list: (category?: string): Promise<MediaItem[]> => invoke('media:list', category),
    import: (): Promise<MediaItem[]> => invoke('media:import'),
    generatePoster: (id: number, retry?: boolean): Promise<MediaItem | null> => invoke('media:generatePoster', id, retry),
    update: (id: number, patch: MediaPatch): Promise<MediaItem | null> => invoke('media:update', id, patch),
    remove: (id: number): Promise<boolean> => invoke('media:remove', id),
    mostUsedBackground: (): Promise<MediaItem | null> => invoke('media:mostUsedBackground'),
    posterData: (id: number): Promise<string | null> => invoke('media:posterData', id),
    imageData: (id: number): Promise<string | null> => invoke('media:imageData', id)
  },
  ai: {
    status: (): Promise<AiStatus> => invoke('ai:status'),
    generateImage: (request: AiImageRequest): Promise<AiImageResult> => invoke('ai:generateImage', request),
    generateImages: (request: AiImageRequest): Promise<AiImageResult[]> => invoke('ai:generateImages', request),
    imageHistory: (): Promise<AiImageResult[]> => invoke('ai:imageHistory'),
    archiveImage: (id: string): Promise<boolean> => invoke('ai:archiveImage', id),
    imageData: (mediaId: number): Promise<string> => invoke('ai:imageData', mediaId),
    saveImage: (request: AiImageSaveRequest): Promise<AiImageResult> => invoke('ai:saveImage', request),
    transcribeAudio: (request: AiTranscriptionRequest): Promise<AiTranscriptionResult> =>
      invoke('ai:transcribeAudio', request),
    enhanceTtsText: (request: AiTtsEnhanceRequest): Promise<AiTtsEnhanceResult> =>
      invoke('ai:enhanceTtsText', request),
    createRealtimeTranscriptionToken: (
      request?: AiRealtimeTranscriptionTokenRequest
    ): Promise<AiRealtimeTranscriptionToken> =>
      invoke('ai:createRealtimeTranscriptionToken', request)
  },
  tts: {
    status: (force?: boolean): Promise<TtsStatus> => invoke('tts:status', force),
    voices: (): Promise<TtsVoice[]> => invoke('tts:voices'),
    history: (limit?: number): Promise<TtsGeneration[]> => invoke('tts:history', limit),
    generate: (request: TtsGenerateRequest): Promise<TtsGeneration> => invoke('tts:generate', request),
    export: (id: number): Promise<ActionResult> => invoke('tts:export', id),
    remove: (id: number): Promise<boolean> => invoke('tts:remove', id),
    samples: (): Promise<TtsVoiceSample[]> => invoke('tts:samples'),
    importSamples: (): Promise<TtsVoiceSample[]> => invoke('tts:importSamples'),
    removeSample: (id: number): Promise<boolean> => invoke('tts:removeSample', id)
  },
  audioHistory: {
    list: (limit?: number): Promise<AudioSuggestionHistoryItem[]> => invoke('audioHistory:list', limit),
    record: (items: AudioSuggestionDraft[]): Promise<AudioSuggestionHistoryItem[]> =>
      invoke('audioHistory:record', items),
    updateStatus: (id: number, status: AudioSuggestionStatus): Promise<AudioSuggestionHistoryItem | null> =>
      invoke('audioHistory:updateStatus', id, status),
    clear: (): Promise<void> => invoke('audioHistory:clear')
  },
  polls: {
    start: (request: PollServerStartRequest): Promise<PollServerState> => invoke('polls:start', request),
    status: (): Promise<PollServerState> => invoke('polls:status'),
    close: (): Promise<PollServerState> => invoke('polls:close'),
    reopen: (): Promise<PollServerState> => invoke('polls:reopen'),
    stop: (): Promise<void> => invoke('polls:stop'),
    adjustVote: (optionId: number, delta: number): Promise<PollServerState> =>
      invoke('polls:adjustVote', optionId, delta),
    reset: (): Promise<PollServerState> => invoke('polls:reset'),
    deleteArchive: (): Promise<PollServerState> => invoke('polls:deleteArchive'),
    export: (format: 'json' | 'csv'): Promise<ActionResult> => invoke('polls:export', format)
  },
  capture: {
    sources: (kind: 'screen' | 'window'): Promise<DesktopCaptureSource[]> => invoke('capture:sources', kind)
  },
  broadcast: {
    start: (): Promise<BrowserBroadcastSession> => invoke('broadcast:start'),
    stop: (): Promise<void> => invoke('broadcast:stop'),
    offers: (): Promise<BrowserBroadcastOffer[]> => invoke('broadcast:offers'),
    answer: (id: string, answer: BrowserBroadcastAnswer): Promise<boolean> => invoke('broadcast:answer', id, answer)
  },
  deroule: {
    current: (): Promise<DerouleItem[]> => invoke('deroule:current'),
    document: (): Promise<DerouleDocument> => invoke('deroule:document'),
    save: (items: DerouleItem[], serviceId?: number): Promise<void> => invoke('deroule:save', items, serviceId),
    library: (): Promise<DerouleLibrary> => invoke('deroule:library'),
    selectService: (id: number): Promise<DerouleDocument> => invoke('deroule:selectService', id),
    duplicateService: (title: string): Promise<DerouleDocument> => invoke('deroule:duplicateService', title),
    saveTemplate: (name: string): Promise<DerouleTemplateSummary> => invoke('deroule:saveTemplate', name),
    createFromTemplate: (templateId: number, title: string): Promise<DerouleDocument> => invoke('deroule:createFromTemplate', templateId, title),
    removeTemplate: (id: number): Promise<void> => invoke('deroule:removeTemplate', id)
  },
  timers: {
    list: (): Promise<CountdownPreset[]> => invoke('timers:list'),
    create: (draft: CountdownPresetDraft): Promise<CountdownPreset> => invoke('timers:create', draft),
    remove: (id: number): Promise<boolean> => invoke('timers:remove', id)
  },
  settings: {
    get: (): Promise<AppSettingsView> => invoke('settings:get'),
    save: (patch: Partial<AppSettingsView>): Promise<AppSettingsView> => invoke('settings:save', patch)
  },
  projection: {
    show: (payload: ProjectionPayload, options?: { preserveReturn?: boolean }): Promise<boolean> => invoke('projection:show', payload, options),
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
    list: (): Promise<DisplayInfo[]> => invoke('screens:list'),
    setProjection: (displayId: number): Promise<void> => invoke('screens:setProjection', displayId),
    setMirror: (displayIds: number[]): Promise<void> => invoke('screens:setMirror', displayIds),
    setReturn: (displayId: number | null): Promise<void> => invoke('screens:setReturn', displayId)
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
