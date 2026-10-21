import { useId, useMemo, useRef, useState } from 'react'
import type { ChurchBrand, ChurchBrandDisplayMode, ChurchBrandPosition, ChurchBrandSize, MediaItem } from '@shared/types'
import {
  CHURCH_BRAND_DISPLAYS,
  CHURCH_BRAND_SIZES,
  CHURCH_NAME_MAX_LENGTH,
  DEFAULT_CHURCH_BRAND,
  churchBrandParts,
  findChurchLogo,
  isChurchLogoCandidate,
  normalizeChurchBrand,
  projectChurchBrand
} from '@shared/churchBrand'
import { effectiveReferencePosition } from '@shared/referenceStyle'
import { api } from '@/lib/api'
import { useT, type Translator } from '@/lib/i18n'
import { applyChurchBrand, publishChurchBrand } from '@/lib/churchBrandBus'
import { useReferenceStyle } from '@/lib/referenceStyleBus'
import { ChurchBrandMark } from '@/components/ChurchBrandMark'
import { VerseReference } from '@/components/VerseReference'
import { RadioChoices } from './RadioChoices'
import { useLiveStyle } from './useLiveStyle'
import './referenceStyleSettings.css'
import './churchBrandSettings.css'

/** Délai entre la dernière frappe (nom) ou le dernier choix et le relais aux sorties + l'enregistrement. */
export const CHURCH_BRAND_COMMIT_DELAY = 300

