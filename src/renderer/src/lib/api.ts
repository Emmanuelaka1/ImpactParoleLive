import { createImageStudioMock } from './imageStudioMock'
import type {
  BibleVersion,
  BibleBook,
  VerseResult,
  VerseComparison,
  ProjectionPayload,
  Song,
  SongDetail,
  SongCollection,
  MediaItem,
  MediaPatch,
  AiStatus,
  AiImageRequest,
  AiImageResult,
  AiRealtimeTranscriptionToken,
  AiRealtimeTranscriptionTokenRequest,
  AiTtsEnhanceRequest,
  AiTtsEnhanceResult,
  AiTranscriptionRequest,
  AiTranscriptionResult,
  AudioSuggestionDraft,
  AudioSuggestionHistoryItem,
  AudioSuggestionStatus,
  ActionResult,
  DesktopCaptureSource,
  ProjectionBackground,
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
  ProjectedChurchBrand,
  VideoControl,
  ReturnTimer,
  DerouleItem,
  CountdownPreset,
  CountdownPresetDraft,
  AppSettingsView
} from '@shared/types'
// Contrat de l'API exposée par le preload (src/shared/api.ts, sans import d'electron),
// déclaré sur `window.api` par src/preload/index.d.ts.
import type { Api } from '@shared/api'
import { BIBLE_VERSION_CATALOG } from '@shared/bibleCatalog'
import { normalizeBibleBookLookup } from '@shared/bibleReferences'
import { DEFAULT_REFERENCE_STYLE } from '@shared/referenceStyle'
import { normalizeTimerStyle } from '@shared/timerStyle'
import { DEFAULT_CHURCH_BRAND } from '@shared/churchBrand'
import { MONTH_THEME_DEMO_SRC } from './demoMonthTheme'
import {
  DEFAULT_BACKGROUND_ASSETS,
  DEFAULT_BACKGROUND_LICENSE,
  defaultBackgroundPublicUrl,
  defaultBackgroundThumbPublicUrl
} from '@shared/defaultBackgrounds'
import { buildMockVisual } from './visuals'
import { createMockDerouleRepository } from './derouleMock'
import { createMockSettings, mockMostUsedBackground } from './settingsMock'

/** Canal de diffusion mock (navigateur) opérateur ↔ projection — factorise control/fond/thème. */
function mkChannel<T>(name: string): { send: (m: T) => Promise<void>; on: (cb: (m: T) => void) => () => void } {
  const c = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(name) : null
  return {
    send: async (m: T) => { c?.postMessage(m) },
    on: (cb) => {
      const h = (e: MessageEvent): void => cb(e.data as T)
      c?.addEventListener('message', h)
      return () => c?.removeEventListener('message', h)
    }
  }
}

const DEMO_REALTIME = typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).get('demoRealtime') === '1'

/**
 * Accès unifié à l'API. En Electron, `window.api` (preload) est utilisé.
 * Dans un navigateur (dev/visualisation, HMR), un mock prend le relais
 * avec un petit jeu de versets de démo — aucune dépendance native.
 */

const VERSIONS: BibleVersion[] = BIBLE_VERSION_CATALOG.map((v, i) => ({
  id: i + 1,
  code: v.code,
  name: v.name,
  language: v.language
}))

interface V { book: string; chapter: number; verse: number; text: string; norm: string }
const DEMO: V[] = [
  { book: 'Jean', chapter: 3, verse: 16, text: "Car Dieu a tant aimé le monde qu'il a donné son Fils unique, afin que quiconque croit en lui ne périsse point, mais qu'il ait la vie éternelle.", norm: 'car dieu a tant aime le monde quil a donne son fils unique afin que quiconque croit en lui ne perisse point mais quil ait la vie eternelle' },
  { book: 'Jean', chapter: 14, verse: 6, text: 'Jésus lui dit: Je suis le chemin, la vérité, et la vie. Nul ne vient au Père que par moi.', norm: 'jesus lui dit je suis le chemin la verite et la vie nul ne vient au pere que par moi' },
  { book: 'Psaumes', chapter: 23, verse: 1, text: "L'Éternel est mon berger: je ne manquerai de rien.", norm: 'leternel est mon berger je ne manquerai de rien' },
  { book: 'Psaumes', chapter: 23, verse: 4, text: "Quand je marche dans la vallée de l'ombre de la mort, je ne crains aucun mal, car tu es avec moi.", norm: 'quand je marche dans la vallee de lombre de la mort je ne crains aucun mal car tu es avec moi' },
  { book: 'Matthieu', chapter: 5, verse: 9, text: 'Heureux ceux qui procurent la paix, car ils seront appelés fils de Dieu!', norm: 'heureux ceux qui procurent la paix car ils seront appeles fils de dieu' },
  { book: 'Matthieu', chapter: 11, verse: 28, text: 'Venez à moi, vous tous qui êtes fatigués et chargés, et je vous donnerai du repos.', norm: 'venez a moi vous tous qui etes fatigues et charges et je vous donnerai du repos' },
  { book: 'Romains', chapter: 8, verse: 28, text: 'Nous savons que toutes choses concourent au bien de ceux qui aiment Dieu.', norm: 'nous savons que toutes choses concourent au bien de ceux qui aiment dieu' },
  { book: 'Philippiens', chapter: 4, verse: 13, text: 'Je puis tout par celui qui me fortifie.', norm: 'je puis tout par celui qui me fortifie' }
]

