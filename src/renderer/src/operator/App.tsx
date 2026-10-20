import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { api } from '@/lib/api'
import { paginate, pageReference } from '@/lib/pagination'
import { paginateSongItem, paginateSongNavigator, type SongPage } from '@/lib/songPagination'
import { addToDeroule, updateDerouleItem } from '@/lib/deroule'
import { LangContext, toLang, translate, useT, type Lang, type Translator } from '@/lib/i18n'
import { applyTheme, THEMES } from '@/lib/theme'
import { getReturnTimer, subscribeReturnTimer } from '@/lib/returnbus'
import { returnContentOf, type ReturnContent } from '@/lib/returncontent'
import { renderEmphasis } from '@/lib/emphasis'
import { TimerProvider } from '@/lib/timer'
import { useLivePollProjection } from '@/lib/useLivePollProjection'
import { backgroundFromSettings } from '@/lib/backgrounds'
import { stageReference } from '@/lib/format'
import type { AppSettingsView, ProjectionBackground, VerseLine, ProjectionPayload, ReturnTimer } from '@shared/types'
import type { Slide, Stage, SongNavigator } from './stage'
import BibleScreen from './screens/BibleScreen'
import { deferredScreen } from './DeferredScreen'
import OutputSelector from './OutputSelector'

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

const EMPH_COLORS = ['#f1c875', '#5aa6ff', '#22e0ad', '#ff7a6b', '#7ee081', '#ffffff']
const NAV_WIDTH_COLLAPSED = 68
const NAV_WIDTH_DEFAULT = 236
const NAV_WIDTH_EXPANDED_MIN = 188
const NAV_WIDTH_MAX = 360
const NAV_COLLAPSE_AT = 110
const PREVIEW_LAYOUT_TABS = new Set<string>(NAV_SECTIONS.flatMap((section) => section.items.map((item) => item.id)))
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

function readStoredNavWidth(): number {
  const stored = window.localStorage.getItem('ipl.nav.width')
  if (!stored) return NAV_WIDTH_DEFAULT
  const raw = Number(stored)
  return Number.isFinite(raw) ? Math.min(NAV_WIDTH_MAX, Math.max(NAV_WIDTH_EXPANDED_MIN, raw)) : NAV_WIDTH_DEFAULT
}

function readStoredNavCollapsed(): boolean {
  return window.localStorage.getItem('ipl.nav.collapsed') === '1'
}

function useClock(lang: Lang): string {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  return now.toLocaleTimeString(lang === 'en' ? 'en-GB' : 'fr-FR')
}

/** Indique si un raccourci global provient d'une zone où l'utilisateur saisit du texte. */
export function isTextEntryEvent(event: KeyboardEvent): boolean {
  return event.composedPath().some((target) => {
    if (!(target instanceof HTMLElement)) return false
    const contentEditable = target.getAttribute('contenteditable')
    return /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable || (contentEditable != null && contentEditable !== 'false')
  })
}

/** Rend un texte mot à mot : surligne par position (clé `<vid>:<index>`), cliquable si `onToggle`. */
function Words({ text, vid, emphasis, onToggle }: { text: string; vid: number; emphasis?: Set<string>; onToggle?: (vid: number, i: number, shift: boolean) => void }): JSX.Element {
  const t = useT()
  return (
    <>
      {text.split(/(\s+)/).map((tok, i) => {
        if (tok.trim() === '') return tok
        const highlighted = emphasis?.has(`${vid}:${i}`) ?? false
        const className = `${onToggle ? 'word word-action' : ''}${highlighted ? ' hl' : ''}`
        return onToggle ? (
          <button
            type="button"
            key={`${vid}-${i}`}
            className={className}
            aria-label={t('app.emphasizeWord', { word: tok })}
            aria-pressed={highlighted}
            onClick={(e) => onToggle(vid, i, e.shiftKey)}
          >
            {tok}
          </button>
        ) : (
          <span key={`${vid}-${i}`} className={className}>{tok}</span>
        )
      })}
    </>
  )
}

