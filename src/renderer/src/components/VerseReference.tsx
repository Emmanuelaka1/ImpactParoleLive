import { forwardRef } from 'react'
import { stageReferenceDetails } from '@/lib/format'

interface VerseReferenceProps {
  reference: string
  className: string
}

export const VerseReference = forwardRef<HTMLDivElement, VerseReferenceProps>(function VerseReference(
  { reference, className }, ref
) {
  const details = stageReferenceDetails(reference)
  return (
    <div className={`${className} verse-ref`} ref={ref}>
      <span className="verse-ref-label">{details.reference}</span>
      {details.version && <>{' '}<span className="verse-ref-version" aria-label={`Version ${details.version}`}>{details.version}</span></>}
    </div>
  )
})