/** Ordre de lecture (et des flèches) : rangée du haut, puis rangée du bas. */
const POSITION_ORDER: readonly ChurchBrandPosition[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right']
/** Choix « Aucun logo » parmi les vignettes (les autres choix : `media-<id>`). */
const NO_LOGO = 'none'
/** Logo choisi mais introuvable : valeur hors des choix, aucun n'est coché et « Aucun logo » reste activable. */
const MISSING_LOGO = 'missing'
const logoKey = (id: number): string => `media-${id}`

type ImportState = { busy: boolean; message: string; tone: 'info' | 'danger' }

/**
 * Médias proposés comme logo : images et logos dont le fichier est lisible ; les logos tout juste
 * importés en tête, puis les médias de type « logo », puis les autres images (fonds compris).
 */
function logoCandidates(imported: readonly MediaItem[], media: readonly MediaItem[]): MediaItem[] {
  const seen = new Set<number>()
  const logosFirst = [...media.filter((item) => item.type === 'logo'), ...media.filter((item) => item.type !== 'logo')]
  return [...imported, ...logosFirst].filter((item) => {
    if (seen.has(item.id) || !isChurchLogoCandidate(item) || !item.src) return false
    seen.add(item.id)
    return true
  })
}

/** Petit écran de projection : verset d'exemple, référence au style courant et identité de l'église. */
function BrandScreen({ brand, media, t }: { brand: ChurchBrand; media: readonly MediaItem[]; t: Translator }): JSX.Element {
  const referenceStyle = useReferenceStyle()
  return (
    <span className="refstyle-screen refstyle-screen-large brand-screen" aria-hidden="true">
      <span className="refstyle-stage" data-ref-style={referenceStyle.preset} data-ref-position={effectiveReferencePosition(referenceStyle)}>
        <VerseReference className="sref" reference={t('refstyle.sampleReference')} referenceStyle={referenceStyle} />
        <span className="refstyle-verse">{t('refstyle.sampleText')}</span>
      </span>
      <ChurchBrandMark brand={projectChurchBrand(brand, media)} screen="verse" reference={referenceStyle} />
    </span>
  )
}

/**
 * Paramètres › Identité de l'église : nom, logo de la médiathèque (ou importé ici), affichage,
 * coin, taille et accueil. Enregistrement immédiat et relais en direct aux sorties, comme la
 * section « Référence biblique » (voir useLiveStyle) ; le logo est relayé déjà résolu en source
 * affichable, les sorties n'ayant qu'un preload restreint.
 */
export function ChurchBrandSettings({ initial, media }: { initial?: ChurchBrand; media: readonly MediaItem[] }): JSX.Element {
  const t = useT()
  const ids = useId()
  const [imported, setImported] = useState<MediaItem[]>([])
  const [importState, setImportState] = useState<ImportState>({ busy: false, message: '', tone: 'info' })
  const candidates = useMemo(() => logoCandidates(imported, media), [imported, media])
  // Médiathèque lue au moment du relais (un logo tout juste importé compris).
  const library = useRef<readonly MediaItem[]>(candidates)
  library.current = candidates
  const { style: brand, status, error, change: changeBrand } = useLiveStyle<ChurchBrand>({
    initial,
    normalize: normalizeChurchBrand,
    publish: (next) => publishChurchBrand(next, library.current),
    apply: (next) => applyChurchBrand(next, library.current),
    save: (churchBrand) => api.settings.save({ churchBrand }),
    formatError: (message) => t('brand.error', { message }),
    delay: CHURCH_BRAND_COMMIT_DELAY
  })
  // Dernière identité demandée : un import qui se termine après d'autres réglages (sélecteur de fichiers
  // non modal) ne doit pas les écraser avec l'identité du rendu où il a commencé.
  const latest = useRef(brand)
  latest.current = brand
  const change = (patch: Partial<ChurchBrand>, immediate = false): void => {
    const next = { ...latest.current, ...patch }
    latest.current = next
    changeBrand(next, immediate)
  }
  // Saisie en cours : le nom enregistré est rogné, le champ garde les espaces tapés jusqu'à la sortie.
  const [nameDraft, setNameDraft] = useState(brand.name)

  const logo = findChurchLogo(candidates, brand.logoMediaId)
  const logoMissing = brand.logoMediaId !== null && !logo
  const logoOptions = useMemo(() => [NO_LOGO, ...candidates.map((item) => logoKey(item.id))], [candidates])
  const parts = churchBrandParts({ ...brand, logoSrc: logo?.src })
  const optionMedia = (key: string): MediaItem | undefined => candidates.find((item) => logoKey(item.id) === key)

  const importLogo = async (): Promise<void> => {
    setImportState({ busy: true, message: '', tone: 'info' })
    try {
      const added = await api.media.import()
      // Import annulé : rien à signaler.
      if (!added.length) return setImportState({ busy: false, message: '', tone: 'info' })
      const images = added.filter((item) => isChurchLogoCandidate(item) && !!item.src)
      if (!images.length) return setImportState({ busy: false, message: t('brand.importNoImage'), tone: 'danger' })
      setImported((current) => [...images, ...current])
      library.current = logoCandidates(images, library.current)
      change({ logoMediaId: images[0].id }, true)
      setImportState({ busy: false, message: t('brand.imported'), tone: 'info' })
    } catch (reason) {
      setImportState({ busy: false, message: t('brand.importError', { message: reason instanceof Error ? reason.message : String(reason) }), tone: 'danger' })
    }
  }

  return (
    <section className="card settings-section refstyle brandset" aria-labelledby="settings-brand-title">
      <div className="sectitle" id="settings-brand-title"><i className="ti ti-building-church" aria-hidden="true" /> {t('brand.title')}</div>
      <p className="refstyle-intro">{t('brand.hint')}</p>

      <div className="refstyle-body">
        <figure className="refstyle-preview">
          <figcaption>{t('refstyle.preview')}</figcaption>
          <BrandScreen brand={brand} media={candidates} t={t} />
          {!parts.logo && !parts.name && (
            <p className="brandset-preview-note">{brand.display === 'hidden' ? t('brand.previewHidden') : t('brand.previewEmpty')}</p>
          )}
        </figure>

        <div className="refstyle-controls">
          <div className="frow">
            <label className="lb" htmlFor={`${ids}-name`}>{t('brand.name')}<small>{t('brand.nameHint')}</small></label>
            <input
              id={`${ids}-name`}
              className="finput brandset-name"
              type="text"
              maxLength={CHURCH_NAME_MAX_LENGTH}
              placeholder={t('brand.namePlaceholder')}
              value={nameDraft}
              onChange={(event) => {
                setNameDraft(event.target.value)
                change({ name: event.target.value })
              }}
              onBlur={() => setNameDraft(brand.name)}
            />
          </div>
          <div className="frow brandset-logo-row">
            <div className="lb">{t('brand.logo')}<small>{t('brand.logoHint')}</small></div>
            <div className="brandset-logo">
              <RadioChoices<string>
                label={t('brand.logo')}
                options={logoOptions}
                // Logo introuvable : rien n'est coché, « Aucun logo » garde l'arrêt de tabulation et efface le choix.
                value={logo ? logoKey(logo.id) : logoMissing ? MISSING_LOGO : NO_LOGO}
                onChange={(key) => change({ logoMediaId: optionMedia(key)?.id ?? null })}
                className="brandset-logos"
                optionClassName="brandset-logo-tile"
                titleOf={(key) => optionMedia(key)?.title ?? t('brand.noLogo')}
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
                      <span className="brandset-logo-name">{t('brand.noLogo')}</span>
                    </>
                  )
                }}
              />
              {!candidates.length && <p className="brandset-note">{t('brand.noMedia')}</p>}
              {logoMissing && <p className="brandset-note brandset-warn" role="status"><i className="ti ti-alert-triangle" aria-hidden="true" /> {t('brand.logoMissing')}</p>}
              <div className="brandset-import">
                <button type="button" className="btn" disabled={importState.busy} onClick={() => { void importLogo() }}>
                  <i className="ti ti-upload" aria-hidden="true" /> {importState.busy ? t('brand.importing') : t('brand.importLogo')}
                </button>
                {importState.message && (
                  <span className={`brandset-import-message${importState.tone === 'danger' ? ' brandset-warn' : ''}`} role={importState.tone === 'danger' ? 'alert' : 'status'}>
                    {importState.message}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="frow">
            <div className="lb">{t('brand.display')}</div>
            <RadioChoices<ChurchBrandDisplayMode>
              label={t('brand.display')} options={CHURCH_BRAND_DISPLAYS} value={brand.display}
              onChange={(display) => change({ display })}
              className="refstyle-seg" optionClassName="refstyle-seg-option"
              renderOption={(option) => t(`brand.display.${option}`)}
            />
          </div>
          <div className="frow">
            <div className="lb">{t('brand.position')}<small>{t('brand.positionHint')}</small></div>
            <RadioChoices<ChurchBrandPosition>
              label={t('brand.position')}
              options={POSITION_ORDER}
              value={brand.position}
              onChange={(position) => change({ position })}
              className="refstyle-pad brandset-pad"
              optionClassName="refstyle-pad-spot"
              titleOf={(option) => t(`brand.pos.${option}`)}
              renderOption={(option) => (
                <>
                  <span className="refstyle-pad-mark" aria-hidden="true" />
                  <span className="sr-only">{t(`brand.pos.${option}`)}</span>
                </>
              )}
            />
          </div>
          <div className="frow">
            <div className="lb">{t('brand.size')}</div>
            <RadioChoices<ChurchBrandSize>
              label={t('brand.size')} options={CHURCH_BRAND_SIZES} value={brand.size}
              onChange={(size) => change({ size })}
              className="refstyle-seg" optionClassName="refstyle-seg-option"
              renderOption={(option) => t(`refstyle.size.${option}`)}
            />
          </div>
          <div className="frow">
            <div className="lb">{t('brand.showOnHome')}<small>{t('brand.showOnHomeHint')}</small></div>
            <button
              type="button"
              className={`tog ${brand.showOnHome ? '' : 'off'}`}
              role="switch"
              aria-checked={brand.showOnHome}
              aria-label={t('brand.showOnHome')}
              onClick={() => change({ showOnHome: !brand.showOnHome })}
            />
            <span className="sel setting-state">{t(brand.showOnHome ? 'brand.showOnHomeOn' : 'brand.showOnHomeOff')}</span>
          </div>
          <div className="refstyle-actions">
            <button type="button" className="btn" onClick={() => { setNameDraft(''); change({ ...DEFAULT_CHURCH_BRAND }, true) }}>
              <i className="ti ti-eraser" aria-hidden="true" /> {t('brand.reset')}
            </button>
            <p className="refstyle-status" aria-live="polite">
              {status === 'saving' ? t('refstyle.saving') : status === 'saved' ? <><i className="ti ti-check" aria-hidden="true" /> {t('refstyle.saved')}</> : null}
            </p>
          </div>
          {error && <div className="flashline danger" role="alert">{error}</div>}
        </div>
      </div>
    </section>
  )
}