/** Contenu d'un moniteur : média (image/vidéo), versets avec badge, ou texte simple. */
function useAutoFitFont<T extends HTMLElement>(active: boolean, watchKey: string, max = 16, min = 7): { ref: React.RefObject<T>; style: React.CSSProperties | undefined } {
  const ref = useRef<T>(null)
  const [fontSize, setFontSize] = useState(max)

  useEffect(() => {
    if (!active) {
      setFontSize(max)
      return
    }

    let frame = 0
    const fit = (): void => {
      const el = ref.current
      if (!el) return
      const box = el.closest<HTMLElement>('.slidebox-main, .rprev-main') ?? el.parentElement
      const availableHeight = Math.max(0, (box?.clientHeight ?? el.clientHeight) - 2)
      const availableWidth = Math.max(0, (box?.clientWidth ?? el.clientWidth) - 2)
      if (!availableHeight || !availableWidth) return

      const previousFontSize = el.style.fontSize
      let next = min
      for (let size = max; size >= min; size -= 0.5) {
        el.style.fontSize = `${size}px`
        if (el.scrollHeight <= availableHeight + 1 && el.scrollWidth <= availableWidth + 1) {
          next = size
          break
        }
      }
      el.style.fontSize = previousFontSize
      setFontSize(next)
    }
    const schedule = (): void => {
      if (frame) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fit)
    }

    schedule()
    const el = ref.current
    const box = el?.closest<HTMLElement>('.slidebox-main, .rprev-main') ?? el?.parentElement ?? null
    const observer = typeof ResizeObserver !== 'undefined' && box ? new ResizeObserver(schedule) : null
    if (observer && box) observer.observe(box)
    window.addEventListener('resize', schedule)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('resize', schedule)
    }
  }, [active, max, min, watchKey])

  return { ref, style: active ? { fontSize } : undefined }
}

function SlideBox({ slide, emphasis, onToggle, compact = false, showReference = true }: { slide: Slide; emphasis?: Set<string>; onToggle?: (vid: number, i: number, shift: boolean) => void; compact?: boolean; showReference?: boolean }): JSX.Element {
  const fitKey = `${slide.title}|${slide.text}|${slide.verses?.map((v) => `${v.n}:${v.text}`).join('|') ?? ''}`
  const fit = useAutoFitFont<HTMLDivElement>(compact && !slide.media, fitKey)
  if (slide.media) {
    return (
      <>
        <div className="mslide">
          {slide.media.type === 'video'
            ? <video src={slide.media.src} poster={slide.media.poster} muted />
            : <img src={slide.media.src} alt={slide.title} />}
        </div>
        <div className="sm">{slide.title}</div>
      </>
    )
  }
  return (
    <>
      {slide.verses ? (
        <div ref={fit.ref} className={`big vlines${compact ? ' autofit' : ''}`} style={fit.style}>
          {slide.verses.map((v) => (
            <div className="vrow" key={v.n}><span className="vbadge">{v.n}</span><span><Words text={v.text} vid={v.n} emphasis={emphasis} onToggle={onToggle} /></span></div>
          ))}
        </div>
      ) : (
        <div ref={fit.ref} className={`big${compact ? ' autofit' : ''}`} style={{ whiteSpace: 'pre-line', ...fit.style }}><Words text={slide.text} vid={0} emphasis={emphasis} onToggle={onToggle} /></div>
      )}
      {showReference && <div className={`sm${slide.verses ? ' verse-ref' : ''}`}>{slide.verses ? stageReference(slide.title) : slide.title}</div>}
    </>
  )
}

function ProjectionMonitorFrame({
  background,
  children,
  className = '',
  style
}: {
  background?: ProjectionBackground
  children: React.ReactNode
  className?: string
  style?: React.CSSProperties
}): JSX.Element {
  return (
    <div className={`slidebox${className}`} style={style}>
      {background?.src ? (
        background.mediaType === 'video'
          ? <video className="slidebox-bg" src={background.src} autoPlay loop muted playsInline />
          : <img className="slidebox-bg" src={background.src} alt="" />
      ) : null}
      {background?.src && <div className="slidebox-scrim" style={{ opacity: background.scrim }} />}
      <div className="slidebox-main">{children}</div>
    </div>
  )
}

/** Contenu lisible mis en miroir sur l'écran de retour pasteur (verset/chant/texte ; rien pour un média). */
function slideContent(slide: Slide | null): ReturnContent | null {
  if (!slide || slide.media) return null
  return { ref: slide.title, text: slide.text, verses: slide.verses, emphasis: slide.emphasis, emphasisColor: slide.emphasisColor }
}

/**
 * Miniature fidèle de l'écran de retour pasteur (§4.3) : horloge en haut, contenu projeté au centre
 * (surlignage des mots compris), décompteur de parole en bas — la mise en page de la fenêtre de retour.
 */
