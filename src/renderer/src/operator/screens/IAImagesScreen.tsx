import { useEffect, useRef, useState } from 'react'
import type { AiImageComposition, AiImageInput, AiImageResult, MediaItem, VisualRatio } from '@shared/types'
import { DEFAULT_COMPOSITION } from '@shared/imageStudio'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { buildMockVisual, variantStyle, VISUAL_STYLES } from '@/lib/visuals'
import { composeImage } from '@/lib/imageComposition'
import { addToDeroule, derouleErrorKey } from '@/lib/deroule'
import type { Stage } from '../stage'
import EmptyState from '../EmptyState'
import CompositionEditor from './images/CompositionEditor'
import ReferenceInputs, { MAX_REFERENCES } from './images/ReferenceInputs'
import StudioMessages from './images/StudioMessages'
import TemplatePicker from './images/TemplatePicker'
import VisualActions from './images/VisualActions'
import VisualHistory from './images/VisualHistory'
import { errorDetail, PROMPT_TEMPLATES, RATIOS, styleKey, type PromptDraft } from './images/helpers'
import { LiveStatus } from '../LiveStatus'
import './imageStudio.css'

type Operation = 'generate' | 'import' | 'save' | 'archive'

/**
 * Studio de visuels : génération (OpenAI, ou variantes locales hors ligne), historique,
 * composition locale (texte, recadrage, logo) en copie PNG, puis aperçu, déroulé ou projection.
 */
