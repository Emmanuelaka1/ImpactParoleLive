import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { buildMockVisual, VISUAL_STYLES, type GeneratedVisual, type Ratio } from '@/lib/visuals'
import { addToDeroule } from '@/lib/deroule'
import type { Stage } from '../stage'

const RATIOS: Ratio[] = ['16:9', '9:16', '1:1']

/**
 * Module IA images (§10, V2) — génère des visuels à partir d'un texte.
 * Faute d'API de génération branchée, un **générateur mock déterministe** ([visuals.ts]) produit
 * un visuel SVG stylisé : tout le flux (génération → bibliothèque → validation → projection) est
 * démontrable hors-ligne. Brancher une vraie API revient à remplacer `buildMockVisual`.
 */
export default function IAImagesScreen({ stage }: { stage: Stage }): JSX.Element {
  const t = useT()
  const [prompt, setPrompt] = useState('La lumière du monde')
  const [style, setStyle] = useState<string>('Sobre')
  const [ratio, setRatio] = useState<Ratio>('16:9')
  const [gallery, setGallery] = useState<GeneratedVisual[]>([])
  const [sel, setSel] = useState<GeneratedVisual | null>(null)

  const generate = (): void => {
    const v = buildMockVisual({ prompt, style, ratio })
    setGallery((g) => [v, ...g])
    setSel(v)
  }
  const project = (v: GeneratedVisual): void =>
    stage.go({ kind: 'image', label: v.prompt, src: v.src, mediaType: 'image' }, { title: v.prompt, text: v.prompt, media: { src: v.src, type: 'image' } })
  const addDer = (v: GeneratedVisual): void => { void addToDeroule(v.prompt || 'Visuel', 'image', { kind: 'image', label: v.prompt, src: v.src, mediaType: 'image' }) }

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
          <button className="btn primary" onClick={generate}><i className="ti ti-wand" /> {t('visual.generate')}</button>
        </div>
        <p className="pcap"><i className="ti ti-info-circle" /> {t('visual.mockNote')}</p>

        {gallery.length > 0 && (
          <>
            <div className="sectitle" style={{ marginTop: 14 }}>{t('visual.gallery')}</div>
            <div className="mgrid">
              {gallery.map((v, i) => (
                <button key={i} className={`mtile${sel === v ? ' on' : ''}`} onClick={() => setSel(v)}>
                  <div className="mthumb"><img src={v.src} alt={v.prompt} /></div>
                  <div className="mt">{v.style} · {v.ratio}</div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="card">
        {!sel ? (
          <div className="empty">{t('visual.empty')}</div>
        ) : (
          <>
            <div className="ch"><i className="ti ti-photo" /> {t('visual.preview')} — {sel.style}</div>
            <div className="mpreview"><img src={sel.src} alt={sel.prompt} /></div>
            <p className="pcap"><i className="ti ti-shield-check" /> {t('visual.validate')}</p>
            <div className="acts" style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => stage.preview({ title: sel.prompt, text: sel.prompt, media: { src: sel.src, type: 'image' } }, { kind: 'image', label: sel.prompt, src: sel.src, mediaType: 'image' })}><i className="ti ti-eye" /> {t('btn.preview')}</button>
              <button className="btn" onClick={() => addDer(sel)}><i className="ti ti-list-check" /> {t('btn.toDeroule')}</button>
              <button className="btn primary" onClick={() => project(sel)}><i className="ti ti-player-play" /> {t('btn.project')}</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
