import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { api } from '@/lib/api'
import { paginate, pageReference } from '@/lib/pagination'
import { paginateSongItem, paginateSongNavigator, type SongPage } from '@/lib/songPagination'
import { addToDeroule, derouleErrorKey, updateDerouleItem } from '@/lib/deroule'
import { LangContext, toLang, translate, type Lang, type Translator } from '@/lib/i18n'
import { applyTheme, customThemeRef, getCustomThemes, resolveTheme, resolveThemeRef, setCustomThemes, storedTheme, subscribeCustomThemes, THEMES } from '@/lib/theme'
import { getReturnTimer, subscribeReturnTimer } from '@/lib/returnbus'
import { returnContentOf } from '@/lib/returncontent'
import { DEFAULT_EMPHASIS_COLOR, emphasisSet } from '@/lib/emphasis'
import { TimerProvider } from '@/lib/timer'
import { useLivePollProjection } from '@/lib/useLivePollProjection'
import { backgroundFromSettings } from '@/lib/backgrounds'
import { readStored, writeStored } from '@/lib/safeStorage'
import { projectionBackgroundBus, returnBackgroundBus, setProjectionBackground, setReturnBackground } from '@/lib/outputBackgrounds'
import { applyReferenceStyle } from '@/lib/referenceStyleBus'
import { applyTimerStyle } from '@/lib/timerStyleBus'
import { applyChurchBrand } from '@/lib/churchBrandBus'
import { tabListKeyDown } from '@/lib/ariaTabs'
import { verseLayoutClass, type VerseLayoutSource } from '@/lib/verseLayout'
import type { AppSettingsView, DerouleItem, MediaItem, ProjectionBackground, VerseLine, ProjectionPayload } from '@shared/types'
import { slideFromPayload, type Slide, type Stage, type SongNavigator } from './stage'
import BibleScreenComponent from './screens/BibleScreen'
import { deferredScreen, ScreenBoundary } from './DeferredScreen'
import OutputSelector from './OutputSelector'
import { MonitorChurchBrand, ProjectionMonitorFrame, ReturnPreview, SlideBox, slideContent } from './monitors'
import { NAV_WIDTH_EXPANDED_MIN, NAV_WIDTH_MAX, navGridColumns, useNavLayout } from './useNavLayout'
import { useFlash } from './useFlash'

// Écrans mémoïsés (les écrans différés le sont dans deferredScreen) : un changement d'état de la
// coquille (mot mis en valeur, onglet du dock, page en direct…) ne re-rend pas l'écran actif.
// Leurs props doivent donc rester stables : `stage` et les rappels ci-dessous (useCallback / refs).
const BibleScreen = memo(BibleScreenComponent)

const ChantsScreen = deferredScreen(() => import('./screens/ChantsScreen'))
const MediasScreen = deferredScreen(() => import('./screens/MediasScreen'))
const DerouleScreen = deferredScreen(() => import('./screens/DerouleScreen'))
const MinuteursScreen = deferredScreen(() => import('./screens/MinuteursScreen'))
const IAAudioScreen = deferredScreen(() => import('./screens/IAAudioScreen'))
const TTSScreen = deferredScreen(() => import('./screens/TTSScreen'))
const IAImagesScreen = deferredScreen(() => import('./screens/IAImagesScreen'))
const CaptationScreen = deferredScreen(() => import('./screens/CaptationScreen'))
const SondagesScreen = deferredScreen(() => import('./screens/SondagesScreen'))
const ProjectionScreen = deferredScreen(() => import('./screens/ProjectionScreen'))
const DirectScreen = deferredScreen(() => import('./screens/DirectScreen'))
const ParametresScreen = deferredScreen(() => import('./screens/ParametresScreen'))

// Navigation groupée par sections. Libellés via i18n (clés `nav.<id>` et `navsec.<key>`).
const NAV_SECTIONS = [
  { titleKey: 'navsec.content', items: [
    { id: 'bible', icon: 'ti-book' },
    { id: 'chants', icon: 'ti-music' },
    { id: 'medias', icon: 'ti-photo' },
    { id: 'deroule', icon: 'ti-list-check' }
  ] },
  { titleKey: 'navsec.ia', items: [
    { id: 'audio', icon: 'ti-microphone' },
    { id: 'tts', icon: 'ti-wave-sine' },
    { id: 'visuels', icon: 'ti-sparkles' },
    { id: 'captation', icon: 'ti-microphone-2' },
    { id: 'sondages', icon: 'ti-chart-bar' }
  ] },
  { titleKey: 'navsec.live', items: [
    { id: 'direct', icon: 'ti-device-desktop-share' },
    { id: 'minuteurs', icon: 'ti-clock-hour-4' },
    { id: 'projection', icon: 'ti-device-tv' }
  ] },
  { titleKey: 'navsec.system', items: [
    { id: 'parametres', icon: 'ti-settings' }
  ] }
] as const

/** Couleurs du surlignage, chacune avec son nom traduit (clé `app.emphColor.<nom>`) pour les lecteurs d'écran. */
const EMPH_SWATCHES = [
  { color: DEFAULT_EMPHASIS_COLOR, name: 'gold' },
  { color: '#5aa6ff', name: 'blue' },
  { color: '#22e0ad', name: 'turquoise' },
  { color: '#ff7a6b', name: 'coral' },
  { color: '#7ee081', name: 'green' },
  { color: '#ffffff', name: 'white' }
] as const
const EMPH_COLORS: string[] = EMPH_SWATCHES.map((swatch) => swatch.color)
/** Onglets du dock des sorties, dans l'ordre de la barre (navigation aux flèches). */
const MONITOR_TARGETS = ['assembly', 'pastor'] as const
type PerPage = number | 'auto'
type VersePager = { verses: VerseLine[]; pages: VerseLine[][]; reference: string; emphasis?: string[]; emphasisColor?: string; idx: number }
type SongPager = { items: SongPage[]; idx: number; sections: SongNavigator['items'] }

function slideForVersePage(p: Omit<VersePager, 'idx'>, idx: number): Slide {
  const pageVerses = p.pages[idx] ?? []
  const text = pageVerses.map((v) => `${v.n} ${v.text}`).join(' ')
  return {
    title: pageReference(p.reference, pageVerses, idx, p.pages.length),
    text,
    verses: pageVerses,
    emphasis: p.emphasis,
    emphasisColor: p.emphasisColor
  }
}

/** Champs sans saisie de texte : un raccourci lettre (H/B/M) y reste actif après un réglage. */
const TOGGLE_INPUT_TYPES = new Set(['range', 'checkbox', 'radio'])

/**
 * Indique si un raccourci global provient d'une zone où l'utilisateur saisit du texte.
 * `letterShortcut` : les curseurs, cases et boutons radio ne comptent pas comme saisie
 * (Entrée et PageUp/PageDown, eux, gardent tout champ comme zone de saisie).
 */
export function isTextEntryEvent(event: KeyboardEvent, { letterShortcut = false }: { letterShortcut?: boolean } = {}): boolean {
  return event.composedPath().some((target) => {
    if (!(target instanceof HTMLElement)) return false
    if (letterShortcut && target instanceof HTMLInputElement && TOGGLE_INPUT_TYPES.has(target.type)) return false
    const contentEditable = target.getAttribute('contenteditable')
    return /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable || (contentEditable != null && contentEditable !== 'false')
  })
}

/**
 * Contrôles qui gardent leur action native pour Entrée (activer, ouvrir un volet, lire un média) :
 * le raccourci global « Entrée = Projeter » ne s'y applique pas.
 */
const NATIVE_ENTER_CONTROLS = [
  'button', 'a', 'summary', 'audio', 'video',
  '[role="button"]', '[role="link"]', '[role="tab"]', '[role="radio"]', '[role="checkbox"]',
  '[role="switch"]', '[role="menuitem"]', '[role="menuitemradio"]', '[role="menuitemcheckbox"]'
].join(', ')