export default function IAImagesScreen({ stage }: { stage: Stage }): JSX.Element {
  const t = useT()
  const [prompt, setPrompt] = useState(() => t('visual.defaultPrompt'))
  const [style, setStyle] = useState<string>('Sobre')
  const [ratio, setRatio] = useState<VisualRatio>('16:9')
  const [templateId, setTemplateId] = useState<string>('welcome')
  const [previousDraft, setPreviousDraft] = useState<PromptDraft | null>(null)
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
  const [operation, setOperation] = useState<Operation | null>(null)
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
  const referencesNeedRights = configured && inputs.length > 0 && !rights
  const reportError = (key: string, reason: unknown): void => { setError(key); setErrorDetails(errorDetail(reason)) }

  const loadMedia = async (): Promise<void> => {
    const items = await api.media.list('Tous')
    setMedia(items.filter((item) => (item.type === 'image' || item.type === 'logo') && !!item.src))
  }
  const load = async (): Promise<void> => {
    setLoading(true)
    setErrorDetails('')
    const results = await Promise.allSettled([
      api.ai.status().then((status) => {
        if (mounted.current) { setConfigured(status.configured); setImageModel(status.imageModel); setReady(true) }
      }),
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
        .catch((reason) => {
          if (!active) return
          setCompositionError(reason instanceof Error && reason.message === 'text-overflow' ? 'visual.textOverflow' : 'visual.compositionError')
        })
        .finally(() => { if (active) setComposing(false) })
    }, 120)
    return () => { active = false; window.clearTimeout(timer) }
  }, [editing, selected, composition, editRatio])

  const remember = (visuals: AiImageResult[]): void => {
    setGallery((previous) => [...visuals, ...previous.filter((item) => !visuals.some((v) => v.id === item.id))])
    if (visuals[0]) select(visuals[0])
  }
  const generate = async (): Promise<void> => {
    if (busy || !ready || !prompt.trim() || referencesNeedRights) return
    setOperation('generate'); setError(''); setErrorDetails(''); setNotice('')
    try {
      if (configured) {
        remember(await api.ai.generateImages({ prompt, style, ratio, quality: 'medium', count, inputs, rightsConfirmed: rights }))
      } else {
        // Les variantes locales font varier la palette ; chacune est un PNG enregistré, comme une composition.
        const visuals: AiImageResult[] = []
        for (let i = 0; i < count; i++) {
          const variant = variantStyle(style, i)
          const local = buildMockVisual({ prompt, style: variant, ratio })
          const pngDataUrl = await composeImage({ source: local.src, ratio, composition: { ...DEFAULT_COMPOSITION } })
          const saved = await api.ai.saveImage({ pngDataUrl, prompt: prompt.trim(), style: variant, ratio })
          visuals.push(saved)
          // Une variante terminée reste disponible même si une variante suivante échoue.
          remember([saved])
        }
        if (visuals[0]) select(visuals[0])
      }
      setNotice('visual.generated')
      await loadMedia().catch(() => setError('visual.mediaRefreshError'))
    } catch (reason) {
      reportError('visual.generateError', reason)
      // Le fournisseur peut échouer après avoir enregistré des variantes : elles sont montrées avant tout réessai.
      await api.ai.imageHistory().then(setGallery).catch(() => undefined)
    }
    finally { setOperation(null) }
  }
  const addReference = (): void => {
    if (!referenceId || inputs.length >= MAX_REFERENCES) return
    setInputs((previous) => [...previous, { mediaId: Number(referenceId), role: 'style' }])
    setReferenceId(''); setRights(false)
  }
  const roleChange = (mediaId: number, role: AiImageInput['role']): void => {
    // Une seule image de base : en choisir une autre ramène l'ancienne au rôle « style ».
    setInputs((previous) => previous.map((input) => {
      if (input.mediaId === mediaId) return { ...input, role }
      return role === 'base' && input.role === 'base' ? { ...input, role: 'style' } : input
    }))
    setRights(false)
  }
  const removeReference = (mediaId: number): void => {
    setInputs((previous) => previous.filter((ref) => ref.mediaId !== mediaId))
    setRights(false)
  }
  const retouch = (): void => {
    if (!selected?.mediaId) return
    const base: AiImageInput = { mediaId: selected.mediaId, role: 'base' }
    setInputs((previous) => [base, ...previous.filter((item) => item.mediaId !== selected.mediaId && item.role !== 'base').slice(0, 3)])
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
      const saved = await api.ai.saveImage({
        pngDataUrl: composed,
        prompt: selected.prompt,
        style: selected.style,
        ratio: editRatio,
        sourceId: selected.id,
        composition,
        rightsConfirmed: composition.logoMediaId ? logoRights : selected.rightsConfirmed
      })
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
    try {
      await addToDeroule(selected.prompt || t('visual.fallbackTitle'), 'image', {
        kind: 'image', label: selected.prompt, src: selected.src, mediaType: 'image'
      })
      setNotice('visual.addedToPlan')
    } catch (reason) {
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

  return <div className="visual-studio" aria-busy={busy}>
    <StudioMessages error={error} errorDetails={errorDetails} notice={notice} onRetry={() => void load()} />
    <div className="grid2">
      <div className="card visual-create-card">
        <div className="ch">
          <i aria-hidden="true" className="ti ti-sparkles" /> {t('visual.title')}<span className="ch-r badge">{configured ? 'OpenAI' : t('visual.local')}</span>
        </div>
        <fieldset className="visual-fields" disabled={busy || !ready}>
          <TemplatePicker
            templateId={templateId}
            canRestore={!!previousDraft}
            onTemplateChange={setTemplateId}
            onApply={applyTemplate}
            onRestore={restoreDraft}
          />
          <label className="visual-label" htmlFor="visual-prompt">{t('visual.description')}</label>
          <textarea
            id="visual-prompt"
            ref={promptRef}
            className="ftext"
            maxLength={4000}
            value={prompt}
            placeholder={t('visual.prompt')}
            onChange={(event) => setPrompt(event.target.value)}
          />
          <div className="frow"><div className="lb">{t('visual.style')}</div><div className="chips">
            {VISUAL_STYLES.map((value) => (
              <button key={value} className={`cp${style === value ? ' on' : ''}`} aria-pressed={style === value} onClick={() => setStyle(value)}>
                {t(styleKey(value))}
              </button>
            ))}
          </div></div>
          <div className="visual-inline">
            <label>{t('visual.ratio')}<select className="fselect" value={ratio} onChange={(event) => setRatio(event.target.value as VisualRatio)}>
              {RATIOS.map((value) => <option key={value}>{value}</option>)}
            </select></label>
            <label>{t('visual.variants')}<select className="fselect" value={count} onChange={(event) => setCount(Number(event.target.value))}>
              {[1, 2, 3, 4].map((value) => <option key={value}>{value}</option>)}
            </select></label>
          </div>
          {configured && (
            <ReferenceInputs
              inputs={inputs}
              media={media}
              referenceId={referenceId}
              rights={rights}
              onReferenceIdChange={setReferenceId}
              onAdd={addReference}
              onImport={() => void importImages()}
              onRoleChange={roleChange}
              onRemove={removeReference}
              onRightsChange={setRights}
            />
          )}
          <div className="acts visual-generate-actions">
            <button className="btn primary" onClick={() => void generate()} disabled={!prompt.trim() || referencesNeedRights}>
              <i aria-hidden="true" className={`ti ${operation === 'generate' ? 'ti-loader-2' : 'ti-wand'}`} />
              {operation === 'generate' ? t('visual.generating') : t('visual.generate')}
            </button>
          </div>
        </fieldset>
        <p className="pcap">{configured ? `${t('visual.openaiReady')} ${imageModel}` : t('visual.localNote')}</p>
        <VisualHistory gallery={gallery} loading={loading} selectedId={selected?.id} busy={busy} onSelect={select} />
      </div>
      <div className="card visual-preview-card">
        <div className="ch">
          <i aria-hidden="true" className="ti ti-photo" /> {editing ? t('visual.composer') : t('visual.preview')}
          {selected && <span className="ch-r badge">{editing ? editRatio : selected.ratio}</span>}
        </div>
        {!selected ? <EmptyState icon="ti-sparkles" title={t('visual.emptyTitle')} description={t('visual.empty')} fill /> : <>
          <div className="visual-preview" aria-busy={composing} style={{ aspectRatio: (editing ? editRatio : selected.ratio).replace(':', '/') }}>
            {selected.missing
              ? <div className="empty">{t('visual.missingHint')}</div>
              : <img src={editing && composed ? composed : selected.src} alt={selected.prompt} />}
            <LiveStatus as="span" className="visual-preview-status">{composing && t('visual.composing')}</LiveStatus>
          </div>
          <p className="pcap visual-caption">{selected.prompt}</p>
          {!editing && (
            <VisualActions
              selected={selected}
              busy={busy}
              configured={configured}
              confirmingArchive={archiveId === selected.id}
              onCompose={() => setEditing(true)}
              onRetouch={retouch}
              onShow={show}
              onAddToPlan={() => void addDer()}
              onAskArchive={() => setArchiveId(selected.id ?? null)}
              onCancelArchive={() => setArchiveId(null)}
              onArchive={() => void archive()}
            />
          )}
          {editing && (
            <CompositionEditor
              composition={composition}
              editRatio={editRatio}
              media={media}
              logoRights={logoRights}
              compositionError={compositionError}
              canSave={!!composed && !composing && !compositionError && !(composition.logoMediaId && !logoRights)}
              saving={operation === 'save'}
              busy={busy}
              onCompositionChange={(patch) => setComposition((previous) => ({ ...previous, ...patch }))}
              onEditRatioChange={setEditRatio}
              onLogoChange={(logoMediaId) => {
                setComposition((previous) => ({ ...previous, logoMediaId }))
                setLogoRights(false)
              }}
              onLogoRightsChange={setLogoRights}
              onImport={() => void importImages()}
              onCancel={() => {
                setEditing(false)
                setComposition({ ...DEFAULT_COMPOSITION })
                setEditRatio(selected.ratio)
              }}
              onSave={() => void saveCopy()}
            />
          )}
        </>}
      </div>
    </div>
  </div>
}
