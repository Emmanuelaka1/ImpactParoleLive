import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { MediaItem, MediaPatch, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { forgetChurchBrandMedia } from '@/lib/churchBrandBus'
import { parseTags, formatTags } from '@/lib/tags'
import { useT } from '@/lib/i18n'
import type { Stage, Slide } from '../stage'
import EmptyState from '../EmptyState'
import { LiveStatus, useSettled } from '../LiveStatus'

const CATEGORIES = ['Tous', 'Fonds', 'Annonces', 'Événements', 'Prédication', 'Logos', 'Vidéos']
const RIGHTS = ['Domaine public', 'Libre de droits', 'Sous licence', 'Usage interne', 'Achat / abonnement', 'Inconnu']
const ICON: Record<MediaItem['type'], string> = { image: 'ti-photo', video: 'ti-video', logo: 'ti-discount' }
const TYPE_KEY: Record<MediaItem['type'], string> = { image: 'media.type.image', video: 'media.type.video', logo: 'media.type.logo' }
const searchable = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase()

const fmt = (s: number): string =>
  Number.isFinite(s) && s >= 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00'

interface Props {
  stage: Stage
  live?: Slide | null
  /** État de lecture partagé (barre EN DIRECT) — l'aperçu pilote s'affiche en cohérence. */
  playing?: boolean
  onPlayingChange?: (playing: boolean) => void
  /** Enregistre l'élément <video> de l'aperçu auprès d'App quand il pilote la projection. */
  registerPilotVideo?: (el: HTMLVideoElement | null) => void
}

/**
 * Image de la grille : la vignette réduite quand le média en a une (fonds intégrés, 400×225),
 * sinon l'image entière. Une vignette illisible retombe sur l'image entière.
 */
function ImageThumb({ m }: { m: MediaItem }): JSX.Element {
  const [thumbFailed, setThumbFailed] = useState(false)
  const useThumb = !!m.thumb && !thumbFailed
  return (
    <img
      src={useThumb ? m.thumb : m.src}
      alt={m.title}
      loading="lazy"
      decoding="async"
      onError={useThumb ? () => setThumbFailed(true) : undefined}
    />
  )
}

/** La grille ne monte aucun lecteur vidéo : poster persistant ou icône de repli. */
function Thumb({ m, onPosterError }: { m: MediaItem; onPosterError: () => void }): JSX.Element {
  if (m.type === 'video') {
    return (
      <>
        {m.poster ? <img src={m.poster} alt="" loading="lazy" decoding="async" onError={onPosterError} /> : <i className="ti ti-video" aria-hidden="true" />}
        <span className="mplay"><i className="ti ti-player-play-filled" aria-hidden="true" /></span>
      </>
    )
  }
  if (m.src) return <ImageThumb key={`${m.thumb ?? ''}|${m.src ?? ''}`} m={m} />
  return <i className={`ti ${ICON[m.type]}`} />
}

/**
 * Transport de l'aperçu vidéo. La position change ~4 fois par seconde pendant la lecture :
 * elle reste dans ce composant pour ne pas re-rendre (ni refiltrer) toute la grille en direct.
 * Monté avec `key` = média sélectionné : il repart de zéro à chaque nouvelle vidéo.
 */
function VideoTransport({ videoRef, playing, onToggle }: { videoRef: RefObject<HTMLVideoElement>; playing: boolean; onToggle: () => void }): JSX.Element {
  const t = useT()
  const [cur, setCur] = useState(0)
  const [dur, setDur] = useState(0)
  useEffect(() => {
    const v = videoRef.current
    if (!v) return undefined
    const onTime = (): void => setCur(v.currentTime)
    const onDuration = (): void => setDur(v.duration)
    if (v.readyState >= 1) onDuration()
    v.addEventListener('timeupdate', onTime)
    v.addEventListener('loadedmetadata', onDuration)
    v.addEventListener('durationchange', onDuration)
    return () => {
      v.removeEventListener('timeupdate', onTime)
      v.removeEventListener('loadedmetadata', onDuration)
      v.removeEventListener('durationchange', onDuration)
    }
  }, [videoRef])
  const onScrub = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const v = videoRef.current
    if (!v) return
    const time = Number(e.target.value)
    v.currentTime = time
    setCur(time)
  }
  return (
    <div className="vtransport">
      <button className="vtbtn" onClick={onToggle} title={t(playing ? 'core.pause' : 'core.play')}>
        <i className={`ti ${playing ? 'ti-player-pause-filled' : 'ti-player-play-filled'}`} />
      </button>
      <span className="vttime">{fmt(cur)}</span>
      <input
        className="vtprog"
        type="range"
        min={0}
        max={dur || 0}
        step={0.1}
        value={Math.min(cur, dur || 0)}
        onChange={onScrub}
        disabled={!dur}
        title={t('media.playbackPosition')}
      />
      <span className="vttime">{fmt(dur)}</span>
    </div>
  )
}

