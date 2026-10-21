import { useT } from '@/lib/i18n'
import { PROMPT_TEMPLATES } from './helpers'

/** Modèles de description : choisir n'écrase rien, seul « Appliquer » remplace le brouillon. */
export default function TemplatePicker({
  templateId,
  canRestore,
  onTemplateChange,
  onApply,
  onRestore
}: {
  templateId: string
  /** Un brouillon remplacé par un modèle peut être restauré. */
  canRestore: boolean
  onTemplateChange: (templateId: string) => void
  onApply: () => void
  onRestore: () => void
}): JSX.Element {
  const t = useT()
  return (
    <details className="visual-details">
      <summary>{t('visual.templates')}</summary>
      <p className="hintline">{t('visual.templateHint')}</p>
      <div className="visual-inline">
        <label className="visual-grow">{t('visual.template')}
          <select className="fselect" value={templateId} onChange={(event) => onTemplateChange(event.target.value)}>
            {PROMPT_TEMPLATES.map((template) => (
              <option key={template.id} value={template.id}>{t(`visual.template.${template.id}.title`)}</option>
            ))}
          </select>
        </label>
        <button className="btn" type="button" onClick={onApply}>{t('visual.applyTemplate')}</button>
        {canRestore && <button className="btn" type="button" onClick={onRestore}>{t('visual.undoTemplate')}</button>}
      </div>
      <p className="hintline">{t(`visual.template.${templateId}.prompt`)}</p>
    </details>
  )
}