function ReturnPreview({ content, timer, clock, idle, background, black = false, verseLineBreak = false, compact = false, showReference = true }: { content: ReturnContent | null; timer: ReturnTimer | null; clock: string; idle: string | null; background?: ProjectionBackground; black?: boolean; verseLineBreak?: boolean; compact?: boolean; showReference?: boolean }): JSX.Element {
  const emph = content?.emphasis && content.emphasis.length ? new Set(content.emphasis) : undefined
  const verseLayoutClass = content?.verses?.length ? (verseLineBreak ? ' verse-lines' : ' verse-inline') : ''
  const fitKey = content ? `${content.ref ?? ''}|${content.text}|${content.verses?.map((v) => `${v.n}:${v.text}`).join('|') ?? ''}` : ''
  const fit = useAutoFitFont<HTMLDivElement>(compact && !!content, fitKey)
  if (black) return <div className="rprev black" style={{ background: '#000' }} />
  return (
    <div className={`rprev${verseLayoutClass}`} style={{ '--emph': content?.emphasisColor ?? EMPH_COLORS[0] } as React.CSSProperties}>
      {background?.src ? (
        background.mediaType === 'video'
          ? <video className="rprev-bg" src={background.src} autoPlay loop muted playsInline />
          : <img className="rprev-bg" src={background.src} alt="" />
      ) : null}
      {background?.src && <div className="rprev-scrim" style={{ opacity: background.scrim }} />}
      {/* En haut à droite : le décompteur s'il est actif, sinon l'horloge (comme la vraie fenêtre pasteur). */}
      {timer?.text ? (
        <div className={`rprev-clock rprev-clock-timer${timer.alert ? ` ${timer.alert}` : ''}`}>
          {timer.label && <span className="rprev-timer-l">{timer.label}</span>}
          <span className="rprev-timer-v">{timer.text}</span>
        </div>
      ) : (
        <div className="rprev-clock">{clock}</div>
      )}
      <div className="rprev-main">
        {content ? (
          <>
            <div ref={fit.ref} className={`rprev-text${compact ? ' autofit' : ''}`} style={fit.style}>
              {content.verses && content.verses.length
                ? (
                    <div className="vlines">
                      {content.verses.map((v) => (
                        <div className="vrow" key={v.n}><span className="vbadge">{v.n}</span><span>{renderEmphasis(v.text, v.n, emph)}</span></div>
                      ))}
                    </div>
                  )
                : renderEmphasis(content.text, 0, emph)}
            </div>
            {showReference && content.ref && <div className={`rprev-ref${content.verses?.length ? ' verse-ref' : ''}`}>{content.verses?.length ? stageReference(content.ref) : content.ref}</div>}
          </>
        ) : idle ? (
          <div className="rprev-idle">{idle}</div>
        ) : null}
      </div>
    </div>
  )
}

