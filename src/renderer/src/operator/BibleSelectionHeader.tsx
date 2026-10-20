import type { ReactNode } from 'react'

/** Même bandeau de sélection dans les résultats et dans le navigateur biblique. */
export default function BibleSelectionHeader({ title, children }: { title: string; children?: ReactNode }): JSX.Element {
  return (
    <div className="refpick-head">
      <div className="bch">
        <i className="ti ti-book-2" aria-hidden="true" />
        <span title={title}>{title}</span>
      </div>
      <div className="selbar">{children}</div>
    </div>
  )
}