const SONGS: SongDetail[] = [
  {
    id: 1, title: 'À toi la gloire', author: 'Edmond Budry', language: 'fr', ccli: '14800',
    sections: [
      { type: 'Couplet 1', order: 1, lyrics: 'À toi la gloire, ô Ressuscité !\nÀ toi la victoire pour l’éternité !\nBrillant de lumière, l’ange est descendu,\nIl roule la pierre du tombeau vaincu.' },
      { type: 'Refrain', order: 2, lyrics: 'À toi la gloire, ô Ressuscité !\nÀ toi la victoire pour l’éternité !' },
      { type: 'Couplet 2', order: 3, lyrics: 'Vois-le paraître : c’est lui, c’est Jésus,\nTon Sauveur, ton Maître ! Oh ! ne doute plus !' },
      { type: 'Couplet 3', order: 4, lyrics: 'Craindrais-je encore ? Il vit à jamais,\nCelui que j’adore, le Prince de paix.' }
    ]
  },
  {
    id: 2, title: 'Tu es digne', author: null, language: 'fr', ccli: null,
    sections: [
      { type: 'Couplet 1', order: 1, lyrics: 'Tu es digne, Seigneur, de recevoir\nLa gloire, l’honneur et la louange.' },
      { type: 'Refrain', order: 2, lyrics: 'Saint, saint, saint est le Seigneur,\nDigne de toute adoration.' }
    ]
  }
]

let COLLECTIONS: { id: number; name: string }[] = [
  { id: 1, name: 'À toi la gloire' },
  { id: 2, name: 'AA ICC Recueil' }
]
let MEMBERSHIPS: { collectionId: number; songId: number; order: number }[] = [
  { collectionId: 1, songId: 1, order: 0 },
  { collectionId: 2, songId: 1, order: 0 },
  { collectionId: 2, songId: 2, order: 1 }
]
const collMax = (cid: number): number => Math.max(-1, ...MEMBERSHIPS.filter((m) => m.collectionId === cid).map((m) => m.order))

// Vignette SVG (mode navigateur) : un dégradé + le titre, en data-URL — simule une vraie image.
const svgThumb = (color: string, label: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='400' height='225'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${color}'/><stop offset='1' stop-color='#0a0c11'/></linearGradient></defs><rect width='400' height='225' fill='url(#g)'/><circle cx='330' cy='55' r='46' fill='rgba(255,255,255,.05)'/><title>${label}</title></svg>`
  )}`

const MEDIA: MediaItem[] = (
  [
    ...DEFAULT_BACKGROUND_ASSETS.map((bg, index) => ({
      id: 1000 + index,
      type: 'image' as const,
      title: bg.title,
      category: 'Fonds',
      color: '#14324a',
      src: defaultBackgroundPublicUrl(bg.fileName),
      // Comme l'application : la grille affiche la vignette WebP, l'aperçu le PNG entier.
      thumb: defaultBackgroundThumbPublicUrl(bg.fileName),
      usageRights: DEFAULT_BACKGROUND_LICENSE,
      tags: bg.tags
    })),
    { id: 1, type: 'image', title: 'Fond bleu nuit', category: 'Fonds', color: '#1c2e4a', usageRights: 'Domaine public', tags: ['nuit', 'fond'] },
    { id: 2, type: 'video', title: 'Boucle louange', category: 'Fonds', color: '#3a2a44', usageRights: 'Libre de droits', tags: ['louange'] },
    { id: 3, type: 'image', title: 'Bienvenue', category: 'Annonces', color: '#2a3b2e' },
    { id: 4, type: 'image', title: 'Conférence jeunes', category: 'Événements', color: '#43361f' },
    { id: 5, type: 'video', title: 'Témoignage', category: 'Prédication', color: '#26384a' },
    { id: 6, type: 'logo', title: 'Logo église', category: 'Logos', color: '#1e1e28', src: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><circle cx="100" cy="100" r="96" fill="#e5bf75"/><path d="M89 45h22v43h38v22h-38v45H89v-45H51V88h38z" fill="#172033"/></svg>')}`, usageRights: 'Exemple graphique local de démonstration' },
    { id: 7, type: 'image', title: 'Soirée prière', category: 'Événements', color: '#34253a' },
    { id: 8, type: 'image', title: 'Fond sobre', category: 'Fonds', color: '#22323a' },
    // Thème du mois de démonstration : typographie sur fond turquoise, plus large que haute (1,4:1).
    { id: 9, type: 'image', title: 'Thème du mois', category: 'Annonces', color: '#128f8f', src: MONTH_THEME_DEMO_SRC, usageRights: 'Exemple graphique local de démonstration', tags: ['thème', 'mois'] }
  ] as MediaItem[]
).map((m) => ({ ...m, src: m.src ?? svgThumb(m.color, m.title), ...(m.type === 'video' ? { poster: m.poster ?? svgThumb(m.color, m.title) } : {}) }))