export default function App(): JSX.Element {
  const [tab, setTabState] = useState<string>('bible')
  // Quitter Captation démonte l'écran et coupe la prise/diffusion en cours : confirmation préalable.
  const captationLeaveMessage = useRef('')
  const setTab = useCallback((next: string): void => {
    if (next !== 'captation' && captationLeaveMessage.current && !window.confirm(captationLeaveMessage.current)) return
    setTabState(next)
  }, [])
  const [preview, setPreview] = useState<Slide | null>(null)
  const [live, setLive] = useState<Slide | null>(null)
  const [livePayload, setLivePayload] = useState<ProjectionPayload | null>(null)
  useLivePollProjection(livePayload, (payload) => {
    setLivePayload(payload)
    if (payload.kind === 'poll') setLive({
      title: payload.question,
      text: payload.options.map((option) => `${option.label} — ${option.pct}%`).join('\n')
    })
    void api.projection.show(payload, { preserveReturn: true })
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
  const [flash, setFlash] = useState('')
  const [editingDerouleId, setEditingDerouleId] = useState<number | null>(null)
  const [derouleRev, setDerouleRev] = useState(0) // bump → recharge l'écran Déroulé
  const [vidPlaying, setVidPlaying] = useState(true)
  const [vidMuted, setVidMuted] = useState(false)
  const [vidVolume, setVidVolume] = useState(1)
  const [vidLoop, setVidLoop] = useState(false)
  // Élément <video> de l'aperçu Médias quand il « pilote » la projection (sync bidirectionnelle).
  const pilotVidRef = useRef<HTMLVideoElement | null>(null)
  const registerPilotVideo = useCallback((el: HTMLVideoElement | null) => { pilotVidRef.current = el }, [])
  const [day, setDay] = useState('')
  const refreshService = useCallback((): void => {
    // L'aperçu reste disponible, mais son ancien ID local ne doit pas éditer la nouvelle copie.
    setEditingDerouleId(null)
    api.service.current().then((service) => setDay(`${service.title} · ${service.date}`))
      .catch(() => setDay(''))
  }, [])
  const [returnTimer, setReturnTimer] = useState<ReturnTimer | null>(getReturnTimer())
  const [projectionBg, setProjectionBg] = useState<ProjectionBackground>({ scrim: 0.45 })
  const [homeBg, setHomeBg] = useState<ProjectionBackground>({ scrim: 0.45 })
  const [returnBg, setReturnBg] = useState<ProjectionBackground>({ scrim: 0.45 })
  // Contenu envoyé spécifiquement à l'écran pasteur ; sinon il reflète la projection (live). null = miroir.
  const [pastorContent, setPastorContent] = useState<ProjectionPayload | null>(null)
  const [uiLang, setUiLang] = useState<Lang>('fr')
  const [theme, setTheme] = useState('Studio')
  const [verseLineBreak, setVerseLineBreak] = useState(false)
  const [monitorTarget, setMonitorTarget] = useState<'assembly' | 'pastor'>('assembly')
  const [navCollapsed, setNavCollapsed] = useState(readStoredNavCollapsed)
  const [navWidth, setNavWidth] = useState(readStoredNavWidth)
  const t: Translator = (key, params) => translate(uiLang, key, params)
  const lang = uiLang.toUpperCase()
  const clock = useClock(uiLang)
  const displayedNavWidth = navCollapsed ? NAV_WIDTH_COLLAPSED : navWidth
  const usesPreviewLayout = PREVIEW_LAYOUT_TABS.has(tab)
  const activeNav = NAV_SECTIONS
    .flatMap((section): Array<{ id: string; icon: string }> => section.items.map((item) => item))
    .find((item) => item.id === tab) ?? NAV_SECTIONS[0].items[0]
  const applyDefaultBackgrounds = useCallback(async (settings: AppSettingsView): Promise<void> => {
    const media = await api.media.list('Tous')
    const projectionBg = backgroundFromSettings(settings, media, 'projection')
    const pastorBg = backgroundFromSettings(settings, media, 'return')
    setProjectionBg(projectionBg)
    setHomeBg(backgroundFromSettings(settings, media, 'home'))
    setReturnBg(pastorBg)
    await api.projection.setBackground(projectionBg)
    await api.returnScreen.setBackground(pastorBg)
  }, [])

  useEffect(() => {
    refreshService()
    api.settings.get().then((s) => {
      setUiLang(toLang(s.appLanguage))
      setTheme(s.theme)
      setVerseLineBreak(s.verseLineBreak)
      void applyDefaultBackgrounds(s)
    })
  }, [applyDefaultBackgrounds, refreshService])
  useEffect(() => { applyTheme(theme); void api.projection.setTheme(theme) }, [theme])
  // Décompteur pasteur poussé par l'écran Minuteurs → reflété dans l'« Aperçu / En Direct Pasteur ».
  useEffect(() => subscribeReturnTimer(setReturnTimer), [])
  useEffect(() => api.projection.onBackground(setProjectionBg), [])
  useEffect(() => api.returnScreen.onBackground(setReturnBg), [])

  /** Projette la page `idx` d'un passage paginé (et reflète dans le moniteur live). */
  const withVerseLayout = useCallback((payload: ProjectionPayload): ProjectionPayload => (
    payload.kind === 'verse' ? { ...payload, verseLineBreak } : payload
  ), [verseLineBreak])

  const showPage = (p: Omit<VersePager, 'idx'>, idx: number): void => {
    const slide = slideForVersePage(p, idx)
    const payload = withVerseLayout({ kind: 'verse', text: slide.text, reference: slide.title, verses: slide.verses ?? [], emphasis: p.emphasis, emphasisColor: p.emphasisColor })
    setLivePayload(payload)
    api.projection.show(payload)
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
    void api.projection.show(payload)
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

  const stage: Stage = {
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
      const slide: Slide =
        payload.kind === 'verse'
          ? { title: payload.reference, text: payload.text, verses: payload.verses, emphasis: payload.emphasis, emphasisColor: payload.emphasisColor }
          : payload.kind === 'song'
            ? { title: payload.title, text: payload.text, emphasis: payload.emphasis, emphasisColor: payload.emphasisColor }
            : { title: '', text: 'text' in payload ? payload.text : '' }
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
        api.projection.show(nextPayload)
        setLive(slide)
        setPastorContent(null) // la projection assemblée reprend la main sur l'écran pasteur
      }
    }
  }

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
  const changePerPage = (val: PerPage): void => {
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

  /** Construit le payload + le slide de l'aperçu courant (emphase comprise), ou null s'il n'y a pas d'aperçu. */
  const buildPreview = (): { payload: ProjectionPayload; slide: Slide } | null => {
    if (!preview) return null
    const emph = emphasis.size ? [...emphasis] : undefined
    const color = emph ? emphColor : undefined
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
    const emph = emphasis.size ? [...emphasis] : undefined
    const color = emph ? emphColor : undefined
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
    void api.returnScreen.setContent(payload)
    setPastorContent(payload)
    setFlash(t('app.sentPastor'))
    window.setTimeout(() => setFlash(''), 1600)
  }

  /** Ajoute l'aperçu courant au déroulé en conservant l'emphase choisie. */
  const addPreviewToDeroule = (): void => {
    if (!preview) return
    const emph = emphasis.size ? [...emphasis] : undefined
    const color = emph ? emphColor : undefined
    const payload: ProjectionPayload | null = previewPayload
      ? previewPayload.kind === 'verse' || previewPayload.kind === 'song'
        ? { ...previewPayload, emphasis: emph, emphasisColor: color }
        : previewPayload
      : preview.verses
        ? { kind: 'verse', text: preview.text, reference: preview.title, verses: preview.verses, emphasis: emph, emphasisColor: color }
        : null
    if (!payload) return
    const label = preview.title.replace(/ · ([\p{Lu}0-9]+)$/u, ' ($1)')
    void addToDeroule(label, payload.kind === 'song' ? 'song' : 'verse', payload).then(() => {
      setDerouleRev((r) => r + 1)
      setFlash(t('core.addedToPlan', { label }))
      window.setTimeout(() => setFlash(''), 1800)
    }).catch((error: unknown) => setFlash(error instanceof Error ? error.message : t('core.addPlanError')))
  }

  /** Enregistre l'emphase modifiée dans l'élément de déroulé en cours d'édition. */
  const updatePreviewInDeroule = (): void => {
    if (editingDerouleId == null || !previewPayload || (previewPayload.kind !== 'verse' && previewPayload.kind !== 'song')) return
    const emph = emphasis.size ? [...emphasis] : undefined
    const color = emph ? emphColor : undefined
    void updateDerouleItem(editingDerouleId, { payload: { ...previewPayload, emphasis: emph, emphasisColor: color } }).then(() => {
      setDerouleRev((r) => r + 1)
      setFlash(t('app.planUpdated'))
      window.setTimeout(() => setFlash(''), 1800)
    }).catch((error: unknown) => setFlash(error instanceof Error ? error.message : t('app.updatePlanError')))
  }

  // Défilement des pages au clavier (PageUp / PageDown), hors saisie de texte.
  useEffect(() => {
    if (!paged && !songPager) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return
      if (isTextEntryEvent(e)) return
      if (e.key === 'PageDown') {
        e.preventDefault()
        songPager ? flipSong(1) : flipPage(1)
      } else if (e.key === 'PageUp') {
        e.preventDefault()
        songPager ? flipSong(-1) : flipPage(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [paged, songPager, preview, editingDerouleId])

  const project = (payload: Parameters<typeof api.projection.show>[0], slide?: Slide | null): void => {
    setPaged(null)
    setSongPager(null)
    setPastorContent(null) // écran noir/vide/masquer : l'écran pasteur suit la projection
    const nextPayload = withVerseLayout(payload)
    setLivePayload(nextPayload)
    void api.projection.show(nextPayload)
    if (slide !== undefined) setLive(slide)
  }

  const showHome = (): void => {
    project({ kind: 'home', background: homeBg }, null)
  }

  /** Change le thème de l'interface depuis l'entête (appliqué + persisté + envoyé à la projection). */
  const changeTheme = (name: string): void => { setTheme(name); void api.settings.save({ theme: name }) }

  const setNavCollapsedPersisted = (collapsed: boolean): void => {
    setNavCollapsed(collapsed)
    window.localStorage.setItem('ipl.nav.collapsed', collapsed ? '1' : '0')
  }

  const toggleNavCollapsed = (): void => {
    setNavCollapsedPersisted(!navCollapsed)
  }

  const resetNavWidth = (): void => {
    setNavCollapsedPersisted(false)
    setNavWidth(NAV_WIDTH_DEFAULT)
    window.localStorage.setItem('ipl.nav.width', String(NAV_WIDTH_DEFAULT))
  }

  const resizeNavFromKeyboard = (e: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    const step = e.shiftKey ? 24 : 8
    const next = e.key === 'Home'
      ? NAV_WIDTH_EXPANDED_MIN
      : e.key === 'End'
        ? NAV_WIDTH_MAX
        : Math.min(NAV_WIDTH_MAX, Math.max(NAV_WIDTH_EXPANDED_MIN, navWidth + (e.key === 'ArrowLeft' ? -step : step)))
    setNavCollapsedPersisted(false)
    setNavWidth(next)
    window.localStorage.setItem('ipl.nav.width', String(next))
  }

  const startNavResize = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    let lastWidth = displayedNavWidth
    let lastCollapsed = navCollapsed
    document.body.classList.add('resizing-nav')

    const onMove = (ev: PointerEvent): void => {
      const next = Math.min(NAV_WIDTH_MAX, Math.max(NAV_WIDTH_COLLAPSED, ev.clientX))
      lastWidth = next
      if (next <= NAV_COLLAPSE_AT) {
        lastCollapsed = true
        setNavCollapsed(true)
        return
      }
      lastCollapsed = false
      const expandedWidth = Math.max(NAV_WIDTH_EXPANDED_MIN, next)
      setNavCollapsed(false)
      setNavWidth(expandedWidth)
    }

    const onUp = (): void => {
      document.body.classList.remove('resizing-nav')
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.localStorage.setItem('ipl.nav.collapsed', lastCollapsed ? '1' : '0')
      if (!lastCollapsed) {
        const expandedWidth = Math.max(NAV_WIDTH_EXPANDED_MIN, Math.min(NAV_WIDTH_MAX, lastWidth))
        window.localStorage.setItem('ipl.nav.width', String(expandedWidth))
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  // Raccourcis globaux hors saisie : B = Bible, M = Minuteurs, H = Accueil, ⏎ = Projeter.
  const actionsRef = useRef({ projectPreview, showHome })
  actionsRef.current = { projectPreview, showHome }
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return
      if (isTextEntryEvent(e)) return
      const a = actionsRef.current
      const k = e.key.toLowerCase()
      if (k === 'b') { e.preventDefault(); setTab('bible') }
      else if (k === 'm') { e.preventDefault(); setTab('minuteurs') }
      else if (k === 'h') { e.preventDefault(); a.showHome() }
      else if (e.key === 'Enter' && !(el && /^(BUTTON|A)$/.test(el.tagName))) { e.preventDefault(); a.projectPreview() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const previewEmphasis = emphasis.size ? [...emphasis] : undefined
  const previewSongPages = previewPayload?.kind === 'song'
    ? paginateSongItem({ ...previewPayload, emphasis: previewEmphasis, emphasisColor: emphColor })
    : null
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
  const pastorHasSignal = Boolean(pastorContent || live || returnTimer)
  const verseLayoutClassFor = (slide: Slide | null | undefined): string =>
    slide?.verses?.length ? (verseLineBreak ? ' verse-lines' : ' verse-inline') : ''
  const hasSongPager = !!songPager && songPager.items.length > 1
  const hasSongPages = !!songPager?.items.some((item) => item.pageCount > 1)
  const canGoPrevious = songPager ? songPager.idx > 0 : !!paged && paged.idx > 0
  const canGoNext = songPager ? songPager.idx < songPager.items.length - 1 : !!paged && paged.idx < paged.pages.length - 1
  const pagerLabel = songPager
    ? `${songPager.idx + 1}/${songPager.items.length}`
    : paged
      ? `${paged.idx + 1}/${paged.pages.length}`
      : ''
  const moveProjection = (dir: -1 | 1): void => {
    if (songPager) flipSong(dir)
    else flipPage(dir)
  }

  const projectionPager = (
    <div className="headproj" role="group" aria-label={t('app.projectionPagination')}>
      <button type="button" className="tb" onClick={() => moveProjection(-1)} disabled={!canGoPrevious} title={songPager && !hasSongPages ? t('app.previousSectionKey') : t('app.previousPageKey')} aria-label={songPager && !hasSongPages ? t('app.previousSection') : t('app.previousPage')} aria-keyshortcuts="PageUp"><i className="ti ti-player-skip-back" /></button>
      <button type="button" className="tb go" onClick={projectPreview} title={t('app.projectPreviewKey')} aria-label={t('app.projectPreview')} aria-keyshortcuts="Enter"><i className="ti ti-device-tv" /> <span>{t('core.project')}</span></button>
      <button type="button" className="tb" onClick={() => moveProjection(1)} disabled={!canGoNext} title={songPager && !hasSongPages ? t('app.nextSectionKey') : t('app.nextPageKey')} aria-label={songPager && !hasSongPages ? t('app.nextSection') : t('app.nextPage')} aria-keyshortcuts="PageDown"><i className="ti ti-player-skip-forward" /></button>
      {(paged || hasSongPager) && <span className="pageind">{pagerLabel}</span>}
      <span className="perpage" title={t('app.projectedPerPage')}>
        <i className="ti ti-layout-rows" />
        <select className="fselect mini" value={String(perPage)} onChange={(e) => changePerPage(e.target.value === 'auto' ? 'auto' : Number(e.target.value))} aria-label={t('core.versesPerPage')}>
          <option value="auto">Auto</option>
          {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}/page</option>)}
        </select>
      </span>
    </div>
  )

  return (
    <LangContext.Provider value={uiLang}>
    <TimerProvider>
    <div className={`op${navCollapsed ? ' nav-collapsed' : ''}`} style={{ '--nav-w': `${displayedNavWidth}px` } as React.CSSProperties}>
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
        <div className="nuser"><div className="av">JD</div><div className="nuser-label">Jean — {t('app.operator')}</div></div>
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
            <span className="top-id-copy">
              <h1 className="ttl">{t(`nav.${tab}`)}</h1>
              <span className="day">{day || '—'}</span>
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
            <OutputSelector />
            <label className="themesel" title={t('app.interfaceTheme')}>
              <i className="ti ti-palette" />
              <select value={theme} onChange={(e) => changeTheme(e.target.value)} aria-label={t('app.theme')}>
                {Object.keys(THEMES).map((th) => <option key={th} value={th}>{th}</option>)}
              </select>
            </label>
            <div className="chip">{lang}</div>
          </div>
        </header>

        <div className={`content content-${tab}${usesPreviewLayout ? ' content-preview-grid' : ''}`}>
          {tab === 'bible' && <BibleScreen stage={stage} perPage={perPage} onPerPageChange={changePerPage} />}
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
          {tab === 'captation' && <CaptationScreen onBusyChange={(busy) => { captationLeaveMessage.current = busy ? t('capture.leaveConfirm') : '' }} />}
          {tab === 'sondages' && <SondagesScreen stage={stage} livePayload={livePayload} />}
          {tab === 'projection' && <ProjectionScreen stage={stage} live={live} livePayload={livePayload} onProjectionBackgroundChange={setProjectionBg} onHomeBackgroundChange={setHomeBg} onReturnBackgroundChange={setReturnBg} onReturnContentChange={setPastorContent} onOpenTimers={() => setTab('minuteurs')} />}
          {tab === 'parametres' && <ParametresScreen onSaved={(st) => { setUiLang(toLang(st.appLanguage)); setTheme(st.theme); setVerseLineBreak(st.verseLineBreak); void applyDefaultBackgrounds(st) }} onThemeChange={setTheme} />}

          <section className={`monitor-dock monitor-dock-${monitorTarget}`} aria-labelledby="monitor-dock-title">
            <header className="monitor-dock-head">
              <div className="monitor-dock-title">
                <span className="monitor-eyebrow">{t('monitor.control')}</span>
                <h2 id="monitor-dock-title">{t('monitor.previewLive')}</h2>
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
                    <input className="vvol" type="range" min={0} max={1} step={0.05} value={vidMuted ? 0 : vidVolume} onChange={(e) => vidSetVolume(Number(e.target.value))} title={t('core.volume')} />
                    <button className={`iconbtn${vidLoop ? ' on' : ''}`} aria-pressed={vidLoop} onClick={vidToggleLoop} title={t('core.loop')}><i className="ti ti-repeat" aria-hidden="true" /></button>
                  </div>
                )}
                {monitorTarget === 'assembly' && emphMode && preview && (
                  <div className="monitor-actions monitor-colors" title={`${t('app.clickWord')} ${t('app.shiftClick')} ${t('app.selectPhrase')}`}>
                    <span className="swatches">
                      {EMPH_COLORS.map((c) => (
                        <button key={c} className={`sw${c === emphColor ? ' on' : ''}`} style={{ background: c }} onClick={() => setEmphColor(c)} aria-label={t('app.color', { color: c })} title={t('app.highlightColor')} />
                      ))}
                    </span>
                    <span className="sr-only">{t('app.clickWord')} {t('app.shiftClick')} {t('app.selectPhrase')}</span>
                  </div>
                )}
                {preview && (
                  <div className="monitor-actions monitor-send">
                    {flash && <span className="hlhint ok" role="status" aria-live="polite"><i className="ti ti-check" aria-hidden="true" /> {flash}</span>}
                    <button className="hlbtn go" onClick={projectPreview} title={t('app.projectRoomHint')} aria-label={t('mon.pushScreen')}>
                      <i className="ti ti-device-tv" aria-hidden="true" /> <span>{t('mon.pushScreen')}</span>
                    </button>
                    <button className="hlbtn go pastor" onClick={pushToPastor} title={t('app.projectPastorHint')} aria-label={t('mon.pushPastor')}>
                      <i className="ti ti-broadcast" aria-hidden="true" /> <span>{t('mon.pushPastor')}</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="monitor-tabs" role="tablist" aria-label={t('monitor.target')}>
                <button
                  type="button"
                  role="tab"
                  id="monitor-tab-assembly"
                  aria-controls="monitor-panel-assembly"
                  aria-selected={monitorTarget === 'assembly'}
                  className={monitorTarget === 'assembly' ? 'on' : ''}
                  onClick={() => setMonitorTarget('assembly')}
                >
                  <i className="ti ti-device-tv" />
                  <span>{t('monitor.assembly')}</span>
                  <span className={`monitor-signal${live ? ' on' : ''}`}>{live ? t('monitor.liveShort') : t('monitor.ready')}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  id="monitor-tab-pastor"
                  aria-controls="monitor-panel-pastor"
                  aria-selected={monitorTarget === 'pastor'}
                  className={monitorTarget === 'pastor' ? 'on' : ''}
                  onClick={() => setMonitorTarget('pastor')}
                >
                  <i className="ti ti-broadcast" />
                  <span>{t('monitor.pastor')}</span>
                  <span className={`monitor-signal${pastorHasSignal ? ' on' : ''}`}>{pastorHasSignal ? t('monitor.liveShort') : t('monitor.ready')}</span>
                </button>
              </div>
            </header>

          <div
            id="monitor-panel-assembly"
            className="mon monitor-set monitor-assembly"
            role="tabpanel"
            aria-labelledby="monitor-tab-assembly"
            hidden={monitorTarget !== 'assembly'}
          >
            <div className={`monitor-panel monitor-preview${previewDisplay ? ' has-signal' : ' is-idle'}`}>
              <div className="mh"><i className="ti ti-eye" /> {t('mon.preview')}</div>
              <ProjectionMonitorFrame background={previewDisplay?.media ? undefined : projectionBg} className={`${verseLayoutClassFor(previewDisplay)}${emphMode ? ' emph' : ''}`} style={{ '--emph': emphColor } as React.CSSProperties}>
                {previewDisplay ? <SlideBox slide={previewDisplay} emphasis={previewSongPage ? new Set(previewSongPage.emphasis ?? []) : emphasis} onToggle={emphMode ? toggleVisibleToken : undefined} compact={usesPreviewLayout} showReference={!usesPreviewLayout} /> : (<div className="sm">{t('mon.previewEmpty')}</div>)}
              </ProjectionMonitorFrame>
            </div>
            <div className={`monitor-panel monitor-live${live ? ' has-signal' : ' is-idle'}`}>
              <div className="mh"><span className="dot" /> {t('mon.live')}</div>
              <ProjectionMonitorFrame background={live?.media ? undefined : projectionBg} className={verseLayoutClassFor(live)} style={{ '--emph': live?.emphasisColor ?? EMPH_COLORS[0] } as React.CSSProperties}>
                {live ? <SlideBox slide={live} emphasis={live.emphasis ? new Set(live.emphasis) : undefined} compact={usesPreviewLayout} showReference={!usesPreviewLayout} /> : (<div className="sm">{t('mon.nothing')}</div>)}
              </ProjectionMonitorFrame>
            </div>
          </div>

          {/* Écran de retour pasteur (§4.3) : aperçu de ce que voit le pasteur (horloge + contenu + décompteur). */}
          <div
            id="monitor-panel-pastor"
            className="mon monitor-set monitor-pastor"
            role="tabpanel"
            aria-labelledby="monitor-tab-pastor"
            hidden={monitorTarget !== 'pastor'}
          >
            <div className={`monitor-panel monitor-preview${previewDisplay ? ' has-signal' : ' is-idle'}`}>
              <div className="mh"><i className="ti ti-device-tv" /> {t('mon.previewPastor')}</div>
              <ReturnPreview
                content={slideContent(previewDisplay)}
                timer={returnTimer} clock={clock} idle={null} background={returnBg} verseLineBreak={verseLineBreak}
                compact={usesPreviewLayout} showReference={!usesPreviewLayout}
              />
            </div>
            <div className={`monitor-panel monitor-live${pastorHasSignal ? ' has-signal' : ' is-idle'}`}>
              <div className="mh"><span className="dot" /> {t('mon.livePastor')}</div>
              <ReturnPreview
                content={pastorContent ? returnContentOf(pastorContent) : slideContent(live)}
                black={(pastorContent ?? livePayload)?.kind === 'black'}
                timer={returnTimer}
                clock={clock}
                idle={null}
                background={pastorContent?.kind === 'home' ? pastorContent.background ?? returnBg : returnBg}
                verseLineBreak={verseLineBreak}
                compact={usesPreviewLayout} showReference={!usesPreviewLayout}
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