export default function MediasScreen({ stage, live, playing, onPlayingChange, registerPilotVideo }: Props): JSX.Element {
  const t = useT()
  const [category, setCategory] = useState('Tous')
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<MediaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const request = useRef(0)
  const posterAttempts = useRef(new Set<string>())
  const posterPending = useRef(false)
  const [posterBusyId, setPosterBusyId] = useState<number | null>(null)
  const mounted = useRef(true)
  const [selId, setSelId] = useState<number | null>(null)
  const previewRef = useRef<HTMLVideoElement>(null)
  const [elPlaying, setElPlaying] = useState(false) // état réel de l'élément d'aperçu
  const [tagsInput, setTagsInput] = useState('')

  const reload = useCallback(async (): Promise<void> => {
    const current = ++request.current
    setLoading(true)
    setLoadError(false)
    try {
      const loaded = await api.media.list('Tous')
      if (current === request.current) {
        posterAttempts.current.clear()
        setItems([...loaded])
      }
    } catch {
      if (current === request.current) setLoadError(true)
    } finally {
      if (current === request.current) setLoading(false)
    }
  }, [])
  useEffect(() => {
    mounted.current = true
    void reload()
    return () => { request.current++; mounted.current = false }
  }, [reload])

  const mutate = async (action: () => Promise<void>, errorKey: string): Promise<void> => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try { await action() } catch { setError(errorKey) } finally {
      pending.current = false
      setBusy(false)
    }
  }

  const importMedia = async (): Promise<void> => {
    await mutate(async () => {
      const added = await api.media.import()
      if (!added.length) return
      setCategory('Tous')
      setQuery('')
      await reload()
      setSelId(added[0].id)
    }, 'media.importError')
  }

  // Étiquettes traduites des valeurs stockées en français ; une valeur personnalisée s'affiche telle quelle.
  const storedLabel = (prefix: string, value: string): string => {
    const label = t(`${prefix}${value}`)
    return label === `${prefix}${value}` ? value : label
  }
  const categoryLabel = (value: string): string => storedLabel('media.cat.', value)
  const rightsLabel = (value: string): string => storedLabel('media.right.', value)
  const typeLabel = (type: MediaItem['type']): string => t(TYPE_KEY[type])

  const sel = items.find((m) => m.id === selId) ?? null
  const visibleItems = useMemo(() => {
    const terms = searchable(query).trim().split(/\s+/).filter(Boolean)
    return items.filter((m) => {
      if (category !== 'Tous' && m.category !== category) return false
      const text = searchable([m.title, m.category, ...(m.tags ?? [])].join(' '))
      return terms.every((term) => text.includes(term))
    })
  }, [items, category, query])
  const mediaCount = `${visibleItems.length} / ${items.length} ${t('media.count')}`
  // Le compteur suit la frappe : il n'est annoncé qu'une fois la recherche stable. Le contenu
  // entier de la région est retenu (conditions comprises) : à la fin d'un chargement, elle ne
  // reçoit jamais le compte du montage (« 0 / 0 ») ni celui d'avant un rechargement.
  const announcedMediaCount = useSettled(!loading && !loadError ? mediaCount : '')
  const requestPoster = useCallback(async (media: MediaItem, retry = false): Promise<void> => {
    if (posterPending.current || !media.src) return
    posterPending.current = true
    posterAttempts.current.add(`${media.id}:${media.src}`)
    setPosterBusyId(media.id)
    try {
      const updated = await api.media.generatePoster(media.id, retry)
      if (mounted.current && updated) setItems((previous) => previous.map((item) => item.id === media.id && item.src === media.src
        ? { ...item, poster: updated.poster, posterStatus: updated.posterStatus ?? (updated.poster ? 'ready' : 'unavailable') } : item))
    } catch {
      if (mounted.current) setItems((previous) => previous.map((item) => item.id === media.id ? { ...item, posterStatus: 'unavailable' } : item))
    } finally {
      posterPending.current = false
      if (mounted.current) setPosterBusyId(null)
    }
  }, [])
  useEffect(() => {
    if (posterPending.current || loading) return
    const next = visibleItems.find((media) => media.type === 'video' && media.src && !media.poster && media.posterStatus !== 'unavailable' && !posterAttempts.current.has(`${media.id}:${media.src}`))
    if (next) void requestPoster(next)
  }, [visibleItems, loading, posterBusyId, requestPoster])
  const posterUnavailable = (id: number): void => setItems((previous) => previous.map((item) => item.id === id ? { ...item, poster: undefined, posterStatus: 'unavailable' } : item))
  // Changer de filtre conserve l'aperçu et le pilotage de la vidéo sélectionnée
  // (le transport, monté par média, repart de zéro de lui-même).
  useEffect(() => {
    setElPlaying(false)
  }, [sel?.id])
  // L'aperçu « pilote » la projection uniquement quand le média prévisualisé est celui projeté.
  const piloting = !!sel && sel.type === 'video' && !!live?.media && live.media.src === sel.src

  // Aperçu muet pendant le pilotage (le son sort de la projection → pas d'écho) ; audible en simple prévisualisation.
  useEffect(() => {
    const v = previewRef.current
    if (v) v.muted = piloting
  }, [piloting, selId])

  // Enregistre/retire l'élément auprès d'App pour que la barre EN DIRECT pilote le même <video>.
  useEffect(() => {
    registerPilotVideo?.(piloting ? previewRef.current : null)
    return () => registerPilotVideo?.(null)
  }, [piloting, selId, registerPilotVideo])

  // Au début du pilotage, aligne l'aperçu sur la projection (qui démarre en lecture automatique).
  useEffect(() => {
    if (!piloting) return
    const v = previewRef.current
    if (v && playing && v.paused) void v.play().catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piloting])

  /** Commande de pilotage à la projection (no-op si l'aperçu ne pilote pas). */
  const ctl = (action: 'play' | 'pause' | 'seek', value?: number): void => {
    if (piloting) void api.projection.control({ action, value })
  }
  const onElPlay = (): void => { setElPlaying(true); if (piloting) onPlayingChange?.(true); ctl('play') }
  const onElPause = (): void => { setElPlaying(false); if (piloting) onPlayingChange?.(false); ctl('pause') }
  const togglePlay = (): void => {
    const v = previewRef.current
    if (!v) return
    if (v.paused) void v.play().catch(() => {})
    else v.pause()
  }
  const shownPlaying = piloting ? !!playing : elPlaying

  const payloadOf = (m: MediaItem): ProjectionPayload => ({
    kind: 'image', label: m.title, color: m.color, src: m.src, mediaType: m.type === 'video' ? 'video' : 'image', poster: m.poster
  })
  const slideOf = (m: MediaItem): Slide => ({
    title: `${typeLabel(m.type)} · ${categoryLabel(m.category)}`,
    text: m.title,
    media: m.src ? { src: m.src, type: m.type === 'video' ? 'video' : 'image', poster: m.poster } : undefined
  })
  const project = (m: MediaItem): void => stage.go(payloadOf(m), slideOf(m))
  const removeMedia = async (m: MediaItem): Promise<void> => {
    if (pending.current) return
    const ok = window.confirm(t('media.removeConfirm', { title: m.title }))
    if (!ok) return
    await mutate(async () => {
      if (!await api.media.remove(m.id)) throw new Error('Media not removed')
      if (selId === m.id) {
        setSelId(null)
        setTagsInput('')
      }
      if (m.src && live?.media?.src === m.src) stage.go({ kind: 'clear' }, { title: t('media.hide'), text: '' })
      // Logo de l'église ou thème du mois supprimé (le main l'a retiré des réglages) : moniteurs,
      // projection et miroirs l'effacent aussitôt, une image déjà affichée ne signalant aucune erreur
      // de chargement. L'autre image, toujours là, reste affichée.
      void forgetChurchBrandMedia(m.id)?.catch(() => undefined)
      await reload()
    }, 'media.removeError')
  }

  // Initialise l'éditeur de tags à la sélection d'un média.
  useEffect(() => { setTagsInput(formatTags(sel?.tags)) }, [sel?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const saveMeta = (patch: MediaPatch): void => {
    if (!sel) return
    if (patch.tags && formatTags(patch.tags) === formatTags(sel.tags)) return
    const id = sel.id
    void mutate(async () => {
      const updated = await api.media.update(id, patch)
      if (!updated) throw new Error('Media not updated')
      setItems((previous) => previous.map((item) => item.id === id ? { ...updated } : item))
    }, 'media.saveError')
  }

  return (
    <div className="grid2 media-screen">
      <div className="card media-library">
        <div className="ch"><i className="ti ti-photo" /> {t('media.library')}
          <span className="ch-r"><button className="btn primary" disabled={busy} onClick={() => void importMedia()}><i className="ti ti-upload" /> {t('media.importBtn')}</button></span>
        </div>
        <div className="search">
          <i className="ti ti-search" aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('media.search')} placeholder={t('media.search')} />
        </div>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button key={c} className={`cp${c === category ? ' on' : ''}`} aria-pressed={c === category} onClick={() => setCategory(c)}>{categoryLabel(c)}</button>
          ))}
        </div>
        {error && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {t(error)}</div>}
        {loadError && <div className="flashline danger" role="alert"><i aria-hidden="true" className="ti ti-alert-triangle" /> {t('media.loadError')} <button className="btn" onClick={() => void reload()}>{t('media.retry')}</button></div>}
        <LiveStatus className="hintline">{loading && t('media.loading')}</LiveStatus>
        {!loading && !loadError && <div className="hintline">{mediaCount}</div>}
        <LiveStatus className="sr-only">{announcedMediaCount}</LiveStatus>
        {!loading && !loadError && visibleItems.length === 0 ? (
          <div className="empty">
            {query.trim() || category !== 'Tous' ? <>{t('media.noResults')} <button className="btn" onClick={() => { setQuery(''); setCategory('Tous') }}>{t('media.resetFilters')}</button></> : t('media.emptyLibrary')}
          </div>
        ) : (
          <div className="mgrid" aria-busy={loading}>
            {visibleItems.map((m) => (
              <div key={m.id} className={`mwrap${selId === m.id ? ' on' : ''}`}>
              <button
                className={`mtile${selId === m.id ? ' on' : ''}`}
                aria-pressed={selId === m.id}
                onClick={() => setSelId(m.id)}
                onDoubleClick={() => project(m)}
                title={m.title}
                aria-label={m.title}
              >
                <div className="mthumb" style={{ background: m.color }}>
                  <Thumb m={m} onPosterError={() => posterUnavailable(m.id)} />
                  <span className="mbadge">{typeLabel(m.type)}</span>
                  {selId === m.id && <span className="mselected" aria-hidden="true"><i className="ti ti-check" /></span>}
                </div>
                <div className="mt media-title">{m.title}</div>
              </button>
              <button className="mdel" disabled={busy} title={t('media.removeItem', { title: m.title })} aria-label={t('media.removeItem', { title: m.title })} onClick={() => void removeMedia(m)}>
                <i className="ti ti-trash" />
              </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card media-detail">
        {!sel ? (
          <EmptyState icon="ti-photo-search" title={t('media.emptyTitle')} description={t('media.empty')} fill>
            <button className="btn" disabled={busy} onClick={() => void importMedia()}><i className="ti ti-upload" /> {t('media.importBtn')}</button>
          </EmptyState>
        ) : (
          <>
            <div className="ch media-detail-head"><i aria-hidden="true" className="ti ti-eye" /> <span className="media-detail-title">{t('media.previewOf', { title: sel.title })}</span>
              <span className="media-detail-meta">{typeLabel(sel.type)} · {categoryLabel(sel.category)}</span>
            </div>
            <div className="mpreview">
              {sel.type === 'video' ? (
                <video
                  key={sel.id}
                  ref={previewRef}
                  src={sel.src}
                  poster={sel.poster}
                  playsInline
                  preload="metadata"
                  onPlay={onElPlay}
                  onPause={onElPause}
                  onSeeked={(e) => ctl('seek', e.currentTarget.currentTime)}
                />
              ) : sel.src ? (
                <img src={sel.src} alt={sel.title} />
              ) : (
                <i className={`ti ${ICON[sel.type]}`} />
              )}
            </div>
            {sel.type === 'video' && (
              <>
                <LiveStatus className="hintline">{posterBusyId === sel.id && t('media.posterGenerating')}</LiveStatus>
                {sel.posterStatus === 'unavailable' && sel.src && posterBusyId !== sel.id && (
                  <div className="hintline">{t('media.posterUnavailable')} <button className="btn" disabled={posterBusyId != null} onClick={() => void requestPoster(sel, true)}>{t('media.retryPoster')}</button></div>
                )}
                <VideoTransport key={sel.id} videoRef={previewRef} playing={shownPlaying} onToggle={togglePlay} />
                <div className={`pilot${piloting ? ' on' : ''}`}>
                  {piloting ? (
                    <><i className="ti ti-broadcast" /> {t('media.pilotOnLead')} <b>{t('media.pilotOnStrong')}</b> {t('media.pilotOnTail')} <span className="pilot-x">{t('media.pilotOnExtra')}</span></>
                  ) : (
                    <><i className="ti ti-info-circle" /> {t('media.pilotOffLead')} <b>{t('media.pilotOffStrong')}</b> {t('media.pilotOffTail')}</>
                  )}
                </div>
              </>
            )}
            <div className="acts media-detail-actions">
              <button className="btn icon-only" title={t('media.monitorPreview')} aria-label={t('media.monitorPreview')} onClick={() => stage.preview(slideOf(sel), payloadOf(sel))}><i className="ti ti-eye" /></button>
              <button className="btn primary" title={t('core.project')} aria-label={t('core.project')} onClick={() => project(sel)}><i aria-hidden="true" className="ti ti-device-tv" /> {t('core.project')}</button>
              <button className="btn danger icon-only" disabled={busy} title={t('core.delete')} aria-label={t('media.removeItem', { title: sel.title })} onClick={() => void removeMedia(sel)}><i className="ti ti-trash" /></button>
            </div>

            <div className="metasec">
              <div className="sectitle">{t('media.metadata')}</div>
              <div className="frow"><div className="lb">{t('media.category')}</div>
                <select className="fselect" aria-label={t('media.category')} disabled={busy} value={sel.category} onChange={(e) => saveMeta({ category: e.target.value })}>
                  {CATEGORIES.filter((c) => c !== 'Tous').map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
                  {!CATEGORIES.includes(sel.category) && <option value={sel.category}>{sel.category}</option>}
                </select>
              </div>
              <div className="frow"><div className="lb">{t('media.rights')}</div>
                <select className="fselect" aria-label={t('media.rights')} disabled={busy} value={sel.usageRights ?? ''} onChange={(e) => saveMeta({ usageRights: e.target.value })}>
                  <option value="">{t('media.rightsUnset')}</option>
                  {RIGHTS.map((r) => <option key={r} value={r}>{rightsLabel(r)}</option>)}
                  {sel.usageRights && !RIGHTS.includes(sel.usageRights) && <option value={sel.usageRights}>{sel.usageRights}</option>}
                </select>
              </div>
              <div className="frow"><div className="lb">{t('media.tags')}<small>{t('media.tagsHint')}</small></div>
                <input className="finput" aria-label={t('media.tags')} disabled={busy} style={{ maxWidth: 260, fontFamily: 'var(--font)' }} value={tagsInput} placeholder={t('media.tagsPlaceholder')}
                  onChange={(e) => setTagsInput(e.target.value)}
                  onBlur={() => saveMeta({ tags: parseTags(tagsInput) })}
                  onKeyDown={(e) => { if (e.key === 'Enter') saveMeta({ tags: parseTags(tagsInput) }) }} />
              </div>
              {!!sel.tags?.length && (
                <div className="tagchips">{sel.tags.map((t) => <span className="tagchip" key={t}><i className="ti ti-tag" /> {t}</span>)}</div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
