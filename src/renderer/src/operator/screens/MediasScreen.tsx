import { useEffect, useRef, useState } from 'react'
import type { MediaItem, MediaPatch, ProjectionPayload } from '@shared/types'
import { api } from '@/lib/api'
import { parseTags, formatTags } from '@/lib/tags'
import { useT } from '@/lib/i18n'
import type { Stage, Slide } from '../stage'
import EmptyState from '../EmptyState'

const CATEGORIES = ['Tous', 'Fonds', 'Annonces', 'Événements', 'Prédication', 'Logos', 'Vidéos']
const RIGHTS = ['Domaine public', 'Libre de droits', 'Sous licence', 'Usage interne', 'Achat / abonnement', 'Inconnu']
const ICON: Record<MediaItem['type'], string> = { image: 'ti-photo', video: 'ti-video', logo: 'ti-discount' }
const LABEL: Record<MediaItem['type'], string> = { image: 'Image', video: 'Vidéo', logo: 'Logo' }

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

/** Vignette réelle : image, première frame de vidéo (avec poster), sinon icône. */
function Thumb({ m }: { m: MediaItem }): JSX.Element {
  if (m.type === 'video') {
    return (
      <>
        <video src={m.src} poster={m.poster} muted preload="metadata" />
        <span className="mplay"><i className="ti ti-player-play-filled" /></span>
      </>
    )
  }
  if (m.src) return <img src={m.src} alt={m.title} />
  return <i className={`ti ${ICON[m.type]}`} />
}