/** Indique si Entrée sur `target` revient au contrôle lui-même (et non au raccourci Projeter). */
export function isNativeEnterTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(NATIVE_ENTER_CONTROLS) != null
}

/** Type d'élément de déroulé d'un contenu projetable (icône et libellé corrects dans le déroulé). */
export function derouleTypeOf(payload: ProjectionPayload): DerouleItem['type'] {
  switch (payload.kind) {
    case 'verse': return 'verse'
    case 'song': return 'song'
    case 'image': return payload.mediaType === 'video' ? 'video' : 'image'
    case 'timer': return 'timer'
    case 'black': return 'black'
    default: return 'announcement'
  }
}

/**
 * Fond du moniteur « En direct » assemblée, selon les règles de la fenêtre de projection
 * (Projection.tsx) : fond d'accueil pour H, aucun fond derrière un écran noir/vide, un média
 * ou une fenêtre partagée, sinon le fond de projection courant.
 */
function liveAssemblyBackground(payload: ProjectionPayload | null, slide: Slide | null, projectionBg: ProjectionBackground): ProjectionBackground | undefined {
  if (payload?.kind === 'home') return payload.background ?? projectionBg
  if (payload && ['black', 'blank', 'image', 'liveCapture'].includes(payload.kind)) return undefined
  return slide?.media ? undefined : projectionBg
}

