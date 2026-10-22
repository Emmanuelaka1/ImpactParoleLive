import { useMemo, useState } from 'react'
import type { MediaItem } from '@shared/types'
import { findChurchLogo, isChurchLogoCandidate } from '@shared/churchBrand'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { RadioChoices } from './RadioChoices'
import { LiveStatus } from '../LiveStatus'

/** Choix « Aucune image » parmi les vignettes (les autres choix : `media-<id>`). */
const NO_IMAGE = 'none'
/** Image choisie mais introuvable : valeur hors des choix, aucun n'est coché et « Aucune image » reste activable. */
const MISSING_IMAGE = 'missing'
const imageKey = (id: number): string => `media-${id}`

type ImportState = { busy: boolean; message: string; tone: 'info' | 'danger' }

/**
 * Médias proposés pour une image de l'identité (logo ou thème du mois) : images et logos dont le
 * fichier est lisible ; les images tout juste importées en tête, puis selon `rank` (plus petit
 * d'abord, ordre de la médiathèque à rang égal).
 */
export function brandImageCandidates(
  imported: readonly MediaItem[],
  media: readonly MediaItem[],
  rank: (item: MediaItem) => number
): MediaItem[] {
  const seen = new Set<number>()
  const ranked = media.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
  return [...imported, ...ranked.map(({ item }) => item)].filter((item) => {
    if (seen.has(item.id) || !isChurchLogoCandidate(item) || !item.src) return false
    seen.add(item.id)
    return true
  })
}

/**
 * Grille de vignettes d'une image de l'identité (logo, thème du mois) : « Aucune » puis les images
 * proposées, groupe radio au clavier (un seul arrêt de tabulation, flèches), image enregistrée
 * introuvable signalée, et import par le flux de la médiathèque (`onImported` reçoit les images
 * ajoutées, la première est à choisir). Un clic sur une vignette choisit l'image (`onChange`).
 */
export function BrandImagePicker({
  label, candidates, value, onChange, onImported, noneLabel, emptyNote, missingNote, importLabel, importedMessage
}: {
  /** Nom accessible du groupe de vignettes. */
  label: string
  candidates: readonly MediaItem[]
  /** Média choisi ; null : aucune image. */
  value: number | null
  onChange: (mediaId: number | null) => void
  onImported: (images: MediaItem[]) => void
  noneLabel: string
  emptyNote: string
  missingNote: string
  importLabel: string
  importedMessage: string
}): JSX.Element {
  const t = useT()
  const [importState, setImportState] = useState<ImportState>({ busy: false, message: '', tone: 'info' })
  const image = findChurchLogo(candidates, value)
  const missing = value !== null && !image
  const options = useMemo(() => [NO_IMAGE, ...candidates.map((item) => imageKey(item.id))], [candidates])
  const optionMedia = (key: string): MediaItem | undefined => candidates.find((item) => imageKey(item.id) === key)

  const importImage = async (): Promise<void> => {
    setImportState({ busy: true, message: '', tone: 'info' })
    try {
      const added = await api.media.import()
      // Import annulé : rien à signaler.
      if (!added.length) return setImportState({ busy: false, message: '', tone: 'info' })
      const images = added.filter((item) => isChurchLogoCandidate(item) && !!item.src)
      if (!images.length) return setImportState({ busy: false, message: t('brand.importNoImage'), tone: 'danger' })
      onImported(images)
      setImportState({ busy: false, message: importedMessage, tone: 'info' })
    } catch (reason) {
      setImportState({ busy: false, message: t('brand.importError', { message: reason instanceof Error ? reason.message : String(reason) }), tone: 'danger' })
    }
  }

  return (
    <div className="brandset-logo">
      <RadioChoices<string>
        label={label}
        options={options}
        // Image introuvable : rien n'est coché, « Aucune » garde l'arrêt de tabulation et efface le choix.
        value={image ? imageKey(image.id) : missing ? MISSING_IMAGE : NO_IMAGE}
        onChange={(key) => onChange(optionMedia(key)?.id ?? null)}
        className="brandset-logos"
        optionClassName="brandset-logo-tile"
        titleOf={(key) => optionMedia(key)?.title ?? noneLabel}
        renderOption={(key) => {
          const item = optionMedia(key)
          return item ? (
            <>
              <span className="brandset-logo-thumb"><img src={item.src} alt="" loading="lazy" /></span>
              <span className="brandset-logo-name">{item.title}</span>
            </>
          ) : (
            <>
              <span className="brandset-logo-thumb brandset-logo-none"><i className="ti ti-ban" aria-hidden="true" /></span>
              <span className="brandset-logo-name">{noneLabel}</span>
            </>
          )
        }}
      />
      {!candidates.length && <p className="brandset-note">{emptyNote}</p>}
      <LiveStatus as="p" className="brandset-note brandset-warn">{missing && <><i className="ti ti-alert-triangle" aria-hidden="true" /> {missingNote}</>}</LiveStatus>
      <div className="brandset-import">
        <button type="button" className="btn" disabled={importState.busy} onClick={() => { void importImage() }}>
          <i className="ti ti-upload" aria-hidden="true" /> {importState.busy ? t('brand.importing') : importLabel}
        </button>
        {/* Succès : région toujours montée. Erreur : role=alert, annoncé dès son insertion. */}
        <LiveStatus as="span" className="brandset-import-message">{importState.tone !== 'danger' && importState.message}</LiveStatus>
        {importState.message && importState.tone === 'danger' && (
          <span className="brandset-import-message brandset-warn" role="alert">{importState.message}</span>
        )}
      </div>
    </div>
  )
}
