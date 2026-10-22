import type { AiTtsEnhanceResult } from '@shared/types'
import { useT } from '@/lib/i18n'
import type { TextEnhancer as TextEnhancerState } from './useTextEnhancer'

/** Proposition d'amélioration IA, à appliquer ou écarter par l'opérateur. */
function EnhancementPreview({
  enhancement,
  onCancel,
  onApply
}: {
  enhancement: AiTtsEnhanceResult
  onCancel: () => void
  onApply: () => void
}): JSX.Element {
  const t = useT()
  return (
    <section className="tts-enhancement-panel" aria-live="polite">
      <div className="tts-enhancement-head">
        <span>
          <i aria-hidden="true" className="ti ti-sparkles" />
          <span>
            <strong>{t('tts.enhancementPreview')}</strong>
            <small>{enhancement.summary}</small>
          </span>
        </span>
        <span className={`tts-enhancement-mode ${enhancement.mode}`}>
          {enhancement.mode === 'audio_tags' ? t('tts.audioTagsMode') : t('tts.localProsodyMode')}
        </span>
      </div>
      {enhancement.tags.length > 0 && (
        <div className="tts-enhancement-tags" role="group" aria-label={t('tts.addedTags')}>
          {enhancement.tags.map((tag, index) => <code key={`${tag}-${index}`}>{tag}</code>)}
        </div>
      )}
      <pre>{enhancement.text}</pre>
      <p><i aria-hidden="true" className="ti ti-shield-lock" /> {t('tts.enhancePrivacy')}</p>
      <div className="tts-enhancement-actions">
        <button type="button" className="btn" onClick={onCancel}>
          {t('tts.cancelEnhancement')}
        </button>
        <button type="button" className="btn primary" onClick={onApply}>
          <i aria-hidden="true" className="ti ti-check" /> {t('tts.applyEnhancement')}
        </button>
      </div>
    </section>
  )
}

/**
 * Texte à interpréter : saisie, compteur, état de l'IA texte, amélioration IA
 * (demande, annulation) puis la proposition en attente de validation.
 */
export default function TextEnhancer({
  enhancer,
  aiConfigured,
  textModel,
  maxCharacters
}: {
  enhancer: TextEnhancerState
  aiConfigured: boolean
  textModel: string | undefined
  maxCharacters: number
}): JSX.Element {
  const t = useT()
  const { text, enhancement, enhancing, previousText } = enhancer
  return (
    <>
      <div className="tts-field">
        <div className="tts-text-head">
          <label htmlFor="tts-source-text">{t('tts.text')}</label>
          <div className="tts-text-actions">
            {previousText != null && (
              <button type="button" className="btn" onClick={enhancer.undo}>
                <i aria-hidden="true" className="ti ti-arrow-back-up" /> {t('tts.undoEnhancement')}
              </button>
            )}
            <button
              type="button"
              className="btn tts-enhance-button"
              disabled={!enhancer.canImprove}
              title={!aiConfigured ? t('tts.aiMissingHint') : t('tts.enhancePrivacy')}
              onClick={() => void enhancer.improve()}
            >
              <i aria-hidden="true" className={`ti ${enhancing ? 'ti-loader-2' : 'ti-sparkles'}`} />
              {enhancing ? t('tts.enhancing') : t('tts.enhanceText')}
            </button>
          </div>
        </div>
        <textarea
          id="tts-source-text"
          className="ftext tts-text"
          value={text}
          onChange={(event) => enhancer.editText(event.target.value)}
          placeholder={t('tts.textPlaceholder')}
        />
        <div className="tts-text-meta">
          <span className={`tts-ai-state ${aiConfigured ? 'ready' : 'missing'}`}>
            <i aria-hidden="true" className={`ti ${aiConfigured ? 'ti-sparkles' : 'ti-plug-off'}`} />
            {aiConfigured ? `${t('tts.aiReady')} · ${textModel}` : t('tts.aiMissing')}
          </span>
          <small className={enhancer.overLimit ? 'over' : ''}>
            {text.length.toLocaleString()} / {maxCharacters.toLocaleString()} {t('tts.characters')}
          </small>
        </div>
        {enhancer.aiTextTooLong && <p className="tts-ai-limit">{t('tts.aiTextLimit')}</p>}
      </div>

      {enhancement && (
        <EnhancementPreview
          enhancement={enhancement}
          onCancel={enhancer.dismiss}
          onApply={enhancer.apply}
        />
      )}
    </>
  )
}
