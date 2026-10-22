import { useT } from '@/lib/i18n'
import { PER_PAGE_OPTIONS, perPageLabel, type PerPage } from '@/lib/derouleUi'

/** Sélecteur « versets par page » partagé (barre de projection, menus contextuels du déroulé). */
export function PerPageSelect({ value, onChange, id, className }: {
  value: PerPage
  onChange: (value: PerPage) => void
  /** Relie un <label htmlFor> au sélecteur. */
  id?: string
  className?: string
}): JSX.Element {
  const t = useT()
  return (
    <select
      id={id}
      className={className}
      value={String(value)}
      onChange={(event) => onChange(event.target.value === 'auto' ? 'auto' : Number(event.target.value))}
      aria-label={t('core.versesPerPage')}
    >
      {PER_PAGE_OPTIONS.map((option) => (
        <option key={String(option)} value={option}>{perPageLabel(option, t)}</option>
      ))}
    </select>
  )
}