const DEROULE: DerouleItem[] = [
  { id: 1, order: 1, type: 'image', label: "Image d'accueil" },
  { id: 2, order: 2, type: 'timer', label: 'Compte à rebours', duration: '10:00' },
  { id: 3, order: 3, type: 'song', label: "Chant d'ouverture — À toi la gloire" },
  { id: 4, order: 4, type: 'verse', label: 'Verset — Jean 3:16 (LSG)' },
  { id: 5, order: 5, type: 'announcement', label: 'Annonces' },
  { id: 6, order: 6, type: 'video', label: 'Vidéo — Témoignage', duration: '3:20' },
  { id: 7, order: 7, type: 'verse', label: 'Prédication', duration: '45:00' },
  { id: 8, order: 8, type: 'song', label: 'Chant final' }
]
let MOCK_COUNTDOWN_PRESETS: CountdownPreset[] = [
  { id: 1, name: 'Prédication', durationSeconds: 45 * 60, warningThresholdSeconds: 5 * 60, createdAt: '2026-07-10T10:00:00.000Z', updatedAt: '2026-07-10T10:00:00.000Z' },
  { id: 2, name: 'Louange', durationSeconds: 20 * 60, warningThresholdSeconds: 2 * 60, createdAt: '2026-07-10T09:00:00.000Z', updatedAt: '2026-07-10T09:00:00.000Z' },
  { id: 3, name: 'Annonces', durationSeconds: 5 * 60, warningThresholdSeconds: 60, createdAt: '2026-07-10T08:00:00.000Z', updatedAt: '2026-07-10T08:00:00.000Z' }
]
let MOCK_COUNTDOWN_ID = 4
let AUDIO_HISTORY: AudioSuggestionHistoryItem[] = []
let AUDIO_HISTORY_ID = 1
const MOCK_AUDIO = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='
const MOCK_TTS_VOICES: TtsVoice[] = [
  { id: 'sebastien_demo', name: 'Sébastien', category: 'professional', description: 'Narrative, chaleureuse et calme', labels: { language: 'fr', accent: 'french' } },
  { id: 'audrey_demo', name: 'Audrey', category: 'professional', description: 'Claire et naturelle', labels: { language: 'fr', accent: 'french' } },
  { id: 'koraly_demo', name: 'Koraly', category: 'professional', description: 'Expressive et engageante', labels: { language: 'fr', accent: 'french' } }
]
let MOCK_TTS_GENERATIONS: TtsGeneration[] = []
let MOCK_TTS_ID = 1
let MOCK_TTS_SAMPLES: TtsVoiceSample[] = [
  { id: 1, name: 'Sébastien - Pro French Voice - Narrative, warm, calm', fileName: 'Sébastien.mp3', createdAt: new Date().toISOString(), src: MOCK_AUDIO },
  { id: 2, name: 'Audrey', fileName: 'Audrey.mp3', createdAt: new Date().toISOString(), src: MOCK_AUDIO },
  { id: 3, name: 'Koraly - Expressive and Engaging', fileName: 'Koraly.mp3', createdAt: new Date().toISOString(), src: MOCK_AUDIO }
]
let MOCK_POLL_SERVER: PollServerState = {
  active: false,
  open: false,
  url: null,
  eventsUrl: null,
  question: '',
  options: [],
  total: 0,
  startedAt: null,
  localOnly: false
}

const SETTINGS: AppSettingsView = {
  appLanguage: 'Français',
  bibleLanguage: 'Français',
  defaultVersion: 'LSG',
  theme: 'Studio',
  projectionScreen: '2',
  returnScreen: null,
  defaultProjectionBackgroundId: null,
  defaultProjectionScrim: 0.45,
  defaultHomeBackgroundId: null,
  defaultHomeScrim: 0.45,
  defaultReturnBackgroundId: null,
  defaultReturnScrim: 0.45,
  defaultReturnHomeBackgroundId: null,
  defaultReturnHomeScrim: 0.45,
  verseLineBreak: false,
  mediaFolder: '…/ImpactParoleLive/medias',
  referenceStyle: { ...DEFAULT_REFERENCE_STYLE },
  timerStyle: normalizeTimerStyle(null),
  churchBrand: { ...DEFAULT_CHURCH_BRAND }
}

// Catalogue des 66 livres (nom FR + nombre de chapitres), pour le navigateur en mode navigateur.
const BOOK_DATA: [string, number][] = [
  ['Genèse', 50], ['Exode', 40], ['Lévitique', 27], ['Nombres', 36], ['Deutéronome', 34],
  ['Josué', 24], ['Juges', 21], ['Ruth', 4], ['1 Samuel', 31], ['2 Samuel', 24], ['1 Rois', 22], ['2 Rois', 25],
  ['1 Chroniques', 29], ['2 Chroniques', 36], ['Esdras', 10], ['Néhémie', 13], ['Esther', 10],
  ['Job', 42], ['Psaumes', 150], ['Proverbes', 31], ['Ecclésiaste', 12], ['Cantique des cantiques', 8],
  ['Ésaïe', 66], ['Jérémie', 52], ['Lamentations', 5], ['Ézéchiel', 48], ['Daniel', 12],
  ['Osée', 14], ['Joël', 3], ['Amos', 9], ['Abdias', 1], ['Jonas', 4], ['Michée', 7], ['Nahum', 3],
  ['Habacuc', 3], ['Sophonie', 3], ['Aggée', 2], ['Zacharie', 14], ['Malachie', 4],
  ['Matthieu', 28], ['Marc', 16], ['Luc', 24], ['Jean', 21], ['Actes', 28],
  ['Romains', 16], ['1 Corinthiens', 16], ['2 Corinthiens', 13], ['Galates', 6], ['Éphésiens', 6],
  ['Philippiens', 4], ['Colossiens', 4], ['1 Thessaloniciens', 5], ['2 Thessaloniciens', 3],
  ['1 Timothée', 6], ['2 Timothée', 4], ['Tite', 3], ['Philémon', 1], ['Hébreux', 13], ['Jacques', 5],
  ['1 Pierre', 5], ['2 Pierre', 3], ['1 Jean', 5], ['2 Jean', 1], ['3 Jean', 1], ['Jude', 1], ['Apocalypse', 22]
]
const bookGroup = (order: number): string =>
  order <= 5 ? 'pentateuque' : order <= 17 ? 'historiques' : order <= 22 ? 'poetiques'
    : order <= 39 ? 'prophetes' : order <= 43 ? 'evangiles' : order === 44 ? 'actes'
      : order <= 65 ? 'epitres' : 'apocalypse'
