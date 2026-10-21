import type { AiImageInput, MediaItem } from '@shared/types'
import { useT } from '@/lib/i18n'

/** Nombre maximal d'images de référence envoyées avec une génération. */
export const MAX_REFERENCES = 4

const ROLES = ['style', 'color', 'base'] as const

/**
 * Images de référence envoyées à OpenAI (4 au plus), chacune avec son rôle
 * (style, couleurs, base). Leur envoi exige la confirmation des droits.
 */
export default function ReferenceInputs({
  inputs,
  media,
  referenceId,
  rights,
  onReferenceIdChange,
  onAdd,
  onImport,
  onRoleChange,
  onRemove,
  onRightsChange
}: {
  inputs: AiImageInput[]
  media: MediaItem[]
  /** Image de la médiathèque choisie, pas encore ajoutée ('' = aucune). */
  referenceId: string
  rights: boolean
  onReferenceIdChange: (referenceId: string) => void
  onAdd: () => void
  onImport: () => void
  onRoleChange: (mediaId: number, role: AiImageInput['role']) => void
  onRemove: (mediaId: number) => void
  onRightsChange: (rights: boolean) => void
}): JSX.Element {
  const t = useT()
  const available = media.filter((item) => !inputs.some((input) => input.mediaId === item.id))
  return (
    <details className="visual-details" open={inputs.length > 0 || undefined}>
      <summary>{t('visual.references')} <span className="badge">{inputs.length}/{MAX_REFERENCES}</span></summary>
      <p className="hintline">{t('visual.referenceHint')}</p>
      <p className="hintline">{t('visual.referenceFormats')}</p>
      <div className="visual-inline">
        <label className="visual-grow">{t('visual.referenceImage')}
          <select className="fselect" value={referenceId} onChange={(event) => onReferenceIdChange(event.target.value)}>
            <option value="">{t('visual.chooseImage')}</option>
            {available.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        <button className="btn" disabled={!referenceId || inputs.length >= MAX_REFERENCES} onClick={onAdd}>{t('visual.addReference')}</button>
        <button className="btn" onClick={onImport}>{t('visual.importImages')}</button>
      </div>
      <div className="visual-references">
        {inputs.map((input) => {
          const item = media.find((m) => m.id === input.mediaId)
          const title = item?.title ?? input.mediaId
          return (
            <div className="visual-reference" key={input.mediaId}>
              {item && <img src={item.src} alt="" />}
              <div className="visual-grow">
                <strong>{item?.title ?? String(input.mediaId)}</strong>
                <small>{item?.usageRights || t('visual.unspecifiedRights')}</small>
              </div>
              <select
                className="fselect"
                aria-label={t('visual.referenceRole', { title })}
                value={input.role}
                onChange={(event) => onRoleChange(input.mediaId, event.target.value as AiImageInput['role'])}
              >
                {ROLES.map((role) => <option key={role} value={role}>{t(`visual.role.${role}`)}</option>)}
              </select>
              <button className="iconbtn" aria-label={t('visual.removeReference', { title })} onClick={() => onRemove(input.mediaId)}>
                <i aria-hidden="true" className="ti ti-x" />
              </button>
            </div>
          )
        })}
      </div>
      {inputs.length > 0 && (
        <label className="visual-consent">
          <input type="checkbox" checked={rights} onChange={(event) => onRightsChange(event.target.checked)} />
          {t('visual.rightsConsent')}
        </label>
      )}
    </details>
  )
}
