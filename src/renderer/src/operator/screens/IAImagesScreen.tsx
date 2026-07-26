import { useEffect, useState } from 'react'
import type { AiImageResult } from '@shared/types'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { buildMockVisual, VISUAL_STYLES, type Ratio } from '@/lib/visuals'
import { addToDeroule } from '@/lib/deroule'
import type { Stage } from '../stage'
import EmptyState from '../EmptyState'

const RATIOS: Ratio[] = ['16:9', '9:16', '1:1']
type Visual = AiImageResult

/**
 * Module IA images (§10, V2) — génère des visuels à partir d'un texte.
 * En Electron, utilise OpenAI si `OPENAI_API_KEY` est défini côté main process ; sinon le générateur
 * local reste disponible pour ne jamais bloquer le flux de projection.
 */
export default function IAImagesScreen({ stage }: { stage: Stage }): JSX.Element {
  const t = useT()
  const [prompt, setPrompt] = useState('La lumière du monde')
  const [style, setStyle] = useState<string>('Sobre')
  const [ratio, setRatio] = useState<Ratio>('16:9')
  const [gallery, setGallery] = useState<Visual[]>([])
  const [sel, setSel] = useState<Visual | null>(null)
  const [configured, setConfigured] = useState(false)
  const [imageModel, setImageModel] = useState('mock-svg')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void api.ai.status().then((s) => { setConfigured(s.configured); setImageModel(s.imageModel) })
  }, [])

  const generate = async (): Promise<void> => {
    if (!prompt.trim()) return
    setBusy(true)
    setError('')
    try {
      const v: Visual = configured
        ? await api.ai.generateImage({ prompt, style, ratio, quality: 'medium' })
        : { ...buildMockVisual({ prompt, style, ratio }), model: 'mock-svg' }
      setGallery((g) => [v, ...g])
      setSel(v)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const project = (v: Visual): void =>
    stage.go({ kind: 'image', label: v.prompt, src: v.src, mediaType: 'image' }, { title: v.prompt, text: v.prompt, media: { src: v.src, type: 'image' } })
  const addDer = (v: Visual): void => { void addToDeroule(v.prompt || 'Visuel', 'image', { kind: 'image', label: v.prompt, src: v.src, mediaType: 'image' }) }

  return (
    <div className="grid2">
      <div className="card">
        <div className="ch"><i className="ti ti-sparkles" /> {t('visual.title')}</div>
        <textarea className="ftext" style={{ minHeight: 90 }} value={prompt} placeholder={t('visual.prompt')} onChange={(e) => setPrompt(e.target.value)} />
        <div className="frow"><div className="lb">{t('visual.style')}</div>
          <div className="chips">
            {VISUAL_STYLES.map((s) => <button key={s} className={`cp${style === s ? ' on' : ''}`} onClick={() => setStyle(s)}>{s}</button>)}
          </div>
        </div>
        <div className="frow"><div className="lb">{t('visual.ratio')}</div>
          <div className="chips">
            {RATIOS.map((r) => <button key={r} className={`cp${ratio === r ? ' on' : ''}`} onClick={() => setRatio(r)}>{r}</button>)}
          </div>
        </div>
        <div className="acts" style={{ marginTop: 12 }}>
          <button className="btn primary" onClick={() => void generate()} disabled={busy || !prompt.trim()}>
            <i className={`ti ${busy ? 'ti-loader-2' : 'ti-wand'}`} /> {busy ? t('visual.generating') : t('visual.generate')}
          </button>
        </div>
        <p className="pcap">
          <i className={configured ? 'ti ti-cloud-check' : 'ti ti-info-circle'} />{' '}
          {configured ? `${t('visual.openaiReady')} ${imageModel}` : t('visual.mockNote')}
        </p>
        {error && <div className="flashline"><i className="ti ti-alert-triangle" /> {error}</div>}

        {gallery.length > 0 && (
          <>
            <div className="sectitle" style={{ marginTop: 14 }}>{t('visual.gallery')}</div>
            <div className="mgrid">
              {gallery.map((v, i) => (
                <button key={i} className={`mtile${sel === v ? ' on' : ''}`} onClick={() => setSel(v)}>
                  <div className="mthumb"><img src={v.src} alt={v.prompt} /></div>
                  <div className="mt">{v.style} · {v.ratio} · {v.model}</div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="card">
        {!sel ? (
          <EmptyState icon="ti-sparkles" title={t('visual.emptyTitle')} description={t('visual.empty')} fill />
        ) : (
          <>
            <div className="ch"><i className="ti ti-photo" /> {t('visual.preview')} — {sel.style}</div>
            <div className="mpreview"><img src={sel.src} alt={sel.prompt} /></div>
            <p className="pcap"><i className="ti ti-cpu" /> {sel.model}</p>
            <p className="pcap"><i className="ti ti-shield-check" /> {t('visual.validate')}</p>
            <div className="acts" style={{ marginTop: 12 }}>
              <button className="btn icon-only" title={t('btn.preview')} aria-label={t('btn.preview')} onClick={() => stage.preview({ title: sel.prompt, text: sel.prompt, media: { src: sel.src, type: 'image' } }, { kind: 'image', label: sel.prompt, src: sel.src, mediaType: 'image' })}><i className="ti ti-eye" /></button>
              <button className="btn icon-only" title={t('btn.toDeroule')} aria-label={t('btn.toDeroule')} onClick={() => addDer(sel)}><i className="ti ti-list-check" /></button>
              <button className="btn primary icon-only" title={t('btn.project')} aria-label={t('btn.project')} onClick={() => project(sel)}><i className="ti ti-device-tv" /></button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