const BOOKS: BibleBook[] = BOOK_DATA.map(([name, chapters], i) => ({
  id: i + 1, osis: String(i + 1), name, chapters, group: bookGroup(i + 1)
}))

const norm = normalizeBibleBookLookup

function parseVerseSpec(spec: string): number[] {
  const out: number[] = []
  for (const part of spec.split(/[;,]/)) {
    const p = part.trim()
    if (!p) continue
    const r = p.match(/^(\d+)\s*[-–]\s*(\d+)$/)
    if (r) {
      let a = Number(r[1]); let b = Number(r[2])
      if (a > b) [a, b] = [b, a]
      for (let v = a; v <= b && v - a < 300; v++) out.push(v)
    } else if (/^\d+$/.test(p)) out.push(Number(p))
  }
  return [...new Set(out)].sort((a, b) => a - b)
}

function mockSearchReference(query: string): VerseResult[] {
  const code = 'LSG'
  const mk = (v: V, score = 100): VerseResult => ({
    reference: `${v.book} ${v.chapter}:${v.verse}`,
    versionCode: code,
    text: v.text,
    book: v.book,
    chapter: v.chapter,
    verse: v.verse,
    score
  })
  const ref = query.trim().match(/^\s*([1-3]?\s?[\p{L}]+)\s+(\d+)(?:\s*(?:[:.]|v)\s*([\d;,\s–-]+))?\s*$/iu)
  if (ref) {
    const b = norm(ref[1])
    const ch = Number(ref[2])
    const verses = ref[3] ? parseVerseSpec(ref[3]) : null
    const book = BOOKS.find((bk) => norm(bk.name).startsWith(b))
    const source = book
      ? mockChapterVerses(book.id, ch).map((v) => ({ book: v.book, chapter: v.chapter, verse: v.verse, text: v.text, norm: norm(v.text) }))
      : DEMO.filter((v) => norm(v.book).startsWith(b) && v.chapter === ch)
    const hits = source.filter((v) => !verses || !verses.length || verses.includes(v.verse))
    if (hits.length) return hits.map((v) => mk(v, 100))
  }
  return []
}

function mockSearch(query: string): VerseResult[] {
  const byRef = mockSearchReference(query)
  if (byRef.length) return byRef
  const code = 'LSG'
  const mk = (v: V, score = 100): VerseResult => ({
    reference: `${v.book} ${v.chapter}:${v.verse}`,
    versionCode: code,
    text: v.text,
    book: v.book,
    chapter: v.chapter,
    verse: v.verse,
    score
  })
  const tokens = norm(query).split(' ').filter((t) => t.length > 1)
  if (!tokens.length) return []
  const q = norm(query)
  const occurrenceCount = (text: string, token: string): number => text.split(token).length - 1
  return DEMO
    .filter((v) => tokens.every((t) => v.norm.includes(t)))
    .map((v) => {
      const occurrences = tokens.reduce((sum, t) => sum + occurrenceCount(v.norm, t), 0)
      const score = Math.min(100, 55 + tokens.length * 8 + occurrences * 4 + (v.norm.includes(q) ? 20 : 0))
      return mk(v, score)
    })
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
}

function mockChapterVerses(bookId: number, chapter: number): VerseResult[] {
  const book = BOOKS.find((b) => b.id === bookId)
  if (!book) return []
  const real = DEMO.filter((v) => v.book === book.name && v.chapter === chapter)
  const count = Math.max(12 + ((chapter * 7) % 18), ...real.map((v) => v.verse)) // démo : nombre de versets simulé
  return Array.from({ length: count }, (_, i) => ({
    reference: `${book.name} ${chapter}:${i + 1}`,
    versionCode: 'LSG',
    text: real.find((v) => v.verse === i + 1)?.text ?? `${book.name} ${chapter}:${i + 1} — texte complet affiché dans l'application (mode navigateur : démonstration).`,
    book: book.name,
    chapter,
    verse: i + 1
  }))
}

