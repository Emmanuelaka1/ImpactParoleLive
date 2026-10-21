import { useContext, useEffect, useRef, useState } from 'react'
import type { AiImageComposition, AiImageInput, AiImageResult, MediaItem, VisualRatio } from '@shared/types'
import { DEFAULT_COMPOSITION } from '@shared/imageStudio'
import { api } from '@/lib/api'
import { LangContext, useT, type Translator } from '@/lib/i18n'
import { formatDateTime } from '@/lib/dateTime'
import { buildMockVisual, VISUAL_STYLES } from '@/lib/visuals'
import { composeImage } from '@/lib/imageComposition'
import { addToDeroule, derouleErrorKey } from '@/lib/deroule'
import type { Stage } from '../stage'
import EmptyState from '../EmptyState'
import './imageStudio.css'

const RATIOS: VisualRatio[] = ['16:9', '9:16', '1:1']
const PROMPT_TEMPLATES = [
  { id: 'welcome', style: 'Lumineux', ratio: '16:9' },
  { id: 'sermon', style: 'Sobre', ratio: '16:9' },
  { id: 'announcement', style: 'Abstrait', ratio: '1:1' }
] as const
const styleKey = (style: string): string => `visual.style.${style}`
const numberKeys = ['fontSize', 'textX', 'textY', 'cropX', 'cropY', 'zoom', 'logoX', 'logoY', 'logoWidth', 'logoOpacity'] as const
type NumberKey = typeof numberKeys[number]
const errorDetail = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason))
  .replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '').slice(0, 2000)

function CompositionNumber({ name, value, min, max, step = 1, onChange, t }: {
  name: NumberKey; value: number; min: number; max: number; step?: number
  onChange: (name: NumberKey, value: number) => void; t: Translator
}): JSX.Element {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const parsed = Number(draft)
  const invalid = draft.trim() === '' || !Number.isFinite(parsed) || parsed < min || parsed > max
  return <label className="visual-number"><span>{t(`visual.${name}`)}</span>
    <input className="finput" type="number" value={draft} min={min} max={max} step={step} aria-invalid={invalid}
      onChange={(event) => {
        setDraft(event.target.value)
        const next = event.target.valueAsNumber
        if (Number.isFinite(next) && next >= min && next <= max) onChange(name, next)
      }}
      onBlur={() => {
        const next = draft.trim() && Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : value
        setDraft(String(next)); onChange(name, next)
      }} />
  </label>
}

