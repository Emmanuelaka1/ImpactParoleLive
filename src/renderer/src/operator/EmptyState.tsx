import type { ReactNode } from 'react'

interface EmptyStateProps {
  icon: string
  title: string
  description?: string
  fill?: boolean
  children?: ReactNode
}

/** État vide guidant pour les grands panneaux de la console opérateur. */
export default function EmptyState({ icon, title, description, fill = false, children }: EmptyStateProps): JSX.Element {
  return (
    <div className={`empty-state${fill ? ' fill' : ''}`} role="status">
      <span className="empty-state-icon" aria-hidden="true"><i className={`ti ${icon}`} /></span>
      <div className="empty-state-copy">
        <strong>{title}</strong>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="empty-state-actions">{children}</div>}
    </div>
  )
}