export default function App(): JSX.Element {
  const [tab, setTabState] = useState<string>('bible')
  // Quitter Captation démonte l'écran et coupe la prise/diffusion en cours, et perd les prises non
  // téléchargées : confirmation préalable, au message fourni par l'écran (vide = rien à perdre).
  const captationLeaveMessage = useRef('')
  const setTab = useCallback((next: string): void => {
    if (next !== 'captation' && captationLeaveMessage.current && !window.confirm(captationLeaveMessage.current)) return
    setTabState(next)
  }, [])
  const onCaptationBusyChange = useCallback((message: string): void => { captationLeaveMessage.current = message }, [])
  const openTimers = useCallback((): void => setTab('minuteurs'), [setTab])
  const [preview, setPreview] = useState<Slide | null>(null)
  const [live, setLive] = useState<Slide | null>(null)
  const [livePayload, setLivePayload] = useState<ProjectionPayload | null>(null)
  const { flash, showFlash } = useFlash()
  /** Échec d'envoi aux sorties : journalisé et signalé dans la régie, sans interrompre le direct. */
  const reportOutputError = useCallback((error: unknown): void => {
    console.error('[sorties]', error)
    showFlash('error', 'app.outputError')
  }, [showFlash])
  const sendToProjection = (payload: ProjectionPayload, options?: { preserveReturn?: boolean }): void => {
    void (options ? api.projection.show(payload, options) : api.projection.show(payload)).catch(reportOutputError)
  }
  useLivePollProjection(livePayload, (payload) => {
    setLivePayload(payload)
    if (payload.kind === 'poll') setLive({
      title: payload.question,
      text: payload.options.map((option) => `${option.label} — ${option.pct}%`).join('\n')
    })
    sendToProjection(payload, { preserveReturn: true })
  })
  const [paged, setPaged] = useState<VersePager | null>(null)
  const [songPager, setSongPager] = useState<SongPager | null>(null)
  const [previewSongNav, setPreviewSongNav] = useState<SongNavigator | null>(null)
  const [perPage, setPerPage] = useState<PerPage>('auto')
  const [previewPageIdx, setPreviewPageIdx] = useState(0)
  const [previewPayload, setPreviewPayload] = useState<ProjectionPayload | null>(null)
  const [emphasis, setEmphasis] = useState<Set<string>>(new Set())
  const [emphColor, setEmphColor] = useState<string>(EMPH_COLORS[0])
  const [emphAnchor, setEmphAnchor] = useState<{ vid: number; t: number } | null>(null)
  const [emphMode, setEmphMode] = useState(false)
  const [editingDerouleId, setEditingDerouleId] = useState<number | null>(null)
  const [derouleRev, setDerouleRev] = useState(0) // bump → recharge l'écran Déroulé
  const [vidPlaying, setVidPlaying] = useState(true)
  const [vidMuted, setVidMuted] = useState(false)
  const [vidVolume, setVidVolume] = useState(1)
  const [vidLoop, setVidLoop] = useState(false)
  // Élément <video> de l'aperçu Médias quand il « pilote » la projection (sync bidirectionnelle).
  const pilotVidRef = useRef<HTMLVideoElement | null>(null)
  const registerPilotVideo = useCallback((el: HTMLVideoElement | null) => { pilotVidRef.current = el }, [])
  // Culte courant de l'entête : nom et date sur deux lignes distinctes (jamais coupées au séparateur).
  const [service, setService] = useState<{ title: string; date: string } | null>(null)
  const refreshService = useCallback((): void => {
    // L'aperçu reste disponible, mais son ancien ID local ne doit pas éditer la nouvelle copie.
    setEditingDerouleId(null)
    api.service.current().then(({ title, date }) => setService({ title, date }))
      .catch(() => setService(null))
  }, [])
  // Seule la présence du décompteur compte ici : sa valeur est lue par les moniteurs pasteur.
  const hasReturnTimer = useSyncExternalStore(subscribeReturnTimer, () => getReturnTimer() != null)
  const [projectionBg, setProjectionBg] = useState<ProjectionBackground>({ scrim: 0.45 })
  const [homeBg, setHomeBg] = useState<ProjectionBackground>({ scrim: 0.45 })
  const [returnBg, setReturnBg] = useState<ProjectionBackground>({ scrim: 0.45 })
  // Contenu envoyé spécifiquement à l'écran pasteur ; sinon il reflète la projection (live). null = miroir.
  const [pastorContent, setPastorContent] = useState<ProjectionPayload | null>(null)
  const [uiLang, setUiLang] = useState<Lang>('fr')
  // Dernier thème appliqué sur ce poste (déjà posé par main.tsx) jusqu'à la lecture des réglages.
  const [theme, setTheme] = useState(() => storedTheme() ?? 'Studio')
  // Thèmes de l'utilisateur connus du moteur : relus des réglages, ou modifiés par Paramètres.
  const customThemes = useSyncExternalStore(subscribeCustomThemes, getCustomThemes)
  // Référence réellement affichée (Studio pour un thème supprimé ou inconnu).
  const activeTheme = resolveThemeRef(theme)
  const [verseLineBreak, setVerseLineBreak] = useState(false)
  const [monitorTarget, setMonitorTarget] = useState<'assembly' | 'pastor'>('assembly')
  // Dock des sorties replié : seule sa ligne d'entête (actions Projeter comprises) reste visible.
  const [dockCollapsed, setDockCollapsed] = useState(() => readStored('ipl.dock.collapsed') === '1')
  // Écran de retour assigné (null = aucun) : partagé par l'entête et le badge du moniteur pasteur.
  const [returnScreenId, setReturnScreenId] = useState<number | null>(null)
  const { navCollapsed, navWidth, displayedNavWidth, toggleNavCollapsed, resetNavWidth, resizeNavFromKeyboard, startNavResize } = useNavLayout()
  const t: Translator = (key, params) => translate(uiLang, key, params)
  const lang = uiLang.toUpperCase()
  const activeNav = NAV_SECTIONS
    .flatMap((section): Array<{ id: string; icon: string }> => section.items.map((item) => item))
    .find((item) => item.id === tab) ?? NAV_SECTIONS[0].items[0]
  const applyDefaultBackgrounds = useCallback(async (settings: AppSettingsView): Promise<void> => {
    // Une médiathèque en erreur ne doit pas empêcher d'appliquer les fonds (même politique que les sorties).
    const media = await api.media.list('Tous').catch((): MediaItem[] => [])
    const projectionBg = backgroundFromSettings(settings, media, 'projection')
    const pastorBg = backgroundFromSettings(settings, media, 'return')
    setProjectionBg(projectionBg)
    setHomeBg(backgroundFromSettings(settings, media, 'home'))
    setReturnBg(pastorBg)
    await setProjectionBackground(projectionBg)
    await setReturnBackground(pastorBg)
  }, [])

  useEffect(() => {
    refreshService()
    api.settings.get().then((s) => {
      setUiLang(toLang(s.appLanguage))
      setCustomThemes(s.customThemes ?? [])
      setTheme(s.theme)
      setVerseLineBreak(s.verseLineBreak)
      void applyDefaultBackgrounds(s).catch(reportOutputError)
      // Style de la référence enregistré : moniteurs de la régie et sorties (Paramètres le modifie ensuite).
      void applyReferenceStyle(s.referenceStyle).catch(reportOutputError)
      // Styles de l'horloge et des minuteurs enregistrés : de même (moniteurs, moteur, sorties).
      void applyTimerStyle(s.timerStyle).catch(reportOutputError)
      // Identité de l'église enregistrée, logo résolu dans la médiathèque : moniteurs et sorties.
      void api.media.list('Tous').catch((): MediaItem[] => [])
        .then((media) => applyChurchBrand(s.churchBrand, media))
        .catch(reportOutputError)
    }).catch((error: unknown) => {
      // Réglages illisibles : la régie garde ses valeurs par défaut et reste utilisable.
      console.error('[réglages]', error)
    })
  }, [applyDefaultBackgrounds, refreshService, reportOutputError])
  // Thème résolu par la régie (variables d'un thème personnalisé comprises) puis relayé aux sorties ;
  // réappliqué quand le thème actif est modifié, et renvoyé quand la langue change : les sorties
  // relisent alors la langue enregistrée.
  useEffect(() => {
    const vars = resolveTheme(activeTheme)
    applyTheme(activeTheme, vars)
    void api.projection.setTheme({ name: activeTheme, vars }).catch(reportOutputError)
  }, [activeTheme, customThemes, uiLang, reportOutputError])
  // Langue du document (lecteurs d'écran), relue aussi par le repli de la console après une erreur.
  useEffect(() => { document.documentElement.lang = uiLang }, [uiLang])
  // Fonds réellement envoyés aux sorties (déroulé, réglages…) : le main ne les renvoie pas à la régie.
  useEffect(() => projectionBackgroundBus.subscribe((bg) => { if (bg) setProjectionBg(bg) }), [])
  useEffect(() => returnBackgroundBus.subscribe((bg) => { if (bg) setReturnBg(bg) }), [])

  /** Réglages enregistrés depuis Paramètres : la coquille reprend langue, thèmes, versets et fonds. */
  const onSettingsSaved = useCallback((st: AppSettingsView): void => {
    setUiLang(toLang(st.appLanguage))
    setCustomThemes(st.customThemes ?? [])
    setTheme(st.theme)
    setVerseLineBreak(st.verseLineBreak)
    void applyDefaultBackgrounds(st).catch(reportOutputError)
    // L'écran de retour n'est pas relu ici : Paramètres le signale dès qu'il l'applique
    // (onReturnScreenChange), y compris sans enregistrer, et la base peut citer un écran débranché.
  }, [applyDefaultBackgrounds, reportOutputError])

  /** Projette la page `idx` d'un passage paginé (et reflète dans le moniteur live). */
  const withVerseLayout = useCallback((payload: ProjectionPayload): ProjectionPayload => (
    payload.kind === 'verse' ? { ...payload, verseLineBreak } : payload
  ), [verseLineBreak])

  const showPage = (p: Omit<VersePager, 'idx'>, idx: number): void => {
    const slide = slideForVersePage(p, idx)
    const payload = withVerseLayout({ kind: 'verse', text: slide.text, reference: slide.title, verses: slide.verses ?? [], emphasis: p.emphasis, emphasisColor: p.emphasisColor })
    setLivePayload(payload)
    sendToProjection(payload)
    setLive(slide)
    setPastorContent(null) // la projection assemblée reprend la main sur l'écran pasteur
  }

  const showSongSection = (p: SongPager, idx: number, derouleId: number | null = null): void => {
    const item = p.items[idx]
    if (!item) return
    const payload: ProjectionPayload = { kind: 'song', title: item.title, text: item.text, emphasis: item.emphasis, emphasisColor: item.emphasisColor }
    const slide: Slide = { title: item.title, text: item.text, emphasis: item.emphasis, emphasisColor: item.emphasisColor }
    setPreview(item.source)
    setPreviewPayload({ kind: 'song', ...item.source })
    setPreviewSongNav({ items: p.sections, idx: item.sourceIndex })
    setPreviewPageIdx(item.pageIndex)
    setEmphasis(new Set(item.source.emphasis ?? []))
    setEmphColor(item.source.emphasisColor ?? EMPH_COLORS[0])
    setEmphAnchor(null)
    setEditingDerouleId(derouleId)
    setPaged(null)
    setSongPager({ ...p, idx })
    sendToProjection(payload)
    setLivePayload(payload)
    setLive(slide)
    setPastorContent(null)
  }

  /** Les pages d'affichage ne changent jamais les strophes enregistrées. */
  const projectSong = (payload: Extract<ProjectionPayload, { kind: 'song' }>, songNav?: SongNavigator, pageIndex = 0, derouleId: number | null = null): void => {
    const source = { title: payload.title, text: payload.text, emphasis: payload.emphasis, emphasisColor: payload.emphasisColor }
    const nav = songNav?.items.length
      ? { items: [...songNav.items], idx: Math.min(songNav.items.length - 1, Math.max(0, songNav.idx)) }
      : { items: [source], idx: 0 }
    nav.items[nav.idx] = source
    const pages = paginateSongNavigator(nav)
    const first = pages.items[pages.idx]
    const idx = pages.idx + Math.min(Math.max(0, pageIndex), first.pageCount - 1)
    showSongSection({ ...pages, sections: nav.items }, idx, derouleId)
  }

  // Seules les pages de la source réellement éditée gardent son lien au déroulé.
  // Une comparaison de texte confondrait deux éléments contenant les mêmes paroles.
  const songEditingId = (p: SongPager, idx: number): number | null =>
    preview === p.items[p.idx]?.source && preview === p.items[idx]?.source ? editingDerouleId : null

  // Implémentation courante (closures du dernier rendu) derrière un objet stable :
  // les écrans reçoivent toujours le même `stage` (même motif qu'actionsRef).
  const stageImpl: Stage & { t: Translator } = {
    t,
    preview: (slide, payload, songNav) => {
      setPreview(slide)
      setPreviewPayload(payload ?? null)
      setPreviewPageIdx(0)
      setEmphasis(new Set(slide.emphasis ?? []))
      setEmphColor(slide.emphasisColor ?? EMPH_COLORS[0])
      setEmphAnchor(null)
      setEditingDerouleId(null)
      setPreviewSongNav(payload?.kind === 'song' ? songNav ?? null : null)
    },
    loadForEdit: (payload, derouleId) => {
      const slide = slideFromPayload(payload, '')
      const hasEmph = payload.kind === 'verse' || payload.kind === 'song'
      setPreview(slide)
      setPreviewPayload(payload)
      setPreviewPageIdx(0)
      setEmphasis(new Set(hasEmph ? payload.emphasis ?? [] : []))
      setEmphColor((hasEmph ? payload.emphasisColor : undefined) ?? EMPH_COLORS[0])
      setEmphAnchor(null)
      setEmphMode(true)
      setEditingDerouleId(derouleId)
      setPreviewSongNav(null)
    },
    go: (payload, slide, songNav) => {
      if (payload.kind === 'song') {
        // « Afficher le texte » réémet la page live depuis Projection :
        // retrouver sa source évite de remplacer le chant par cette seule page.
        if (payload === livePayload && songPager && !songNav) showSongSection(songPager, songPager.idx, songEditingId(songPager, songPager.idx))
        else projectSong(payload, songNav)
        return
      }
      setSongPager(null)
      // Vidéo projetée : repart en lecture, puis applique les réglages courants (volume/muet/boucle).
      if (payload.kind === 'image' && payload.mediaType === 'video') {
        setVidPlaying(true)
        window.setTimeout(() => {
          void api.projection.control({ action: 'volume', value: vidVolume })
          void api.projection.control({ action: 'loop', value: vidLoop ? 1 : 0 })
          if (vidMuted) void api.projection.control({ action: 'mute', value: 1 })
        }, 150)
      }
      // Un passage de plusieurs versets est paginé pour rester lisible (défilement ◀ ▶).
      if (payload.kind === 'verse' && payload.verses && payload.verses.length > 1) {
        const verses = payload.verses
        const p = { verses, pages: paginate(verses, perPage), reference: payload.reference, emphasis: payload.emphasis, emphasisColor: payload.emphasisColor, idx: 0 }
        setPaged(p)
        showPage(p, 0)
      } else {
        setPaged(null)
        const nextPayload = withVerseLayout(payload)
        setLivePayload(nextPayload)
        sendToProjection(nextPayload)
        setLive(slide)
        setPastorContent(null) // la projection assemblée reprend la main sur l'écran pasteur
      }
    }
  }
  const stageRef = useRef(stageImpl)
  stageRef.current = stageImpl
  const stage = useMemo<Stage>(() => ({
    preview: (...args) => stageRef.current.preview(...args),
    go: (...args) => stageRef.current.go(...args),
    loadForEdit: (...args) => stageRef.current.loadForEdit(...args),
    t: (...args) => stageRef.current.t(...args)
  }), [])

  /** Page précédente / suivante d'un passage paginé. */
  const flipPage = (dir: -1 | 1): void => {
    if (!paged) return
    const idx = Math.min(paged.pages.length - 1, Math.max(0, paged.idx + dir))
    if (idx === paged.idx) return
    setPaged({ ...paged, idx })
    showPage(paged, idx)
  }

  const flipSong = (dir: -1 | 1): void => {
    if (!songPager) return
    const idx = Math.min(songPager.items.length - 1, Math.max(0, songPager.idx + dir))
    if (idx === songPager.idx) return
    const next = { ...songPager, idx }
    setSongPager(next)
    showSongSection(next, idx, songEditingId(songPager, idx))
  }

  /** Page précédente / suivante dans les aperçus, sans envoyer en direct. */
  const flipPreviewPage = (dir: -1 | 1): void => {
    if (previewPayload?.kind === 'song') {
      const max = paginateSongItem(previewPayload).length - 1
      setPreviewPageIdx((idx) => Math.min(max, Math.max(0, idx + dir)))
      return
    }
    if (!preview?.verses?.length) return
    const pages = paginate(preview.verses, perPage)
    const max = Math.max(0, pages.length - 1)
    setPreviewPageIdx((idx) => Math.min(max, Math.max(0, idx + dir)))
  }

  // Contrôles de la vidéo projetée (envoyés à la fenêtre de projection ET appliqués à l'aperçu
  // pilote s'il est présent → les deux jeux de boutons restent synchronisés).
  const pv = (): HTMLVideoElement | null => pilotVidRef.current
  const vidToggle = (): void => {
    const next = !vidPlaying
    setVidPlaying(next)
    void api.projection.control({ action: next ? 'play' : 'pause' })
    const v = pv(); if (v) { if (next) void v.play().catch(() => {}); else v.pause() }
  }
  const vidStop = (): void => {
    setVidPlaying(false)
    void api.projection.control({ action: 'stop' })
    const v = pv(); if (v) { v.pause(); v.currentTime = 0 }
  }
  const vidToggleMute = (): void => {
    const m = !vidMuted; setVidMuted(m)
    void api.projection.control({ action: 'mute', value: m ? 1 : 0 })
  }
  const vidSetVolume = (v: number): void => {
    setVidVolume(v); setVidMuted(v === 0)
    void api.projection.control({ action: 'volume', value: v })
  }
  const vidToggleLoop = (): void => {
    const l = !vidLoop; setVidLoop(l)
    void api.projection.control({ action: 'loop', value: l ? 1 : 0 })
    const v = pv(); if (v) v.loop = l
  }

  /** Change le nombre de versets par page et re-pagine le passage en direct (position conservée). */
  const changePerPageNow = (val: PerPage): void => {
    setPerPage(val)
    setPreviewPageIdx((idx) => {
      if (previewPayload?.kind === 'song') return idx
      if (!preview?.verses?.length) return 0
      const max = Math.max(0, paginate(preview.verses, val).length - 1)
      return Math.min(idx, max)
    })
    if (!paged) return
    const pages = paginate(paged.verses, val)
    const idx = Math.min(paged.idx, pages.length - 1)
    const p = { ...paged, pages, idx }
    setPaged(p)
    showPage(p, idx)
  }
  // Rappel stable transmis aux écrans mémoïsés (Bible, Déroulé), qui lit l'état du dernier rendu
  // (même motif que `stage`) : un useCallback à dépendances changerait à chaque aperçu.
  const changePerPageRef = useRef(changePerPageNow)
  changePerPageRef.current = changePerPageNow
  const changePerPage = useCallback((val: PerPage): void => changePerPageRef.current(val), [])

  /** Active/désactive l'emphase d'UN mot par position ; Maj+clic sélectionne une plage (phrase). */
  const toggleToken = (vid: number, t: number, shift: boolean): void => {
    if (shift && emphAnchor && emphAnchor.vid === vid) {
      const [a, b] = t < emphAnchor.t ? [t, emphAnchor.t] : [emphAnchor.t, t]
      setEmphasis((s) => {
        const next = new Set(s)
        for (let i = a; i <= b; i += 2) next.add(`${vid}:${i}`) // mots = index pairs (texte sans espace initial)
        return next
      })
    } else {
      const key = `${vid}:${t}`
      setEmphasis((s) => {
        const next = new Set(s)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        return next
      })
      setEmphAnchor({ vid, t })
    }
  }

  /** Emphase posée dans l'aperçu : clés de mots + couleur (couleur seulement s'il y a des mots). */
  const currentEmphasis = (): { emph?: string[]; color?: string } => {
    const emph = emphasis.size ? [...emphasis] : undefined
    return { emph, color: emph ? emphColor : undefined }
  }

  /** Construit le payload + le slide de l'aperçu courant (emphase comprise), ou null s'il n'y a pas d'aperçu. */
  const buildPreview = (): { payload: ProjectionPayload; slide: Slide } | null => {
    if (!preview) return null
    const { emph, color } = currentEmphasis()
    const payload: ProjectionPayload = previewPayload
      ? (previewPayload.kind === 'verse' || previewPayload.kind === 'song'
          ? { ...previewPayload, emphasis: emph, emphasisColor: color }
          : previewPayload)
      : (preview.verses
          ? { kind: 'verse', text: preview.text, reference: preview.title, verses: preview.verses, emphasis: emph, emphasisColor: color }
          : { kind: 'text', text: preview.text })
    return { payload, slide: { ...preview, emphasis: emph, emphasisColor: color } }
  }

  const buildVisiblePreview = (): { payload: ProjectionPayload; slide: Slide } | null => {
    if (previewPayload?.kind === 'song') {
      const source = buildPreview()
      if (!source || source.payload.kind !== 'song') return source
      const pages = paginateSongItem(source.payload)
      const item = pages[Math.min(previewPageIdx, pages.length - 1)]
      const slide: Slide = { title: item.title, text: item.text, emphasis: item.emphasis, emphasisColor: item.emphasisColor }
      return { slide, payload: { kind: 'song', ...slide } }
    }
    if (!preview?.verses || preview.verses.length <= 1) return buildPreview()
    const { emph, color } = currentEmphasis()
    const pages = paginate(preview.verses, perPage)
    if (!pages.length) return buildPreview()
    const idx = Math.min(previewPageIdx, pages.length - 1)
    const slide = slideForVersePage({ verses: preview.verses, pages, reference: preview.title, emphasis: emph, emphasisColor: color }, idx)
    return {
      payload: { kind: 'verse', text: slide.text, reference: slide.title, verses: slide.verses ?? [], emphasis: emph, emphasisColor: color },
      slide
    }
  }

  /** Projette l'aperçu courant sur l'écran de l'assemblée (en conservant l'emphase et la pagination). */
  const projectPreview = (): void => {
    const b = buildPreview()
    if (!b) return
    if (b.payload.kind === 'song') {
      projectSong(b.payload, previewSongNav ?? undefined, previewPageIdx, editingDerouleId)
    } else {
      stage.go(b.payload, b.slide)
    }
  }

  /** Envoie l'aperçu courant uniquement sur l'écran de retour pasteur (sans le projeter à l'assemblée). */
  const pushToPastor = (): void => {
    const b = buildVisiblePreview()
    if (!b) return
    const payload = withVerseLayout(b.payload)
    setPastorContent(payload)
    showFlash('ok', 'app.sentPastor', undefined, 1600)
    void api.returnScreen.setContent(payload).catch(reportOutputError)
  }

  /** Ajoute l'aperçu courant au déroulé en conservant l'emphase choisie. */
  const addPreviewToDeroule = (): void => {
    const built = buildPreview()
    // Un texte libre sans contenu projetable mémorisé n'est pas ajouté.
    if (!built || (!previewPayload && built.payload.kind === 'text')) return
    const { payload, slide } = built
    // Un média garde son titre ; un passage passe sa version entre parenthèses.
    const label = payload.kind === 'image' && payload.label
      ? payload.label
      : slide.title.replace(/ · ([\p{Lu}0-9]+)$/u, ' ($1)')
    void addToDeroule(label, derouleTypeOf(payload), payload).then(() => {
      setDerouleRev((r) => r + 1)
      showFlash('ok', 'core.addedToPlan', { label })
    }).catch((error: unknown) => {
      console.error('[déroulé]', error)
      showFlash('error', derouleErrorKey(error, 'core.addPlanError'))
    })
  }

  /** Enregistre l'emphase modifiée dans l'élément de déroulé en cours d'édition. */
  const updatePreviewInDeroule = (): void => {
    if (editingDerouleId == null || !previewPayload || (previewPayload.kind !== 'verse' && previewPayload.kind !== 'song')) return
    const { emph, color } = currentEmphasis()
    void updateDerouleItem(editingDerouleId, { payload: { ...previewPayload, emphasis: emph, emphasisColor: color } }).then(() => {
      setDerouleRev((r) => r + 1)
      showFlash('ok', 'app.planUpdated')
    }).catch((error: unknown) => {
      console.error('[déroulé]', error)
      showFlash('error', derouleErrorKey(error, 'app.updatePlanError'))
    })
  }

  const project = (payload: Parameters<typeof api.projection.show>[0], slide?: Slide | null): void => {
    setPaged(null)
    setSongPager(null)
    setPastorContent(null) // écran noir/vide/masquer : l'écran pasteur suit la projection
    const nextPayload = withVerseLayout(payload)
    setLivePayload(nextPayload)
    sendToProjection(nextPayload)
    if (slide !== undefined) setLive(slide)
  }

  const showHome = (): void => {
    project({ kind: 'home', background: homeBg }, null)
  }

  const builtinThemeOptions = Object.keys(THEMES).map((th) => <option key={th} value={th}>{th}</option>)

  /** Change le thème de l'interface depuis l'entête (appliqué + persisté + envoyé à la projection). */
  const changeTheme = (name: string): void => {
    setTheme(name)
    api.settings.save({ theme: name }).catch((error: unknown) => {
      console.error('[réglages]', error)
      showFlash('error', 'app.themeSaveError')
    })
  }

  const setDockCollapsedPersisted = (collapsed: boolean): void => {
    setDockCollapsed(collapsed)
    writeStored('ipl.dock.collapsed', collapsed ? '1' : '0')
  }

  /** Choisir un onglet du dock replié le déplie : l'opérateur veut voir ce moniteur. */
  const showMonitor = (target: 'assembly' | 'pastor'): void => {
    setMonitorTarget(target)
    if (dockCollapsed) setDockCollapsedPersisted(false)
  }

  /** Page ou section précédente / suivante de la projection en cours (passage ou chant). */
  const moveProjection = (dir: -1 | 1): void => {
    if (songPager) flipSong(dir)
    else flipPage(dir)
  }

  // Raccourcis globaux hors saisie : B = Bible, M = Minuteurs, H = Accueil, ⏎ = Projeter,
  // PageUp/PageDown = pages en direct. Un seul écouteur lit les actions du dernier rendu
  // (pas de closure périmée, ex. après un changement de « un verset par ligne »).
  const actionsRef = useRef({ projectPreview, showHome, moveProjection, canPage: false })
  actionsRef.current = { projectPreview, showHome, moveProjection, canPage: !!paged || !!songPager }
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return
      const a = actionsRef.current
      if (e.key === 'PageDown' || e.key === 'PageUp') {
        // Sans pagination en direct, les listes gardent leur défilement natif.
        if (!a.canPage || isTextEntryEvent(e)) return
        e.preventDefault()
        a.moveProjection(e.key === 'PageDown' ? 1 : -1)
        return
      }
      if (e.key === 'Enter') {
        if (e.repeat || isTextEntryEvent(e) || isNativeEnterTarget(e.target)) return
        e.preventDefault()
        a.projectPreview()
        return
      }
      if (isTextEntryEvent(e, { letterShortcut: true })) return
      const k = e.key.toLowerCase()
      if (k === 'b') { e.preventDefault(); setTab('bible') }
      else if (k === 'm') { e.preventDefault(); setTab('minuteurs') }
      else if (k === 'h') { e.preventDefault(); if (!e.repeat) a.showHome() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const previewEmphasis = emphasis.size ? [...emphasis] : undefined
  // Découpage par graphèmes (Intl.Segmenter) : recalculé seulement quand le chant ou son emphase change.
  const previewSongPages = useMemo(() => previewPayload?.kind === 'song'
    ? paginateSongItem({ ...previewPayload, emphasis: emphasis.size ? [...emphasis] : undefined, emphasisColor: emphColor })
    : null, [previewPayload, emphasis, emphColor])
  const previewSongPage = previewSongPages?.[Math.min(previewPageIdx, previewSongPages.length - 1)]
  const previewPager: VersePager | null = (() => {
    if (!preview?.verses || preview.verses.length <= 1) return null
    const pages = paginate(preview.verses, perPage)
    if (!pages.length) return null
    const idx = Math.min(previewPageIdx, pages.length - 1)
    return {
      verses: preview.verses,
      pages,
      reference: preview.title,
      emphasis: previewEmphasis,
      emphasisColor: previewEmphasis ? emphColor : preview.emphasisColor,
      idx
    }
  })()
  const previewDisplay: Slide | null = previewPager
    ? slideForVersePage(previewPager, previewPager.idx)
    : previewSongPage ?? (preview
      ? { ...preview, emphasis: previewEmphasis, emphasisColor: previewEmphasis ? emphColor : preview.emphasisColor }
      : null)
  const previewPageCount = previewSongPages?.length ?? previewPager?.pages.length ?? 1
  const visiblePreviewIdx = previewSongPage?.pageIndex ?? previewPager?.idx ?? 0
  const toggleVisibleToken = (vid: number, index: number, shift: boolean): void => {
    toggleToken(vid, previewSongPage?.tokenIndices[index] ?? index, shift)
  }
  // Moniteur « En direct » assemblée : le signal suit le payload réellement projeté (accueil, noir compris).
  const liveKind = livePayload?.kind
  const assemblyHasSignal = livePayload != null
  // Moniteur « En direct » pasteur : même payload et mêmes règles que la fenêtre de retour (ReturnView).
  const pastorPayload = pastorContent ?? livePayload
  const pastorLiveContent = returnContentOf(pastorPayload)
  const pastorBackground = pastorPayload?.kind === 'home' && pastorPayload.background ? pastorPayload.background : returnBg
  const pastorHasSignal = Boolean(pastorLiveContent || pastorPayload?.kind === 'black' || hasReturnTimer)
  // Signal pasteur sans écran de retour assigné : personne ne le voit, on le dit au lieu d'afficher « Live ».
  const pastorUnassigned = pastorHasSignal && returnScreenId == null
  // Référence biblique en miniature dans les moniteurs : seulement pour un verset, comme les sorties.
  const previewReference = previewPayload?.kind === 'verse' ? previewDisplay?.title : undefined
  const liveReference = livePayload?.kind === 'verse' ? live?.title : undefined
  // Identité de l'église en miniature : mêmes écrans que la salle (rien tant que rien n'est préparé ou projeté).
  const previewBrandScreen = previewDisplay ? previewPayload?.kind ?? (previewDisplay.media ? 'image' : 'text') : null
  const pastorReference = pastorPayload?.kind === 'verse' ? pastorLiveContent?.ref : undefined
  // Mise en page des versets : les moniteurs « En direct » suivent le payload réellement envoyé
  // (réglage figé à l'envoi, comme la salle et l'écran pasteur) ; l'aperçu suit le réglage courant,
  // que le prochain envoi appliquera.
  const previewLayout: VerseLayoutSource | null = previewDisplay?.verses?.length ? { kind: 'verse' } : null
  const hasSongPager = !!songPager && songPager.items.length > 1
  const hasSongPages = !!songPager?.items.some((item) => item.pageCount > 1)
  const canGoPrevious = songPager ? songPager.idx > 0 : !!paged && paged.idx > 0
  const canGoNext = songPager ? songPager.idx < songPager.items.length - 1 : !!paged && paged.idx < paged.pages.length - 1
  const pagerLabel = songPager
    ? `${songPager.idx + 1}/${songPager.items.length}`
    : paged
      ? `${paged.idx + 1}/${paged.pages.length}`
      : ''
  const projectionPager = (
    <div className="headproj" role="group" aria-label={t('app.projectionPagination')}>
      <button type="button" className="tb" onClick={() => moveProjection(-1)} disabled={!canGoPrevious} title={songPager && !hasSongPages ? t('app.previousSectionKey') : t('app.previousPageKey')} aria-label={songPager && !hasSongPages ? t('app.previousSection') : t('app.previousPage')} aria-keyshortcuts="PageUp"><i className="ti ti-player-skip-back" /></button>
      <button type="button" className="tb go" onClick={projectPreview} title={t('app.projectPreviewKey')} aria-label={t('app.projectPreview')} aria-keyshortcuts="Enter"><i className="ti ti-device-tv" /> <span>{t('core.project')}</span></button>
      <button type="button" className="tb" onClick={() => moveProjection(1)} disabled={!canGoNext} title={songPager && !hasSongPages ? t('app.nextSectionKey') : t('app.nextPageKey')} aria-label={songPager && !hasSongPages ? t('app.nextSection') : t('app.nextPage')} aria-keyshortcuts="PageDown"><i className="ti ti-player-skip-forward" /></button>
      {(paged || hasSongPager) && <span className="pageind">{pagerLabel}</span>}
      <span className="perpage" title={t('app.projectedPerPage')}>
        <i className="ti ti-layout-rows" />
        <select className="fselect mini" value={String(perPage)} onChange={(e) => changePerPage(e.target.value === 'auto' ? 'auto' : Number(e.target.value))} aria-label={t('core.versesPerPage')}>
          <option value="auto">{t('app.perPageAuto')}</option>
          {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{t('app.perPageCount', { count: n })}</option>)}
        </select>
      </span>
    </div>
  )

  return (
    <LangContext.Provider value={uiLang}>
    <TimerProvider>
    <div className={`op${navCollapsed ? ' nav-collapsed' : ''}`} style={{ gridTemplateColumns: navGridColumns(displayedNavWidth) }}>
      <aside className="nav">
        <button
          className="nav-toggle"
          type="button"
          title={navCollapsed ? t('app.expandMenu') : t('app.collapseMenu')}
          aria-label={navCollapsed ? t('app.expandMenu') : t('app.collapseMenu')}
          aria-pressed={navCollapsed}
          onClick={toggleNavCollapsed}
        >
          <i className={`ti ${navCollapsed ? 'ti-layout-sidebar-left-expand' : 'ti-layout-sidebar-left-collapse'}`} />
        </button>
        <div className="logo">
          <div className="ic"><i className="ti ti-broadcast" /></div>
          <div className="logo-copy"><div className="nm">ImpactParole</div><div className="sb">{t('app.console')}</div></div>
        </div>
        <nav className="navlist" aria-label={t('app.console')}>
          {NAV_SECTIONS.map((sec) => (
            <div className="navsec" key={sec.titleKey}>
              <div className="navsec-t">{t(sec.titleKey)}</div>
              {sec.items.map((n) => (
                <button key={n.id} type="button" data-tab={n.id} className={`nitem${tab === n.id ? ' on' : ''}`} title={navCollapsed ? t(`nav.${n.id}`) : undefined} aria-label={t(`nav.${n.id}`)} aria-current={tab === n.id ? 'page' : undefined} onClick={() => setTab(n.id)}>
                  <i className={`ti ${n.icon}`} aria-hidden="true" /> <span className="nav-label">{t(`nav.${n.id}`)}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="nspace" />
        <div className={`nav-status${live ? ' on' : ''}`} role="status" aria-live="polite" title={live?.title ?? t('app.outputsReady')}>
          <span className="nav-status-icon"><span className="status-dot" /><i className={`ti ${live ? 'ti-broadcast' : 'ti-plug-connected'}`} /></span>
          <span className="nav-status-copy">
            <strong>{live ? t('app.liveActive') : t('app.ready')}</strong>
            <small>{live?.title ?? t('app.outputsReady')}</small>
          </span>
        </div>
        <div className="nuser"><div className="av" aria-hidden="true"><i className="ti ti-user" /></div><div className="nuser-label">{t('app.operatorStation')}</div></div>
        <button
          className="nav-resizer"
          type="button"
          title={t('app.resizeMenuHint')}
          aria-label={t('app.resizeMenu')}
          role="separator"
          aria-orientation="vertical"
          aria-valuemin={NAV_WIDTH_EXPANDED_MIN}
          aria-valuemax={NAV_WIDTH_MAX}
          aria-valuenow={navWidth}
          onPointerDown={startNavResize}
          onKeyDown={resizeNavFromKeyboard}
          onDoubleClick={resetNavWidth}
        />
      </aside>

      <main className="main">
        <header className="top">
          <div className="top-id">
            <span className="top-id-icon" aria-hidden="true"><i className={`ti ${activeNav.icon}`} /></span>
            {/* Infobulle : texte complet quand la largeur impose une ellipse (fenêtre étroite). */}
            <span className="top-id-copy" title={service ? `${t(`nav.${tab}`)} — ${service.title} · ${service.date}` : t(`nav.${tab}`)}>
              <h1 className="ttl">{t(`nav.${tab}`)}</h1>
              {service
                ? <span className="day"><span className="day-name">{service.title}</span><span className="sr-only">, </span><span className="day-date">{service.date}</span></span>
                : <span className="day">—</span>}
            </span>
          </div>

          <div className="quickbar" role="toolbar" aria-label={t('app.quickActions')}>
            {projectionPager}
            <span className="qsep" />
            <button type="button" className="qbtn" onClick={showHome} title={t('app.homeKey')} aria-label={t('app.home')} aria-pressed={livePayload?.kind === 'home'} aria-keyshortcuts="H"><i className="ti ti-home" aria-hidden="true" /> <kbd aria-hidden="true">H</kbd></button>
            <button type="button" className="qbtn" onClick={() => setTab('bible')} title={t('app.bibleKey')} aria-label={t('app.openBible')} aria-current={tab === 'bible' ? 'page' : undefined} aria-keyshortcuts="B"><i className="ti ti-book" aria-hidden="true" /> <kbd aria-hidden="true">B</kbd></button>
            <button type="button" className="qbtn" onClick={() => setTab('minuteurs')} title={t('app.timersKey')} aria-label={t('app.openTimers')} aria-current={tab === 'minuteurs' ? 'page' : undefined} aria-keyshortcuts="M"><i className="ti ti-clock-hour-4" aria-hidden="true" /> <kbd aria-hidden="true">M</kbd></button>
          </div>

          <div className="top-right">
            <OutputSelector returnId={returnScreenId} onReturnChange={setReturnScreenId} />
            <label className="themesel" title={t('app.interfaceTheme')}>
              <i className="ti ti-palette" />
              <select value={activeTheme} onChange={(e) => changeTheme(e.target.value)} aria-label={t('app.theme')}>
                {customThemes.length === 0 ? builtinThemeOptions : (
                  <>
                    <optgroup label={t('app.builtinThemes')}>{builtinThemeOptions}</optgroup>
                    <optgroup label={t('app.myThemes')}>
                      {customThemes.map((custom) => (
                        <option key={custom.id} value={customThemeRef(custom.id)}>{custom.name.trim() || t('app.untitledTheme')}</option>
                      ))}
                    </optgroup>
                  </>
                )}
              </select>
            </label>
            <div className="chip">{lang}</div>
          </div>
        </header>

        <div className={`content content-${tab} content-preview-grid${dockCollapsed ? ' dock-collapsed' : ''}`}>
          {/* Bible : chargée d'emblée (onglet par défaut) mais protégée comme les écrans différés. */}
          {tab === 'bible' && <ScreenBoundary><BibleScreen stage={stage} perPage={perPage} onPerPageChange={changePerPage} /></ScreenBoundary>}
          {tab === 'chants' && <ChantsScreen stage={stage} />}
          {tab === 'medias' && (
            <MediasScreen
              stage={stage}
              live={live}
              playing={vidPlaying}
              onPlayingChange={setVidPlaying}
              registerPilotVideo={registerPilotVideo}
            />
          )}
          {tab === 'deroule' && <DerouleScreen stage={stage} refreshKey={derouleRev} perPage={perPage} onPerPageChange={changePerPage} onServiceChange={refreshService} />}
          {tab === 'minuteurs' && <MinuteursScreen />}
          {tab === 'direct' && <DirectScreen stage={stage} livePayload={livePayload} />}
          {tab === 'audio' && <IAAudioScreen stage={stage} />}
          {tab === 'tts' && <TTSScreen />}
          {tab === 'visuels' && <IAImagesScreen stage={stage} />}
          {tab === 'captation' && <CaptationScreen onBusyChange={onCaptationBusyChange} />}
          {tab === 'sondages' && <SondagesScreen stage={stage} livePayload={livePayload} />}
          {tab === 'projection' && <ProjectionScreen stage={stage} live={live} livePayload={livePayload} onProjectionBackgroundChange={setProjectionBg} onHomeBackgroundChange={setHomeBg} onReturnBackgroundChange={setReturnBg} onReturnContentChange={setPastorContent} onOpenTimers={openTimers} />}
          {tab === 'parametres' && <ParametresScreen activeTheme={activeTheme} onSaved={onSettingsSaved} onThemeChange={setTheme} onReturnScreenChange={setReturnScreenId} />}

          <section className={`monitor-dock monitor-dock-${monitorTarget}`} aria-labelledby="monitor-dock-title">
            <header className="monitor-dock-head">
              <div className="monitor-dock-title">
                <span className="monitor-eyebrow">{t('monitor.control')}</span>
                <h2 id="monitor-dock-title">{t('monitor.previewLive')}</h2>
                <button
                  type="button"
                  className="iconbtn monitor-dock-toggle"
                  aria-expanded={!dockCollapsed}
                  aria-controls="monitor-panel-assembly monitor-panel-pastor"
                  aria-label={t(dockCollapsed ? 'monitor.expand' : 'monitor.collapse')}
                  title={t(dockCollapsed ? 'monitor.expand' : 'monitor.collapse')}
                  onClick={() => setDockCollapsedPersisted(!dockCollapsed)}
                >
                  <i className={`ti ${dockCollapsed ? 'ti-chevron-up' : 'ti-chevron-down'}`} aria-hidden="true" />
                </button>
              </div>
              <div className="monitor-toolbar" role="toolbar" aria-label={t('monitor.previewLive')}>
                {preview && (
                  <div className="monitor-actions prevacts" role="group" aria-label={t('mon.preview')}>
                    <i className="ti ti-eye monitor-action-label" aria-hidden="true" />
                    {previewPageCount > 1 && (
                      <span className="monpage">
                        <button className="iconbtn" onClick={() => flipPreviewPage(-1)} disabled={visiblePreviewIdx === 0} title={t(monitorTarget === 'pastor' ? 'app.pastorPrevious' : 'app.previewPrevious')}><i className="ti ti-chevron-left" aria-hidden="true" /></button>
                        <span className="pg">{visiblePreviewIdx + 1}/{previewPageCount}</span>
                        <button className="iconbtn" onClick={() => flipPreviewPage(1)} disabled={visiblePreviewIdx >= previewPageCount - 1} title={t(monitorTarget === 'pastor' ? 'app.pastorNext' : 'app.previewNext')}><i className="ti ti-chevron-right" aria-hidden="true" /></button>
                      </span>
                    )}
                    {monitorTarget === 'assembly' && <button className={`hlbtn${emphMode ? ' on' : ''}`} aria-pressed={emphMode} aria-label={t('mon.emphasize')} onClick={() => setEmphMode((e) => !e)} title={t('app.emphasisHint')}>
                      <i className="ti ti-highlight" aria-hidden="true" /> {t('mon.emphasize')}
                    </button>}
                    {editingDerouleId != null ? (
                      <button className="hlbtn save" onClick={updatePreviewInDeroule} title={t('app.saveEmphasisHint')} aria-label={t('mon.update')}><i aria-hidden="true" className="ti ti-device-floppy" /> {t('mon.update')}</button>
                    ) : (
                      <button className="hlbtn icon-only" onClick={addPreviewToDeroule} title={t('app.addPreviewHint')} aria-label={t('mon.toDeroule')}><i className="ti ti-list-check" aria-hidden="true" /></button>
                    )}
                  </div>
                )}
                {monitorTarget === 'assembly' && paged && paged.pages.length > 1 && (
                  <div className="monitor-actions monpage" role="group" aria-label={t('mon.live')}>
                    <i className="ti ti-device-tv monitor-action-label" aria-hidden="true" />
                    <button className="iconbtn" onClick={() => flipPage(-1)} disabled={paged.idx === 0} title={t('app.previousPageKey')}><i className="ti ti-chevron-left" aria-hidden="true" /></button>
                    <span className="pg">{paged.idx + 1}/{paged.pages.length}</span>
                    <button className="iconbtn" onClick={() => flipPage(1)} disabled={paged.idx >= paged.pages.length - 1} title={t('app.nextPageKey')}><i className="ti ti-chevron-right" aria-hidden="true" /></button>
                  </div>
                )}
                {monitorTarget === 'assembly' && live?.media?.type === 'video' && (
                  <div className="monitor-actions vidctl" role="group" aria-label={t('mon.live')}>
                    <button className="iconbtn" onClick={vidToggle} title={vidPlaying ? t('core.pause') : t('core.play')}><i className={`ti ${vidPlaying ? 'ti-player-pause' : 'ti-player-play'}`} aria-hidden="true" /></button>
                    <button className="iconbtn" onClick={vidStop} title={t('app.stopVideo')}><i className="ti ti-player-stop" aria-hidden="true" /></button>
                    <button className="iconbtn" onClick={vidToggleMute} title={vidMuted ? t('app.unmute') : t('app.mute')}><i className={`ti ${vidMuted ? 'ti-volume-off' : 'ti-volume'}`} aria-hidden="true" /></button>
                    <input className="vvol" type="range" min={0} max={1} step={0.05} value={vidMuted ? 0 : vidVolume} onChange={(e) => vidSetVolume(Number(e.target.value))} title={t('core.volume')} aria-label={t('core.volume')} />
                    <button className={`iconbtn${vidLoop ? ' on' : ''}`} aria-pressed={vidLoop} onClick={vidToggleLoop} title={t('core.loop')}><i className="ti ti-repeat" aria-hidden="true" /></button>
                  </div>
                )}
                {monitorTarget === 'assembly' && emphMode && preview && (
                  <div className="monitor-actions monitor-colors" title={`${t('app.clickWord')} ${t('app.shiftClick')} ${t('app.selectPhrase')}`}>
                    <span className="swatches" role="group" aria-label={t('app.highlightColor')}>
                      {EMPH_SWATCHES.map(({ color, name }) => (
                        <button
                          key={color}
                          type="button"
                          className={`sw${color === emphColor ? ' on' : ''}`}
                          style={{ background: color }}
                          onClick={() => setEmphColor(color)}
                          aria-label={t(`app.emphColor.${name}`)}
                          aria-pressed={color === emphColor}
                          title={t(`app.emphColor.${name}`)}
                        />
                      ))}
                    </span>
                    <span className="sr-only">{t('app.clickWord')} {t('app.shiftClick')} {t('app.selectPhrase')}</span>
                  </div>
                )}
                {/* Régions live toujours montées : seul leur contenu change, pour être annoncé. */}
                <div className={`monitor-send${preview || flash ? ' monitor-actions' : ''}`}>
                  <span className="monitor-flash">
                    <span role="status" aria-live="polite">
                      {flash?.tone === 'ok' && <span className="hlhint ok"><i className="ti ti-check" aria-hidden="true" /> {t(flash.key, flash.params)}</span>}
                    </span>
                    <span role="alert">
                      {flash?.tone === 'error' && <span className="hlhint err"><i className="ti ti-alert-triangle" aria-hidden="true" /> {t(flash.key, flash.params)}</span>}
                    </span>
                  </span>
                  {preview && (
                    <>
                      <button className="hlbtn go" onClick={projectPreview} title={t('app.projectRoomHint')} aria-label={t('mon.pushScreen')}>
                        <i className="ti ti-device-tv" aria-hidden="true" /> <span>{t('mon.pushScreen')}</span>
                      </button>
                      <button className="hlbtn go pastor" onClick={pushToPastor} title={t('app.projectPastorHint')} aria-label={t('mon.pushPastor')}>
                        <i className="ti ti-broadcast" aria-hidden="true" /> <span>{t('mon.pushPastor')}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div
                className="monitor-tabs"
                role="tablist"
                aria-label={t('monitor.target')}
                onKeyDown={tabListKeyDown(MONITOR_TARGETS, monitorTarget, showMonitor, (target) => `monitor-tab-${target}`)}
              >
                <button
                  type="button"
                  role="tab"
                  id="monitor-tab-assembly"
                  aria-controls="monitor-panel-assembly"
                  aria-selected={monitorTarget === 'assembly'}
                  tabIndex={monitorTarget === 'assembly' ? 0 : -1}
                  className={monitorTarget === 'assembly' ? 'on' : ''}
                  onClick={() => showMonitor('assembly')}
                >
                  <i className="ti ti-device-tv" />
                  <span>{t('monitor.assembly')}</span>
                  <span className={`monitor-signal${assemblyHasSignal ? ' on' : ''}`}>{assemblyHasSignal ? t('monitor.liveShort') : t('monitor.ready')}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  id="monitor-tab-pastor"
                  aria-controls="monitor-panel-pastor"
                  aria-selected={monitorTarget === 'pastor'}
                  tabIndex={monitorTarget === 'pastor' ? 0 : -1}
                  className={monitorTarget === 'pastor' ? 'on' : ''}
                  onClick={() => showMonitor('pastor')}
                >
                  <i className="ti ti-broadcast" />
                  <span>{t('monitor.pastor')}</span>
                  <span className={`monitor-signal${pastorHasSignal && !pastorUnassigned ? ' on' : ''}${pastorUnassigned ? ' unassigned' : ''}`} title={pastorUnassigned ? t('monitor.unassignedHint') : undefined}>
                    {pastorUnassigned ? t('monitor.unassigned') : pastorHasSignal ? t('monitor.liveShort') : t('monitor.ready')}
                  </span>
                </button>
              </div>
            </header>

          <div
            id="monitor-panel-assembly"
            className="mon monitor-set monitor-assembly"
            role="tabpanel"
            aria-labelledby="monitor-tab-assembly"
            hidden={dockCollapsed || monitorTarget !== 'assembly'}
          >
            <div className={`monitor-panel monitor-preview${previewDisplay ? ' has-signal' : ' is-idle'}`}>
              <div className="mh"><i className="ti ti-eye" /> {t('mon.preview')}</div>
              <ProjectionMonitorFrame background={previewDisplay?.media ? undefined : projectionBg} className={`${verseLayoutClass(previewLayout, verseLineBreak)}${emphMode ? ' emph' : ''}`} style={{ '--emph': emphColor } as React.CSSProperties}
                overlay={previewBrandScreen && <MonitorChurchBrand screen={previewBrandScreen} verse={!!previewReference} />}>
                {previewDisplay ? <SlideBox slide={previewDisplay} reference={previewReference} emphasis={previewSongPage ? new Set(previewSongPage.emphasis ?? []) : emphasis} onToggle={emphMode ? toggleVisibleToken : undefined} /> : (<div className="sm">{t('mon.previewEmpty')}</div>)}
              </ProjectionMonitorFrame>
            </div>
            <div className={`monitor-panel monitor-live${assemblyHasSignal ? ' has-signal' : ' is-idle'}`}>
              <div className="mh"><span className="dot" /> {t('mon.live')}</div>
              {/* Mêmes règles que la salle : écran noir sans fond, accueil sur son fond sans texte. */}
              <ProjectionMonitorFrame
                background={liveAssemblyBackground(livePayload, live, projectionBg)}
                className={`${verseLayoutClass(livePayload, verseLineBreak)}${liveKind === 'black' ? ' black' : ''}`}
                style={{ '--emph': live?.emphasisColor ?? EMPH_COLORS[0], ...(liveKind === 'black' ? { background: '#000' } : {}) } as React.CSSProperties}
                overlay={liveKind && <MonitorChurchBrand screen={liveKind} verse={!!liveReference} />}
              >
                {liveKind === 'black' || liveKind === 'home'
                  ? null
                  : liveKind === 'clear'
                    ? <SlideBox slide={{ title: '', text: t('proj.welcome') }} />
                    : live ? <SlideBox slide={live} reference={liveReference} emphasis={emphasisSet(live.emphasis)} /> : (<div className="sm">{t('mon.nothing')}</div>)}
              </ProjectionMonitorFrame>
            </div>
          </div>

          {/* Écran de retour pasteur (§4.3) : aperçu de ce que voit le pasteur (horloge + contenu + décompteur). */}
          <div
            id="monitor-panel-pastor"
            className="mon monitor-set monitor-pastor"
            role="tabpanel"
            aria-labelledby="monitor-tab-pastor"
            hidden={dockCollapsed || monitorTarget !== 'pastor'}
          >
            <div className={`monitor-panel monitor-preview${previewDisplay ? ' has-signal' : ' is-idle'}`}>
              <div className="mh"><i className="ti ti-device-tv" /> {t('mon.previewPastor')}</div>
              <ReturnPreview
                content={slideContent(previewDisplay)}
                reference={previewReference}
                background={returnBg} layout={previewLayout} verseLineBreak={verseLineBreak}
              />
            </div>
            <div className={`monitor-panel monitor-live${pastorHasSignal ? ' has-signal' : ' is-idle'}`}>
              <div className="mh"><span className="dot" /> {t('mon.livePastor')}</div>
              <ReturnPreview
                content={pastorLiveContent}
                reference={pastorReference}
                black={pastorPayload?.kind === 'black'}
                background={pastorBackground}
                layout={pastorPayload}
                verseLineBreak={verseLineBreak}
              />
            </div>
          </div>
          </section>
        </div>

      </main>
    </div>
    </TimerProvider>
    </LangContext.Provider>
  )
}