function createBrowserMock(): Api {
  const storage = (() => { try { return typeof window !== 'undefined' ? window.localStorage : undefined } catch { return undefined } })()
  const deroule = createMockDerouleRepository(DEROULE, storage)
  const imageStudio = createImageStudioMock(MEDIA, storage)
  const settings = createMockSettings(SETTINGS, storage)
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ipl-projection') : null
  const ctrl = mkChannel<VideoControl>('ipl-control')
  const bgc = mkChannel<ProjectionBackground>('ipl-bg')
  const rbgc = mkChannel<ProjectionBackground>('ipl-return-bg')
  const thc = mkChannel<ThemePayload>('ipl-theme')
  const rsc = mkChannel<ReferenceStyle>('ipl-reference-style')
  const tsc = mkChannel<TimerDisplayStyle>('ipl-timer-style')
  const cbc = mkChannel<ProjectedChurchBrand>('ipl-church-brand')
  const ret = mkChannel<ReturnTimer>('ipl-return')
  const retc = mkChannel<ProjectionPayload | null>('ipl-return-content')
  return {
    bible: {
      versions: async () => VERSIONS,
      searchReference: async (q: string) => mockSearchReference(q),
      search: async (q: string) => mockSearch(q),
      books: async () => BOOKS,
      chapterVerses: async (_versionId: number, bookId: number, chapter: number) => mockChapterVerses(bookId, chapter),
      compare: async (query: string): Promise<VerseComparison[]> => {
        const ref = query.trim().match(/^\s*([1-3]?\s?[\p{L}]+)\s+(\d+)(?:\s*[:.]\s*([\d;,\s–-]+))?\s*$/u)
        if (!ref) return []
        const b = norm(ref[1]); const ch = Number(ref[2])
        const verses = ref[3] ? parseVerseSpec(ref[3]) : [1]
        const out: VerseComparison[] = []
        for (const vn of verses.length ? verses : [1]) {
          const hit = DEMO.find((v) => norm(v.book).startsWith(b) && v.chapter === ch && v.verse === vn)
          if (!hit) continue
          out.push({ reference: `${hit.book} ${ch}:${vn}`, rows: VERSIONS.map((ver) => ({ versionCode: ver.code, language: ver.language, text: hit.text })) })
        }
        return out
      },
      import: async () => ({ ok: false, message: "Import de Bible disponible dans l'app Electron (fichier OSIS/Zefania/JSON)." }),
      // Le jeu de démo est en mémoire : rien à préparer.
      importStatus: async () => ({ state: 'done', done: 0, total: 0, current: null, revision: 0 }),
      onImportStatus: () => () => {}
    },
    service: {
      current: async () => deroule.currentService()
    },
    backup: {
      create: async () => ({ ok: true, message: 'Sauvegarde simulée (mode navigateur). En Electron : copie du fichier SQLite.' }),
      restore: async () => ({ ok: true, message: 'Restauration simulée (mode navigateur).' })
    },
    songs: {
      list: async (q?: string): Promise<Song[]> => {
        const items = SONGS.map(({ sections, ...s }) => s)
        if (!q?.trim()) return items
        const n = norm(q)
        return items.filter((s) => norm(s.title).includes(n))
      },
      get: async (id: number): Promise<SongDetail | null> => SONGS.find((s) => s.id === id) ?? null,
      create: async (title: string): Promise<SongDetail> => {
        const song: SongDetail = {
          id: Math.max(0, ...SONGS.map((s) => s.id)) + 1,
          title: title || 'Nouveau chant',
          author: null,
          language: 'fr',
          ccli: null,
          sections: [{ type: 'Couplet 1', order: 1, lyrics: '' }]
        }
        SONGS.push(song)
        return song
      },
      save: async (song: SongDetail): Promise<SongDetail> => {
        const i = SONGS.findIndex((s) => s.id === song.id)
        if (i >= 0) SONGS[i] = song
        else SONGS.push(song)
        return song
      },
      remove: async (id: number): Promise<void> => {
        const i = SONGS.findIndex((s) => s.id === id)
        if (i >= 0) SONGS.splice(i, 1)
      },
      importFile: async (): Promise<SongDetail | null> => {
        const song: SongDetail = {
          id: Math.max(0, ...SONGS.map((s) => s.id)) + 1,
          title: 'Amazing Grace (importé)', author: 'John Newton', language: 'en', ccli: null,
          sections: [
            { type: 'Couplet 1', order: 1, lyrics: 'Amazing grace how sweet the sound\nThat saved a wretch like me' },
            { type: 'Refrain', order: 2, lyrics: 'Praise God\nPraise God' }
          ]
        }
        SONGS.push(song)
        return song
      },
      exportFile: async (): Promise<{ ok: boolean; message: string }> => ({ ok: true, message: 'Export OpenLyrics simulé (mode navigateur). En Electron : fichier .xml enregistré.' }),
      collections: async (id: number): Promise<number[]> => MEMBERSHIPS.filter((m) => m.songId === id).map((m) => m.collectionId),
      setCollections: async (id: number, ids: number[]): Promise<void> => {
        MEMBERSHIPS = MEMBERSHIPS.filter((m) => m.songId !== id)
        for (const cid of ids) MEMBERSHIPS.push({ collectionId: cid, songId: id, order: collMax(cid) + 1 })
      }
    },
    collections: {
      list: async (): Promise<SongCollection[]> => COLLECTIONS.map((c) => ({ ...c, count: MEMBERSHIPS.filter((m) => m.collectionId === c.id).length })),
      create: async (name: string): Promise<SongCollection> => {
        const id = Math.max(0, ...COLLECTIONS.map((c) => c.id)) + 1
        const c = { id, name: name.trim() || 'Nouveau recueil' }
        COLLECTIONS.push(c)
        return { ...c, count: 0 }
      },
      rename: async (id: number, name: string): Promise<void> => {
        const c = COLLECTIONS.find((x) => x.id === id)
        if (c) c.name = name.trim() || c.name
      },
      remove: async (id: number): Promise<void> => {
        COLLECTIONS = COLLECTIONS.filter((c) => c.id !== id)
        MEMBERSHIPS = MEMBERSHIPS.filter((m) => m.collectionId !== id)
      },
      songs: async (id: number): Promise<Song[]> => {
        const ord = new Map(MEMBERSHIPS.filter((m) => m.collectionId === id).map((m) => [m.songId, m.order]))
        return SONGS.filter((s) => ord.has(s.id)).sort((a, b) => (ord.get(a.id) ?? 0) - (ord.get(b.id) ?? 0)).map(({ sections, ...s }) => s)
      },
      add: async (collectionId: number, songId: number): Promise<void> => {
        if (MEMBERSHIPS.some((m) => m.collectionId === collectionId && m.songId === songId)) return
        MEMBERSHIPS.push({ collectionId, songId, order: collMax(collectionId) + 1 })
      },
      reorder: async (collectionId: number, songIds: number[]): Promise<void> => {
        songIds.forEach((sid, i) => {
          const m = MEMBERSHIPS.find((x) => x.collectionId === collectionId && x.songId === sid)
          if (m) m.order = i
        })
      }
    },
    media: {
      generatePoster: async (id: number): Promise<MediaItem | null> => {
        const item = MEDIA.find((media) => media.id === id)
        if (!item) return null
        if (item.type === 'video') {
          item.poster = item.poster ?? svgThumb(item.color, item.title)
          item.posterStatus = 'ready'
        }
        return { ...item }
      },
      list: async (category?: string): Promise<MediaItem[]> =>
        !category || category === 'Tous' ? MEDIA : MEDIA.filter((m) => m.category === category),
      import: async (): Promise<MediaItem[]> => {
        const palette = ['#1c2e4a', '#3a2a44', '#2a3b2e', '#26384a', '#34253a']
        const id = Math.max(0, ...MEDIA.map((m) => m.id)) + 1
        const color = palette[id % palette.length]
        const item: MediaItem = { id, type: 'image', title: `Image importée ${id}`, category: 'Fonds', color, src: svgThumb(color, `Image importée ${id}`) }
        MEDIA.unshift(item)
        return [item]
      },
      update: async (id: number, patch: MediaPatch): Promise<MediaItem | null> => {
        const m = MEDIA.find((x) => x.id === id)
        if (!m) return null
        if (patch.category !== undefined) m.category = patch.category
        if (patch.tags !== undefined) m.tags = patch.tags
        if (patch.usageRights !== undefined) m.usageRights = patch.usageRights
        return m
      },
      remove: async (id: number): Promise<boolean> => {
        const i = MEDIA.findIndex((m) => m.id === id)
        if (i < 0) return false
        MEDIA.splice(i, 1)
        return true
      },
      mostUsedBackground: async (): Promise<MediaItem | null> => mockMostUsedBackground(MEDIA, SETTINGS),
      // Vignettes de démonstration : data: URL SVG, lisibles dans un canvas comme le PNG du main.
      posterData: async (id: number): Promise<string | null> => {
        const item = MEDIA.find((media) => media.id === id)
        return item?.type === 'video' ? item.poster ?? null : null
      },
      // Images de démonstration servies par la même origine : le canvas les lit sans data: URL.
      imageData: async (id: number): Promise<string | null> => {
        const item = MEDIA.find((media) => media.id === id)
        return item?.type === 'image' ? item.src ?? null : null
      }
    },
    ai: {
      ...imageStudio,
      status: async (): Promise<AiStatus> => ({
        configured: DEMO_REALTIME,
        textModel: DEMO_REALTIME ? 'gpt-5.6-terra' : 'browser-only',
        imageModel: 'mock-svg',
        transcriptionModel: 'browser-only',
        realtimeTranscriptionModel: DEMO_REALTIME ? 'gpt-realtime-whisper' : 'browser-only'
      }),
      generateImage: async (request: AiImageRequest): Promise<AiImageResult> => {
        const v = buildMockVisual(request)
        return { ...v, model: 'mock-svg' }
      },
      transcribeAudio: async (_request: AiTranscriptionRequest): Promise<AiTranscriptionResult> => ({
        text: '',
        model: 'browser-only'
      }),
      enhanceTtsText: async (request: AiTtsEnhanceRequest): Promise<AiTtsEnhanceResult> => {
        const source = request.text.trim()
        const useTags = request.provider === 'elevenlabs' && request.modelId === 'eleven_v3'
        return {
          text: useTags
            ? `[excited] ${source}\n\n[thoughtful] Ensemble, préparons-nous à vivre ce moment.`
            : source.replace(/([.!?])\s+/g, '$1\n\n'),
          summary: useTags
            ? 'Intentions expressives ajoutées pour Eleven v3.'
            : 'Respirations et ponctuation adaptées au moteur local.',
          tags: useTags ? ['[excited]', '[thoughtful]'] : [],
          mode: useTags ? 'audio_tags' : 'natural_punctuation',
          model: 'gpt-5.6-terra'
        }
      },
      createRealtimeTranscriptionToken: async (
        _request?: AiRealtimeTranscriptionTokenRequest
      ): Promise<AiRealtimeTranscriptionToken> => {
        throw new Error('OpenAI Realtime indisponible dans le mode navigateur.')
      }
    },
    tts: {
      status: async (): Promise<TtsStatus> => ({
        configured: true,
        elevenLabsConfigured: true,
        defaultProvider: 'local',
        defaultModel: 'chatterbox_multilingual_v3',
        outputFormat: 'wav_24000',
        local: {
          configured: true,
          engine: 'chatterbox',
          model: 'chatterbox_multilingual_v3',
          device: 'cpu',
          message: 'Moteur local prêt sur CPU.'
        },
        models: [
          { id: 'chatterbox_multilingual_v3', provider: 'local', name: 'IA locale multilingue', description: 'Clone la voix sans clé API.', maxCharacters: 2_000 },
          { id: 'eleven_multilingual_v2', provider: 'elevenlabs', name: 'Qualité multilingue', description: 'Rendu naturel et stable.', maxCharacters: 10_000 },
          { id: 'eleven_flash_v2_5', provider: 'elevenlabs', name: 'Rapide', description: 'Faible latence.', maxCharacters: 40_000 },
          { id: 'eleven_v3', provider: 'elevenlabs', name: 'Expressif', description: 'Interprétation riche.', maxCharacters: 5_000 }
        ]
      }),
      voices: async (): Promise<TtsVoice[]> => MOCK_TTS_VOICES,
      history: async (limit = 100): Promise<TtsGeneration[]> => MOCK_TTS_GENERATIONS.slice(0, limit),
      generate: async (request: TtsGenerateRequest): Promise<TtsGeneration> => {
        const item: TtsGeneration = {
          id: MOCK_TTS_ID++,
          provider: request.provider === 'local' ? 'local' : 'elevenlabs',
          text: request.text.trim(),
          voiceId: request.voiceId,
          voiceName: request.voiceName,
          modelId: request.modelId,
          settings: { ...request.settings },
          createdAt: new Date().toISOString(),
          src: MOCK_AUDIO
        }
        MOCK_TTS_GENERATIONS = [item, ...MOCK_TTS_GENERATIONS]
        return item
      },
      export: async (): Promise<ActionResult> => ({ ok: true, message: 'Export MP3 simulé.' }),
      remove: async (id: number): Promise<boolean> => {
        const before = MOCK_TTS_GENERATIONS.length
        MOCK_TTS_GENERATIONS = MOCK_TTS_GENERATIONS.filter((item) => item.id !== id)
        return MOCK_TTS_GENERATIONS.length < before
      },
      samples: async (): Promise<TtsVoiceSample[]> => MOCK_TTS_SAMPLES,
      importSamples: async (): Promise<TtsVoiceSample[]> => {
        const id = Math.max(0, ...MOCK_TTS_SAMPLES.map((sample) => sample.id)) + 1
        const sample: TtsVoiceSample = {
          id,
          name: 'Nouvel aperçu vocal',
          fileName: 'apercu.mp3',
          createdAt: new Date().toISOString(),
          src: MOCK_AUDIO
        }
        MOCK_TTS_SAMPLES = [sample, ...MOCK_TTS_SAMPLES]
        return [sample]
      },
      removeSample: async (id: number): Promise<boolean> => {
        const before = MOCK_TTS_SAMPLES.length
        MOCK_TTS_SAMPLES = MOCK_TTS_SAMPLES.filter((sample) => sample.id !== id)
        return MOCK_TTS_SAMPLES.length < before
      }
    },
    audioHistory: {
      list: async (limit = 100): Promise<AudioSuggestionHistoryItem[]> =>
        AUDIO_HISTORY.slice(0, Math.max(1, Math.min(500, limit))),
      record: async (items: AudioSuggestionDraft[]): Promise<AudioSuggestionHistoryItem[]> => {
        const createdAt = new Date().toISOString()
        const added = items.slice(0, 8).map((item) => ({
          ...item,
          id: AUDIO_HISTORY_ID++,
          status: 'detected' as const,
          createdAt
        }))
        AUDIO_HISTORY = [...added.slice().reverse(), ...AUDIO_HISTORY].slice(0, 500)
        return added
      },
      updateStatus: async (id: number, status: AudioSuggestionStatus): Promise<AudioSuggestionHistoryItem | null> => {
        const item = AUDIO_HISTORY.find((candidate) => candidate.id === id)
        if (!item) return null
        item.status = status
        return item
      },
      clear: async (): Promise<void> => { AUDIO_HISTORY = [] }
    },
    polls: {
      start: async (request: PollServerStartRequest): Promise<PollServerState> => {
        MOCK_POLL_SERVER = {
          active: true,
          open: true,
          url: 'http://192.168.1.42:43120/p/demo-token',
          eventsUrl: 'http://192.168.1.42:43120/api/events/demo-token',
          question: request.question,
          options: request.options.map((option) => ({ ...option })),
          total: request.options.reduce((sum, option) => sum + option.votes, 0),
          startedAt: new Date().toISOString(),
          localOnly: false
        }
        return structuredClone(MOCK_POLL_SERVER)
      },
      status: async (): Promise<PollServerState> => structuredClone(MOCK_POLL_SERVER),
      close: async (): Promise<PollServerState> => {
        MOCK_POLL_SERVER.open = false
        return structuredClone(MOCK_POLL_SERVER)
      },
      reopen: async (): Promise<PollServerState> => {
        if (MOCK_POLL_SERVER.active) {
          MOCK_POLL_SERVER.open = true
          MOCK_POLL_SERVER.archivePath = undefined
        }
        return structuredClone(MOCK_POLL_SERVER)
      },
      stop: async (): Promise<void> => {
        MOCK_POLL_SERVER = {
          active: false,
          open: false,
          url: null,
          eventsUrl: null,
          question: '',
          options: [],
          total: 0,
          startedAt: null,
          localOnly: false
        }
      },
      adjustVote: async (optionId: number, delta: number): Promise<PollServerState> => {
        const option = MOCK_POLL_SERVER.options.find((candidate) => candidate.id === optionId)
        if (option) option.votes = Math.max(0, option.votes + delta)
        MOCK_POLL_SERVER.total = MOCK_POLL_SERVER.options.reduce((sum, candidate) => sum + candidate.votes, 0)
        return structuredClone(MOCK_POLL_SERVER)
      },
      reset: async (): Promise<PollServerState> => {
        MOCK_POLL_SERVER.options.forEach((option) => { option.votes = 0 })
        MOCK_POLL_SERVER.total = 0
        return structuredClone(MOCK_POLL_SERVER)
      },
      deleteArchive: async (): Promise<PollServerState> => {
        MOCK_POLL_SERVER.archivePath = undefined
        return structuredClone(MOCK_POLL_SERVER)
      },
      export: async (format: 'json' | 'csv'): Promise<ActionResult> => ({
        ok: true,
        message: `Export ${format.toUpperCase()} simulé.`
      })
    },
    capture: {
      sources: async (_kind: 'screen' | 'window'): Promise<DesktopCaptureSource[]> => []
    },
    broadcast: {
      start: async () => ({ url: 'http://127.0.0.1:0/demo', token: 'demo' }),
      stop: async () => undefined,
      offers: async () => [],
      answer: async () => false
    },
    deroule: {
      current: async () => deroule.current(),
      document: async () => deroule.document(),
      save: async (items: DerouleItem[], serviceId?: number) => deroule.save(items, serviceId),
      library: async () => deroule.library(),
      selectService: async (id: number) => deroule.selectService(id),
      duplicateService: async (title: string) => deroule.duplicateService(title),
      saveTemplate: async (name: string) => deroule.saveTemplate(name),
      createFromTemplate: async (templateId: number, title: string) => deroule.createFromTemplate(templateId, title),
      removeTemplate: async (id: number) => deroule.removeTemplate(id)
    },
    timers: {
      list: async (): Promise<CountdownPreset[]> => MOCK_COUNTDOWN_PRESETS,
      create: async (draft: CountdownPresetDraft): Promise<CountdownPreset> => {
        const now = new Date().toISOString()
        const preset: CountdownPreset = {
          id: MOCK_COUNTDOWN_ID++,
          name: draft.name.trim(),
          durationSeconds: draft.durationSeconds,
          warningThresholdSeconds: draft.warningThresholdSeconds,
          createdAt: now,
          updatedAt: now
        }
        MOCK_COUNTDOWN_PRESETS = [preset, ...MOCK_COUNTDOWN_PRESETS]
        return preset
      },
      remove: async (id: number): Promise<boolean> => {
        const before = MOCK_COUNTDOWN_PRESETS.length
        MOCK_COUNTDOWN_PRESETS = MOCK_COUNTDOWN_PRESETS.filter((preset) => preset.id !== id)
        return MOCK_COUNTDOWN_PRESETS.length < before
      }
    },
    settings: {
      // Thèmes de l'utilisateur mémorisés dans le navigateur ; le reste des réglages en mémoire.
      get: settings.get,
      save: settings.save
    },
    projection: {
      show: async (payload: ProjectionPayload) => {
        channel?.postMessage(payload)
        try { localStorage.setItem('ipl-last', JSON.stringify(payload)) } catch { /* ignore */ }
        return true
      },
      onUpdate: (cb) => {
        const handler = (e: MessageEvent): void => cb(e.data as ProjectionPayload)
        channel?.addEventListener('message', handler)
        // Restaure le dernier contenu ; sans historique, la sortie reste sur l'accueil vide.
        const last = (() => { try { return localStorage.getItem('ipl-last') } catch { return null } })()
        setTimeout(
          () => cb(last ? (JSON.parse(last) as ProjectionPayload) : { kind: 'home' }),
          50
        )
        return () => channel?.removeEventListener('message', handler)
      },
      control: ctrl.send,
      onControl: ctrl.on,
      setBackground: bgc.send,
      onBackground: bgc.on,
      setTheme: thc.send,
      onTheme: thc.on,
      setReferenceStyle: rsc.send,
      onReferenceStyle: rsc.on,
      setTimerStyle: tsc.send,
      onTimerStyle: tsc.on,
      setChurchBrand: cbc.send,
      onChurchBrand: cbc.on
    },
    returnScreen: {
      setTimer: ret.send,
      onTimer: ret.on,
      setContent: retc.send,
      onContent: retc.on,
      setBackground: rbgc.send,
      onBackground: rbgc.on
    },
    screens: {
      list: async () => [
        { id: 1, label: 'Moniteur 1', width: 1920, height: 1080, primary: true },
        { id: 2, label: 'Moniteur 2', width: 1920, height: 1080, primary: false },
        { id: 3, label: 'Moniteur 3', width: 1280, height: 720, primary: false }
      ],
      setProjection: async () => undefined,
      setMirror: async () => undefined,
      setReturn: async () => undefined
    }
  }
}

export const isElectron = typeof window !== 'undefined' && !!window.api
export const api: Api = isElectron ? window.api : createBrowserMock()
