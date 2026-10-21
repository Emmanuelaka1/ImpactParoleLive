import { useEffect, useState } from 'react'
import type { AiImageComposition, MediaItem, VisualRatio } from '@shared/types'
import { useT } from '@/lib/i18n'
import { RATIOS, type NumberKey } from './helpers'

/**
 * Réglage numérique borné : la saisie reste libre (brouillon signalé invalide) et
 * n'est transmise que dans les bornes ; la sortie du champ la ramène dans les bornes.
 */
function CompositionNumber({ name, value, min, max, step = 1, onChange }: {
  name: NumberKey
  value: number
  min: number
  max: number
  step?: number
  onChange: (name: NumberKey, value: number) => void
}): JSX.Element {
  const t = useT()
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

/**
 * Compositeur local : texte, recadrage et logo appliqués sur une copie PNG ; l'original
 * est conservé. Le logo exige sa propre confirmation des droits.
 */
export default function CompositionEditor({
  composition,
  editRatio,
  media,
  logoRights,
  compositionError,
  canSave,
  saving,
  busy,
  onCompositionChange,
  onEditRatioChange,
  onLogoChange,
  onLogoRightsChange,
  onImport,
  onCancel,
  onSave
}: {
  composition: AiImageComposition
  editRatio: VisualRatio
  media: MediaItem[]
  logoRights: boolean
  /** Clé de traduction de l'échec du dernier rendu ('' = aucun). */
  compositionError: string
  canSave: boolean
  saving: boolean
  busy: boolean
  onCompositionChange: (patch: Partial<AiImageComposition>) => void
  onEditRatioChange: (ratio: VisualRatio) => void
  onLogoChange: (logoMediaId: number | undefined) => void
  onLogoRightsChange: (rights: boolean) => void
  onImport: () => void
  onCancel: () => void
  onSave: () => void
}): JSX.Element {
  const t = useT()
  const patchNumber = (name: NumberKey, value: number): void => onCompositionChange({ [name]: value })
  const numberControl = (name: NumberKey, min: number, max: number, step = 1): JSX.Element =>
    <CompositionNumber name={name} value={composition[name]} min={min} max={max} step={step} onChange={patchNumber} />

  return (
    <fieldset className="visual-fields visual-composer" disabled={busy}>
      <p className="hintline">{t('visual.composerHint')}</p><p className="hintline">{t('visual.flattenedHint')}</p>
      <label className="visual-label" htmlFor="visual-overlay">{t('visual.overlayText')}</label><textarea
        id="visual-overlay"
        className="ftext"
        value={composition.text}
        maxLength={1000}
        onChange={(event) => onCompositionChange({ text: event.target.value })}
      />
      <div className="visual-numbers">
        {numberControl('fontSize', 12, 160)}<label className="visual-number">
          <span>{t('visual.textColor')}</span>
          <input
            type="color"
            value={composition.color}
            onChange={(event) => onCompositionChange({ color: event.target.value })}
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
              onChange={(event) => onEditRatioChange(event.target.value as VisualRatio)}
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
            onChange={(event) => onLogoChange(event.target.value ? Number(event.target.value) : undefined)}
          >
            <option value="">{t('visual.noLogo')}</option>
            {media.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select></label>
          <button className="btn" onClick={onImport}>{t('visual.importImages')}</button>
        </div>
        <div className="visual-numbers">
          {numberControl('logoX', 0, 90)}{numberControl('logoY', 0, 90)}{numberControl('logoWidth', 5, 50)}{numberControl('logoOpacity', 0, 1, .05)}
        </div>
        {composition.logoMediaId && (
          <label className="visual-consent">
            <input type="checkbox" checked={logoRights} onChange={(event) => onLogoRightsChange(event.target.checked)} />{t('visual.logoConsent')}
          </label>
        )}
      </details>
      {compositionError && <p className="flashline danger" role="alert">{t(compositionError)}</p>}
      <div className="acts">
        <button className="btn" onClick={onCancel}>
          {t('core.cancel')}
        </button>
        <button className="btn primary" disabled={!canSave} onClick={onSave}>
          <i aria-hidden="true" className="ti ti-device-floppy" />{saving ? t('core.saving') : t('visual.saveCopy')}
        </button>
      </div>
    </fieldset>
  )
}