export default function MediasScreen({ stage, live, playing, onPlayingChange, registerPilotVideo }: Props): JSX.Element {
  const t = useT()
  const [category, setCategory] = useState('Tous')
  const [items, setItems] = useState<MediaItem[]>([])
  const [selId, setSelId] = useState<number | null>(null)
  const previewRef = useRef<HTMLVideoElement>(null)
  const [elPlaying, setElPlaying] = useState(false) // état réel de l'élément d'aperçu
  const [cur, setCur] = useState(0)
  const [dur, setDur] = useState(0)
  const [tagsInput, setTagsInput] = useState('')

  const reload = (): void => {
    api.media.list(category).then(setItems)
  }
  useEffect(reload, [category])

  const importMedia = async (): Promise<void> => {
    const added = await api.media.import()
    reload()
    if (added[0]) setSelId(added[0].id)
  }

  const sel = items.find((m) => m.id === selId) ?? null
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
  const onScrub = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const v = previewRef.current
    if (!v) return
    const t = Number(e.target.value)
    v.currentTime = t
    setCur(t)
  }
  const shownPlaying = piloting ? !!playing : elPlaying

  const payloadOf = (m: MediaItem): ProjectionPayload => ({
    kind: 'image', label: m.title, color: m.color, src: m.src, mediaType: m.type === 'video' ? 'video' : 'image', poster: m.poster
  })
  const slideOf = (m: MediaItem): Slide => ({
    title: `${LABEL[m.type]} · ${m.category}`,
    text: m.title,
    media: m.src ? { src: m.src, type: m.type === 'video' ? 'video' : 'image', poster: m.poster } : undefined
  })
  const project = (m: MediaItem): void => stage.go(payloadOf(m), slideOf(m))
  const removeMedia = async (m: MediaItem): Promise<void> => {
    const ok = window.confirm(`Supprimer « ${m.title} » de la médiathèque ?\n\nLe fichier original ne sera pas effacé du disque.`)
    if (!ok) return
    await api.media.remove(m.id)
    if (selId === m.id) {
      setSelId(null)
      setTagsInput('')
    }
    if (live?.media?.src === m.src) stage.go({ kind: 'clear' }, { title: 'Masquer', text: '' })
    reload()
  }

  // Initialise l'éditeur de tags à la sélection d'un média.
  useEffect(() => { setTagsInput(formatTags(items.find((m) => m.id === selId)?.tags)) }, [selId]) // eslint-disable-line react-hooks/exhaustive-deps
  const saveMeta = (patch: MediaPatch): void => { if (sel) void api.media.update(sel.id, patch).then(reload) }

  return (
    <div className="grid2">
      <div className="card">
        <div className="ch"><i className="ti ti-photo" /> {t('media.library')}
          <span className="ch-r"><button className="btn" onClick={() => void importMedia()}><i className="ti ti-upload" /> {t('media.importBtn')}</button></span>
        </div>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button key={c} className={`cp${c === category ? ' on' : ''}`} onClick={() => setCategory(c)}>{c}</button>
          ))}
        </div>
        {items.length === 0 ? (
          <div className="empty">Aucun média dans cette catégorie. Utilise « Importer » pour ajouter des images ou des vidéos.</div>
        ) : (
          <div className="mgrid">
            {items.map((m) => (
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
                  <Thumb m={m} />
                  <span className="mbadge">{LABEL[m.type]}</span>
                  {selId === m.id && <span className="mselected" aria-hidden="true"><i className="ti ti-check" /></span>}
                </div>
                <div className="mt media-title">{m.title}</div>
              </button>
              <button className="mdel" title={`Supprimer ${m.title}`} aria-label={`Supprimer ${m.title}`} onClick={() => void removeMedia(m)}>
                <i className="ti ti-trash" />
              </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        {!sel ? (
          <EmptyState icon="ti-photo-search" title={t('media.emptyTitle')} description={t('media.empty')} fill>
            <button className="btn" onClick={() => void importMedia()}><i className="ti ti-upload" /> {t('media.importBtn')}</button>
          </EmptyState>
        ) : (
          <>
            <div className="ch"><i className="ti ti-eye" /> Aperçu — {sel.title}
              <span className="ch-r">{LABEL[sel.type]} · {sel.category}</span>
            </div>
            <div className="mpreview">
              {sel.type === 'video' ? (
                <video
                  ref={previewRef}
                  src={sel.src}
                  poster={sel.poster}
                  playsInline
                  onPlay={onElPlay}
                  onPause={onElPause}
                  onSeeked={(e) => ctl('seek', e.currentTarget.currentTime)}
                  onTimeUpdate={(e) => setCur(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
                  onDurationChange={(e) => setDur(e.currentTarget.duration)}
                />
              ) : sel.src ? (
                <img src={sel.src} alt={sel.title} />
              ) : (
                <i className={`ti ${ICON[sel.type]}`} />
              )}
            </div>
            {sel.type === 'video' && (
              <>
                <div className="vtransport">
                  <button className="vtbtn" onClick={togglePlay} title={shownPlaying ? 'Pause' : 'Lecture'}>
                    <i className={`ti ${shownPlaying ? 'ti-player-pause-filled' : 'ti-player-play-filled'}`} />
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
                    title="Position de lecture"
                  />
                  <span className="vttime">{fmt(dur)}</span>
                </div>
                <div className={`pilot${piloting ? ' on' : ''}`}>
                  {piloting ? (
                    <><i className="ti ti-broadcast" /> Cet aperçu <b>pilote la projection</b> — lecture / pause / curseur agissent sur l'écran. <span className="pilot-x">Volume, muet, boucle et stop : barre « en direct ».</span></>
                  ) : (
                    <><i className="ti ti-info-circle" /> Projette cette vidéo (« Projeter ») pour la <b>piloter ici</b> (curseur de position inclus).</>
                  )}
                </div>
              </>
            )}
            <div className="acts" style={{ marginTop: 12 }}>
              <button className="btn icon-only" title="Aperçu moniteur" aria-label="Aperçu moniteur" onClick={() => stage.preview(slideOf(sel), payloadOf(sel))}><i className="ti ti-eye" /></button>
              <button className="btn primary icon-only" title="Projeter" aria-label="Projeter" onClick={() => project(sel)}><i className="ti ti-device-tv" /></button>
              <button className="btn danger icon-only" title="Supprimer" aria-label={`Supprimer ${sel.title}`} onClick={() => void removeMedia(sel)}><i className="ti ti-trash" /></button>
            </div>

            <div className="metasec">
              <div className="sectitle">{t('media.metadata')}</div>
              <div className="frow"><div className="lb">{t('media.category')}</div>
                <select className="fselect" value={sel.category} onChange={(e) => saveMeta({ category: e.target.value })}>
                  {CATEGORIES.filter((c) => c !== 'Tous').map((c) => <option key={c}>{c}</option>)}
                  {!CATEGORIES.includes(sel.category) && <option>{sel.category}</option>}
                </select>
              </div>
              <div className="frow"><div className="lb">{t('media.rights')}</div>
                <select className="fselect" value={sel.usageRights ?? ''} onChange={(e) => saveMeta({ usageRights: e.target.value })}>
                  <option value="">— non précisé —</option>
                  {RIGHTS.map((r) => <option key={r}>{r}</option>)}
                  {sel.usageRights && !RIGHTS.includes(sel.usageRights) && <option>{sel.usageRights}</option>}
                </select>
              </div>
              <div className="frow"><div className="lb">Tags<small>séparés par des virgules</small></div>
                <input className="finput" style={{ maxWidth: 260, fontFamily: 'var(--font)' }} value={tagsInput} placeholder="louange, fête, prière"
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