export default function IAImagesScreen({ stage }: { stage: Stage }): JSX.Element {
  const t = useT()
  const lang = useContext(LangContext)
  const [prompt, setPrompt] = useState(() => t('visual.defaultPrompt'))
  const [style, setStyle] = useState<string>('Sobre')
  const [ratio, setRatio] = useState<VisualRatio>('16:9')
  const [templateId, setTemplateId] = useState<string>('welcome')
  const [previousDraft, setPreviousDraft] = useState<{ prompt: string; style: string; ratio: VisualRatio } | null>(null)
  const [count, setCount] = useState(1)
  const [gallery, setGallery] = useState<AiImageResult[]>([])
  const [selected, setSelected] = useState<AiImageResult | null>(null)
  const [media, setMedia] = useState<MediaItem[]>([])
  const [inputs, setInputs] = useState<AiImageInput[]>([])
  const [referenceId, setReferenceId] = useState('')
  const [rights, setRights] = useState(false)
  const [logoRights, setLogoRights] = useState(false)
  const [configured, setConfigured] = useState(false)
  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [imageModel, setImageModel] = useState('')
  const [operation, setOperation] = useState<'generate' | 'import' | 'save' | 'archive' | null>(null)
  const busy = operation !== null
  const [error, setError] = useState('')
  const [errorDetails, setErrorDetails] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(false)
  const [composition, setComposition] = useState<AiImageComposition>({ ...DEFAULT_COMPOSITION })
  const [editRatio, setEditRatio] = useState<VisualRatio>('16:9')
  const [composed, setComposed] = useState('')
  const [composing, setComposing] = useState(false)
  const [compositionError, setCompositionError] = useState('')
  const [archiveId, setArchiveId] = useState<string | null>(null)
  const dataCache = useRef(new Map<number, Promise<string>>())
  const mounted = useRef(true)
  const promptRef = useRef<HTMLTextAreaElement>(null)
  const reportError = (key: string, reason: unknown): void => { setError(key); setErrorDetails(errorDetail(reason)) }

  const loadMedia = async (): Promise<void> => setMedia((await api.media.list('Tous')).filter((item) => (item.type === 'image' || item.type === 'logo') && !!item.src))
  const load = async (): Promise<void> => {
    setLoading(true)
    setErrorDetails('')
    const results = await Promise.allSettled([
      api.ai.status().then((status) => { if (mounted.current) { setConfigured(status.configured); setImageModel(status.imageModel); setReady(true) } }),
      api.ai.imageHistory().then((history) => { if (mounted.current) setGallery(history) }),
      loadMedia()
    ])
    if (mounted.current) {
      setLoading(false)
      const failure = results.find((result) => result.status === 'rejected')
      if (failure?.status === 'rejected') reportError('visual.loadError', failure.reason)
      else setError('')
    }
  }
  useEffect(() => {
    mounted.current = true
    void load()
    return () => { mounted.current = false }
  }, [])

  const imageData = (mediaId: number): Promise<string> => {
    const cached = dataCache.current.get(mediaId)
    if (cached) return cached
    const pending = api.ai.imageData(mediaId).catch((error) => { dataCache.current.delete(mediaId); throw error })
    dataCache.current.set(mediaId, pending)
    return pending
  }
  const select = (visual: AiImageResult): void => {
    setSelected(visual)
    setEditing(false)
    setComposition({ ...DEFAULT_COMPOSITION })
    setLogoRights(false)
    setEditRatio(visual.ratio)
    setComposed('')
    setCompositionError('')
    setArchiveId(null)
  }
  useEffect(() => {
    if (!editing || !selected || selected.missing) return
    let active = true
    setComposing(true)
    setComposed('')
    setCompositionError('')
    const timer = window.setTimeout(() => {
      void Promise.all([
        selected.mediaId ? imageData(selected.mediaId) : Promise.resolve(selected.src),
        composition.logoMediaId ? imageData(composition.logoMediaId) : Promise.resolve(undefined)
      ]).then(([source, logoSource]) => composeImage({ source, logoSource, ratio: editRatio, composition }))
        .then((png) => { if (active) setComposed(png) })
        .catch((reason) => { if (active) setCompositionError(reason instanceof Error && reason.message === 'text-overflow' ? 'visual.textOverflow' : 'visual.compositionError') })
        .finally(() => { if (active) setComposing(false) })
    }, 120)
    return () => { active = false; window.clearTimeout(timer) }
  }, [editing, selected, composition, editRatio])

  const remember = (visuals: AiImageResult[]): void => {
    setGallery((previous) => [...visuals, ...previous.filter((item) => !visuals.some((v) => v.id === item.id))])
    if (visuals[0]) select(visuals[0])
  }
  const generate = async (): Promise<void> => {
    if (busy || !ready || !prompt.trim() || (configured && inputs.length > 0 && !rights)) return
    setOperation('generate'); setError(''); setErrorDetails(''); setNotice('')
    try {
      if (configured) {
        remember(await api.ai.generateImages({ prompt, style, ratio, quality: 'medium', count, inputs, rightsConfirmed: rights }))
      } else {
        // Local variants vary the palette; every output is a saved PNG, just like a composition.
        const visuals: AiImageResult[] = []
        for (let i = 0; i < count; i++) {
          const variantStyle = VISUAL_STYLES[(Math.max(0, VISUAL_STYLES.indexOf(style as typeof VISUAL_STYLES[number])) + i) % VISUAL_STYLES.length]
          const local = buildMockVisual({ prompt, style: variantStyle, ratio })
          const pngDataUrl = await composeImage({ source: local.src, ratio, composition: { ...DEFAULT_COMPOSITION } })
          const saved = await api.ai.saveImage({ pngDataUrl, prompt: prompt.trim(), style: variantStyle, ratio })
          visuals.push(saved)
          // A completed local variant stays available even if a later variant fails.
          remember([saved])
        }
        if (visuals[0]) select(visuals[0])
      }
      setNotice('visual.generated')
      await loadMedia().catch(() => setError('visual.mediaRefreshError'))
    } catch (reason) {
      reportError('visual.generateError', reason)
      // The provider may fail after saving some variants; expose them before any retry.
      await api.ai.imageHistory().then(setGallery).catch(() => undefined)
    }
    finally { setOperation(null) }
  }
  const addReference = (): void => {
    if (!referenceId || inputs.length >= 4) return
    setInputs((previous) => [...previous, { mediaId: Number(referenceId), role: 'style' }])
    setReferenceId(''); setRights(false)
  }
  const roleChange = (mediaId: number, role: AiImageInput['role']): void => {
    setInputs((previous) => previous.map((input) => input.mediaId === mediaId ? { ...input, role } : role === 'base' && input.role === 'base' ? { ...input, role: 'style' } : input))
    setRights(false)
  }
  const retouch = (): void => {
    if (!selected?.mediaId) return
    setInputs((previous) => [{ mediaId: selected.mediaId!, role: 'base' }, ...previous.filter((item) => item.mediaId !== selected.mediaId && item.role !== 'base').slice(0, 3)])
    setRights(false); setPrompt(selected.prompt); setStyle(selected.style); setRatio(selected.ratio)
    setEditing(false); setNotice('visual.retouchHint'); promptRef.current?.focus()
  }
  const importImages = async (): Promise<void> => {
    setOperation('import'); setError('')
    try { await api.media.import(); await loadMedia() }
    catch (reason) { reportError('visual.importError', reason) }
    finally { setOperation(null) }
  }
  const saveCopy = async (): Promise<void> => {
    if (!selected || !composed || composing || busy || (composition.logoMediaId && !logoRights)) return
    setOperation('save'); setError(''); setErrorDetails(''); setNotice('')
    try {
      const saved = await api.ai.saveImage({ pngDataUrl: composed, prompt: selected.prompt, style: selected.style, ratio: editRatio, sourceId: selected.id, composition, rightsConfirmed: composition.logoMediaId ? logoRights : selected.rightsConfirmed })
      remember([saved]); setNotice('visual.copySaved')
      await loadMedia().catch(() => setError('visual.mediaRefreshError'))
    } catch (reason) { reportError('visual.saveError', reason) }
    finally { setOperation(null) }
  }
  const archive = async (): Promise<void> => {
    if (!archiveId || busy) return
    setOperation('archive'); setError('')
    try {
      if (!await api.ai.archiveImage(archiveId)) throw new Error('archive-failed')
      setGallery((previous) => previous.filter((visual) => visual.id !== archiveId))
      if (selected?.id === archiveId) { setSelected(null); setEditing(false) }
      setArchiveId(null); setNotice('visual.archived')
    } catch (reason) { reportError('visual.archiveError', reason) }
    finally { setOperation(null) }
  }
  const addDer = async (): Promise<void> => {
    if (!selected) return
    try { await addToDeroule(selected.prompt || t('visual.fallbackTitle'), 'image', { kind: 'image', label: selected.prompt, src: selected.src, mediaType: 'image' }); setNotice('visual.addedToPlan') }
    catch (reason) {
      // Le déroulé courant a changé : message dédié, sans le code interne en « détail de l'erreur ».
      const key = derouleErrorKey(reason, 'core.addPlanError')
      if (key === 'core.addPlanError') reportError(key, reason)
      else { setError(key); setErrorDetails('') }
    }
  }
  const show = (project: boolean): void => {
    if (!selected) return
    const slide = { title: selected.prompt, text: selected.prompt, media: { src: selected.src, type: 'image' as const } }
    const payload = { kind: 'image' as const, label: selected.prompt, src: selected.src, mediaType: 'image' as const }
    if (project) stage.go(payload, slide)
    else stage.preview(slide, payload)
  }
  const patchNumber = (name: NumberKey, value: number): void => setComposition((previous) => ({ ...previous, [name]: value }))
  const applyTemplate = (): void => {
    const template = PROMPT_TEMPLATES.find((item) => item.id === templateId)
    if (!template || busy) return
    setPreviousDraft({ prompt, style, ratio })
    setPrompt(t(`visual.template.${template.id}.prompt`))
    setStyle(template.style)
    setRatio(template.ratio)
    setNotice('visual.templateApplied')
    promptRef.current?.focus()
  }
  const restoreDraft = (): void => {
    if (!previousDraft || busy) return
    setPrompt(previousDraft.prompt)
    setStyle(previousDraft.style)
    setRatio(previousDraft.ratio)
    setPreviousDraft(null)
    setNotice('')
    promptRef.current?.focus()
  }
  const numberControl = (name: NumberKey, min: number, max: number, step = 1): JSX.Element =>
    <CompositionNumber name={name} value={composition[name]} min={min} max={max} step={step} onChange={patchNumber} t={t} />

  return <div className="visual-studio" aria-busy={busy}>
    {error && <div className="visual-error" role="alert"><div className="flashline danger"><i aria-hidden="true" className="ti ti-alert-triangle" /> {t(error)}{error === 'visual.loadError' && <button className="btn" onClick={() => void load()}>{t('core.retry')}</button>}</div>{errorDetails && <details><summary>{t('visual.errorDetails')}</summary><p>{errorDetails}</p></details>}</div>}
    {notice && <div className="flashline success" role="status"><i aria-hidden="true" className="ti ti-check" /> {t(notice)}</div>}
    <div className="grid2">
      <div className="card visual-create-card">
        <div className="ch"><i aria-hidden="true" className="ti ti-sparkles" /> {t('visual.title')}<span className="ch-r badge">{configured ? 'OpenAI' : t('visual.local')}</span></div>
        <fieldset className="visual-fields" disabled={busy || !ready}>
          <details className="visual-details">
            <summary>{t('visual.templates')}</summary>
            <p className="hintline">{t('visual.templateHint')}</p>
            <div className="visual-inline">
              <label className="visual-grow">{t('visual.template')}
                <select className="fselect" value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                  {PROMPT_TEMPLATES.map((template) => <option key={template.id} value={template.id}>{t(`visual.template.${template.id}.title`)}</option>)}
                </select>
              </label>
              <button className="btn" type="button" onClick={applyTemplate}>{t('visual.applyTemplate')}</button>
              {previousDraft && <button className="btn" type="button" onClick={restoreDraft}>{t('visual.undoTemplate')}</button>}
            </div>
            <p className="hintline">{t(`visual.template.${templateId}.prompt`)}</p>
          </details>
          <label className="visual-label" htmlFor="visual-prompt">{t('visual.description')}</label>
          <textarea id="visual-prompt" ref={promptRef} className="ftext" maxLength={4000} value={prompt} placeholder={t('visual.prompt')} onChange={(event) => setPrompt(event.target.value)} />
          <div className="frow"><div className="lb">{t('visual.style')}</div><div className="chips">
            {VISUAL_STYLES.map((value) => <button key={value} className={`cp${style === value ? ' on' : ''}`} aria-pressed={style === value} onClick={() => setStyle(value)}>{t(styleKey(value))}</button>)}
          </div></div>
          <div className="visual-inline">
            <label>{t('visual.ratio')}<select className="fselect" value={ratio} onChange={(event) => setRatio(event.target.value as VisualRatio)}>{RATIOS.map((value) => <option key={value}>{value}</option>)}</select></label>
            <label>{t('visual.variants')}<select className="fselect" value={count} onChange={(event) => setCount(Number(event.target.value))}>{[1, 2, 3, 4].map((value) => <option key={value}>{value}</option>)}</select></label>
          </div>
          {configured && <details className="visual-details" open={inputs.length > 0 || undefined}>
            <summary>{t('visual.references')} <span className="badge">{inputs.length}/4</span></summary>
            <p className="hintline">{t('visual.referenceHint')}</p>
            <p className="hintline">{t('visual.referenceFormats')}</p>
            <div className="visual-inline">
              <label className="visual-grow">{t('visual.referenceImage')}<select className="fselect" value={referenceId} onChange={(event) => setReferenceId(event.target.value)}><option value="">{t('visual.chooseImage')}</option>{media.filter((item) => !inputs.some((input) => input.mediaId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
              <button className="btn" disabled={!referenceId || inputs.length >= 4} onClick={addReference}>{t('visual.addReference')}</button>
              <button className="btn" onClick={() => void importImages()}>{t('visual.importImages')}</button>
            </div>
            <div className="visual-references">{inputs.map((input) => {
              const item = media.find((m) => m.id === input.mediaId)
              return <div className="visual-reference" key={input.mediaId}>
                {item && <img src={item.src} alt="" />}
                <div className="visual-grow"><strong>{item?.title ?? String(input.mediaId)}</strong><small>{item?.usageRights || t('visual.unspecifiedRights')}</small></div>
                <select className="fselect" aria-label={t('visual.referenceRole', { title: item?.title ?? input.mediaId })} value={input.role} onChange={(event) => roleChange(input.mediaId, event.target.value as AiImageInput['role'])}>{(['style', 'color', 'base'] as const).map((role) => <option key={role} value={role}>{t(`visual.role.${role}`)}</option>)}</select>
                <button className="iconbtn" aria-label={t('visual.removeReference', { title: item?.title ?? input.mediaId })} onClick={() => { setInputs((previous) => previous.filter((ref) => ref.mediaId !== input.mediaId)); setRights(false) }}><i aria-hidden="true" className="ti ti-x" /></button>
              </div>
            })}</div>
            {inputs.length > 0 && <label className="visual-consent"><input type="checkbox" checked={rights} onChange={(event) => setRights(event.target.checked)} />{t('visual.rightsConsent')}</label>}
          </details>}
          <div className="acts visual-generate-actions"><button className="btn primary" onClick={() => void generate()} disabled={!prompt.trim() || (configured && inputs.length > 0 && !rights)}><i aria-hidden="true" className={`ti ${operation === 'generate' ? 'ti-loader-2' : 'ti-wand'}`} />{operation === 'generate' ? t('visual.generating') : t('visual.generate')}</button></div>
        </fieldset>
        <p className="pcap">{configured ? `${t('visual.openaiReady')} ${imageModel}` : t('visual.localNote')}</p>
        <div className="visual-history-head"><h3>{t('visual.history')}</h3><span className="badge">{gallery.length}</span></div>
        {loading ? <p role="status" className="empty">{t('visual.loading')}</p> : gallery.length === 0 ? <p className="empty">{t('visual.noHistory')}</p> : <div className="visual-history" role="group" aria-label={t('visual.history')}>
          {gallery.map((visual) => <button key={visual.id ?? visual.src} className={`visual-history-item${selected?.id === visual.id ? ' on' : ''}`} aria-pressed={selected?.id === visual.id} onClick={() => select(visual)} disabled={busy}>
            {visual.missing ? <i aria-hidden="true" className="ti ti-photo-off" /> : <img src={visual.src} alt="" />}
            <span><strong>{visual.prompt}</strong><small>{t(styleKey(visual.style)) === styleKey(visual.style) ? visual.style : t(styleKey(visual.style))} · {visual.ratio} · {visual.model}</small><small>{visual.createdAt ? formatDateTime(visual.createdAt, lang) : ''}{visual.missing ? ` · ${t('visual.missing')}` : ''}</small></span>
          </button>)}
        </div>}
      </div>
      <div className="card visual-preview-card">
        <div className="ch"><i aria-hidden="true" className="ti ti-photo" /> {editing ? t('visual.composer') : t('visual.preview')}{selected && <span className="ch-r badge">{editing ? editRatio : selected.ratio}</span>}</div>
        {!selected ? <EmptyState icon="ti-sparkles" title={t('visual.emptyTitle')} description={t('visual.empty')} fill /> : <>
          <div className="visual-preview" aria-busy={composing} style={{ aspectRatio: (editing ? editRatio : selected.ratio).replace(':', '/') }}>
            {selected.missing ? <div className="empty">{t('visual.missingHint')}</div> : <img src={editing && composed ? composed : selected.src} alt={selected.prompt} />}
            {composing && <span className="visual-preview-status" role="status">{t('visual.composing')}</span>}
          </div>
          <p className="pcap visual-caption">{selected.prompt}</p>
          {!editing && <>
            <p className="pcap">{selected.createdAt ? formatDateTime(selected.createdAt, lang) : ''} · {selected.model}{selected.parentId ? ` · ${t('visual.copy')}` : ''}</p>
            {!!selected.inputs?.length && <div className="hintline visual-source-list"><strong>{t('visual.sources')}</strong>{selected.inputs.map((input, index) => <div key={`${input.mediaId}-${input.role}-${index}`}>{input.title} ({t(`visual.role.${input.role}`)}) · {input.usageRights || t('visual.unspecifiedRights')}</div>)}</div>}
            <div className="acts visual-actions">
              <button className="btn" disabled={busy || selected.missing} onClick={() => setEditing(true)}><i aria-hidden="true" className="ti ti-adjustments" />{t('visual.compose')}</button>
              {configured && <button className="btn" disabled={busy || selected.missing || !selected.mediaId} onClick={retouch}><i aria-hidden="true" className="ti ti-wand" />{t('visual.retouch')}</button>}
              <button className="btn icon-only" title={t('core.preview')} aria-label={t('core.preview')} disabled={busy || selected.missing} onClick={() => show(false)}><i aria-hidden="true" className="ti ti-eye" /></button>
              <button className="btn icon-only" title={t('core.addToPlan')} aria-label={t('core.addToPlan')} disabled={busy || selected.missing} onClick={() => void addDer()}><i aria-hidden="true" className="ti ti-list-check" /></button>
              <button className="btn primary icon-only" title={t('core.project')} aria-label={t('core.project')} disabled={busy || selected.missing} onClick={() => show(true)}><i aria-hidden="true" className="ti ti-device-tv" /></button>
              <button className="btn" disabled={busy || !selected.id} onClick={() => setArchiveId(selected.id!)}>{t('visual.archive')}</button>
            </div>
            {archiveId === selected.id && <div className="visual-confirm" role="group" aria-label={t('visual.archiveConfirm')}><p>{t('visual.archiveHint')}</p><button className="btn" disabled={busy} onClick={() => setArchiveId(null)}>{t('core.cancel')}</button><button className="btn" disabled={busy} onClick={() => void archive()}>{t('visual.confirmArchive')}</button></div>}
          </>}
          {editing && <fieldset className="visual-fields visual-composer" disabled={busy}>
            <p className="hintline">{t('visual.composerHint')}</p><p className="hintline">{t('visual.flattenedHint')}</p>
            <label className="visual-label" htmlFor="visual-overlay">{t('visual.overlayText')}</label><textarea
              id="visual-overlay"
              className="ftext"
              value={composition.text}
              maxLength={1000}
              onChange={(event) => setComposition((previous) => ({ ...previous, text: event.target.value }))}
            />
            <div className="visual-numbers">
              {numberControl('fontSize', 12, 160)}<label className="visual-number">
                <span>{t('visual.textColor')}</span>
                <input
                  type="color"
                  value={composition.color}
                  onChange={(event) => setComposition((previous) => ({ ...previous, color: event.target.value }))}
                />
              </label>{numberControl('textX', 0, 90)}{numberControl('textY', 0, 90)}
            </div>
            <details className="visual-details">
              <summary>{t('visual.crop')}</summary>
              <div className="visual-numbers">
                <label className="visual-number">
                  <span>{t('visual.outputRatio')}</span>
                  <select
                    className="fselect"
                    value={editRatio}
                    onChange={(event) => setEditRatio(event.target.value as VisualRatio)}
                  >
                    {RATIOS.map((value) => <option key={value}>{value}</option>)}
                  </select>
                </label>{numberControl('zoom', 1, 3, .1)}{numberControl('cropX', 0, 100)}{numberControl('cropY', 0, 100)}
              </div>
            </details>
            <details className="visual-details">
              <summary>{t('visual.logo')}</summary>
              <p className="hintline">{t('visual.logoHint')}</p>
              <p className="hintline">{t('visual.referenceFormats')}</p>
              <div className="visual-inline">
                <label className="visual-grow">{t('visual.logoImage')}<select
                  className="fselect"
                  value={composition.logoMediaId ?? ''}
                  onChange={(event) => {
                    setComposition((previous) => ({ ...previous, logoMediaId: event.target.value ? Number(event.target.value) : undefined }))
                    setLogoRights(false)
                  }}
                >
                  <option value="">{t('visual.noLogo')}</option>
                  {media.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select></label>
                <button className="btn" onClick={() => void importImages()}>{t('visual.importImages')}</button>
              </div>
              <div className="visual-numbers">
                {numberControl('logoX', 0, 90)}{numberControl('logoY', 0, 90)}{numberControl('logoWidth', 5, 50)}{numberControl('logoOpacity', 0, 1, .05)}
              </div>
              {composition.logoMediaId && (
                <label className="visual-consent">
                  <input type="checkbox" checked={logoRights} onChange={(event) => setLogoRights(event.target.checked)} />{t('visual.logoConsent')}
                </label>
              )}
            </details>
            {compositionError && <p className="flashline danger" role="alert">{t(compositionError)}</p>}
            <div className="acts">
              <button
                className="btn"
                onClick={() => {
                  setEditing(false)
                  setComposition({ ...DEFAULT_COMPOSITION })
                  setEditRatio(selected.ratio)
                }}
              >
                {t('core.cancel')}
              </button>
              <button
                className="btn primary"
                disabled={!composed || composing || !!compositionError || (!!composition.logoMediaId && !logoRights)}
                onClick={() => void saveCopy()}
              >
                <i aria-hidden="true" className="ti ti-device-floppy" />{operation === 'save' ? t('core.saving') : t('visual.saveCopy')}
              </button>
            </div>
          </fieldset>}
        </>}
      </div>
    </div>
  </div>
}
