import { useId, useMemo, useRef, useState } from 'react'
import type {
  ChurchBrand, ChurchBrandDisplayMode, ChurchBrandPosition, ChurchBrandSize, MediaItem, MonthTheme, MonthThemeDisplay, MonthThemeHomeMode
} from '@shared/types'
import {
  CHURCH_BRAND_DISPLAYS,
  CHURCH_BRAND_SIZES,
  CHURCH_NAME_MAX_LENGTH,
  DEFAULT_CHURCH_BRAND,
  DEFAULT_MONTH_THEME,
  MONTH_THEME_DISPLAYS,
  MONTH_THEME_HOME_MODES,
  churchBrandParts,
  findChurchLogo,
  normalizeChurchBrand,
  projectChurchBrand,
  type ChurchBrandScreen
} from '@shared/churchBrand'
import { effectiveReferencePosition } from '@shared/referenceStyle'
import { api } from '@/lib/api'
import { useT, type Translator } from '@/lib/i18n'
import { applyChurchBrand, publishChurchBrand } from '@/lib/churchBrandBus'
import { useReferenceStyle } from '@/lib/referenceStyleBus'
import { ChurchBrandMark } from '@/components/ChurchBrandMark'
import { VerseReference } from '@/components/VerseReference'
import { BrandImagePicker, brandImageCandidates } from './BrandImagePicker'
import { RadioChoices } from './RadioChoices'
import { useLiveStyle } from './useLiveStyle'
import './referenceStyleSettings.css'
import './churchBrandSettings.css'

/** Délai entre la dernière frappe (nom) ou le dernier choix et le relais aux sorties + l'enregistrement. */
export const CHURCH_BRAND_COMMIT_DELAY = 300

/** Ordre de lecture (et des flèches) : rangée du haut, puis rangée du bas. */
const POSITION_ORDER: readonly ChurchBrandPosition[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right']

/** Logos proposés : les médias de type « logo » d'abord, puis les autres images (fonds compris). */
const logoRank = (item: MediaItem): number => (item.type === 'logo' ? 0 : 1)
/**
 * Thèmes proposés : les images qui ne sont pas des fonds (annonces, événements…) d'abord, puis les
 * fonds, puis les logos. Un thème importé ici est de toute façon en tête.
 */
const themeRank = (item: MediaItem): number => (item.type === 'logo' ? 2 : item.category === 'Fonds' ? 1 : 0)

/**
 * Petit écran de projection : verset d'exemple (référence au style courant) ou accueil, avec
 * l'identité de l'église et le thème du mois tels qu'ils y seraient placés.
 */
function BrandScreen({ brand, media, screen, t }: {
  brand: ChurchBrand
  media: readonly MediaItem[]
  screen: Extract<ChurchBrandScreen, 'verse' | 'home'>
  t: Translator
}): JSX.Element {
  const referenceStyle = useReferenceStyle()
  return (
    <span className={`refstyle-screen refstyle-screen-large brand-screen${screen === 'home' ? ' brand-screen-home' : ''}`} aria-hidden="true">
      {screen === 'verse' && (
        <span className="refstyle-stage" data-ref-style={referenceStyle.preset} data-ref-position={effectiveReferencePosition(referenceStyle)}>
          <VerseReference className="sref" reference={t('refstyle.sampleReference')} referenceStyle={referenceStyle} />
          <span className="refstyle-verse">{t('refstyle.sampleText')}</span>
        </span>
      )}
      <ChurchBrandMark brand={projectChurchBrand(brand, media)} screen={screen} reference={screen === 'verse' ? referenceStyle : null} />
    </span>
  )
}

/**
 * Paramètres › Identité de l'église : nom, logo de la médiathèque (ou importé ici), affichage,
 * coin, taille et accueil, puis le thème du mois (image, affichage, coin, taille, accueil).
 * Enregistrement immédiat et relais en direct aux sorties, comme la section « Référence biblique »
 * (voir useLiveStyle) ; les images sont relayées déjà résolues en sources affichables, les sorties
 * n'ayant qu'un preload restreint.
 */
export function ChurchBrandSettings({ initial, media }: { initial?: ChurchBrand; media: readonly MediaItem[] }): JSX.Element {
  const t = useT()
  const ids = useId()
  const [imported, setImported] = useState<MediaItem[]>([])
  const logoCandidates = useMemo(() => brandImageCandidates(imported, media, logoRank), [imported, media])
  const themeCandidates = useMemo(() => brandImageCandidates(imported, media, themeRank), [imported, media])
  // Médiathèque lue au moment du relais (une image tout juste importée comprise).
  const library = useRef<readonly MediaItem[]>(logoCandidates)
  library.current = logoCandidates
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
  const changeTheme = (patch: Partial<MonthTheme>, immediate = false): void => {
    change({ monthTheme: { ...latest.current.monthTheme, ...patch } }, immediate)
  }
  // Images importées ici : proposées en tête des deux grilles et résolues dès le relais suivant.
  const addImported = (images: MediaItem[]): void => {
    setImported((current) => [...images, ...current])
    library.current = brandImageCandidates(images, library.current, logoRank)
  }
  // Saisie en cours : le nom enregistré est rogné, le champ garde les espaces tapés jusqu'à la sortie.
  const [nameDraft, setNameDraft] = useState(brand.name)

  const logo = findChurchLogo(logoCandidates, brand.logoMediaId)
  const parts = churchBrandParts({ ...brand, logoSrc: logo?.src })
  const theme = brand.monthTheme
  const themeImage = findChurchLogo(themeCandidates, theme.mediaId)
  const themeShown = !!themeImage && theme.display === 'shown'

  return (
    <section className="card settings-section refstyle brandset" aria-labelledby="settings-brand-title">
      <div className="sectitle" id="settings-brand-title"><i className="ti ti-building-church" aria-hidden="true" /> {t('brand.title')}</div>
      <p className="refstyle-intro">{t('brand.hint')}</p>

      <div className="refstyle-body">
        {/* Colonne collante : une figure (et sa seule légende) par écran d'aperçu. */}
        <div className="refstyle-preview">
          <figure className="brandset-preview">
            <figcaption>{t('refstyle.preview')}</figcaption>
            <BrandScreen brand={brand} media={logoCandidates} screen="verse" t={t} />
            {!parts.logo && !parts.name && !themeShown && (
              <p className="brandset-preview-note">{brand.display === 'hidden' ? t('brand.previewHidden') : t('brand.previewEmpty')}</p>
            )}
          </figure>
          {/* Accueil : seulement quand le thème y figure (l'identité seule y est rare et sans surprise). */}
          {themeShown && theme.home !== 'hidden' && (
            <figure className="brandset-preview">
              <figcaption>{t('brand.theme.previewHome')}</figcaption>
              <BrandScreen brand={brand} media={logoCandidates} screen="home" t={t} />
            </figure>
          )}
        </div>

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
            <BrandImagePicker
              label={t('brand.logo')}
              candidates={logoCandidates}
              value={brand.logoMediaId}
              onChange={(logoMediaId) => change({ logoMediaId })}
              onImported={(images) => {
                addImported(images)
                change({ logoMediaId: images[0].id }, true)
              }}
              noneLabel={t('brand.noLogo')}
              emptyNote={t('brand.noMedia')}
              missingNote={t('brand.logoMissing')}
              importLabel={t('brand.importLogo')}
              importedMessage={t('brand.imported')}
            />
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
            <PositionPad label={t('brand.position')} value={brand.position} onChange={(position) => change({ position })} t={t} />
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

          <div className="brandset-theme" role="group" aria-labelledby={`${ids}-theme-title`}>
            <div className="brandset-subtitle" id={`${ids}-theme-title`}><i className="ti ti-calendar-star" aria-hidden="true" /> {t('brand.theme.title')}</div>
            <p className="brandset-note">{t('brand.theme.hint')}</p>
            <div className="frow brandset-logo-row">
              <div className="lb">{t('brand.theme.image')}<small>{t('brand.logoHint')}</small></div>
              <BrandImagePicker
                label={t('brand.theme.imageLabel')}
                candidates={themeCandidates}
                value={theme.mediaId}
                // Le thème change souvent : une vignette choisie part aussitôt sur les écrans.
                onChange={(mediaId) => changeTheme({ mediaId }, true)}
                onImported={(images) => {
                  addImported(images)
                  changeTheme({ mediaId: images[0].id }, true)
                }}
                noneLabel={t('brand.theme.none')}
                emptyNote={t('brand.theme.noMedia')}
                missingNote={t('brand.theme.missing')}
                importLabel={t('brand.theme.import')}
                importedMessage={t('brand.theme.imported')}
              />
            </div>
            <div className="frow">
              <div className="lb">{t('brand.display')}</div>
              <RadioChoices<MonthThemeDisplay>
                label={t('brand.theme.displayLabel')} options={MONTH_THEME_DISPLAYS} value={theme.display}
                onChange={(display) => changeTheme({ display })}
                className="refstyle-seg" optionClassName="refstyle-seg-option"
                renderOption={(option) => t(`brand.theme.display.${option}`)}
              />
            </div>
            <div className="frow">
              <div className="lb">{t('brand.position')}<small>{t('brand.theme.positionHint')}</small></div>
              <PositionPad label={t('brand.theme.positionLabel')} value={theme.position} onChange={(position) => changeTheme({ position })} t={t} />
            </div>
            <div className="frow">
              <div className="lb">{t('brand.size')}</div>
              <RadioChoices<ChurchBrandSize>
                label={t('brand.theme.sizeLabel')} options={CHURCH_BRAND_SIZES} value={theme.size}
                onChange={(size) => changeTheme({ size })}
                className="refstyle-seg" optionClassName="refstyle-seg-option"
                renderOption={(option) => t(`refstyle.size.${option}`)}
              />
            </div>
            <div className="frow">
              <div className="lb">{t('brand.theme.home')}<small>{t('brand.theme.homeHint')}</small></div>
              <RadioChoices<MonthThemeHomeMode>
                label={t('brand.theme.homeLabel')} options={MONTH_THEME_HOME_MODES} value={theme.home}
                onChange={(home) => changeTheme({ home })}
                className="refstyle-seg" optionClassName="refstyle-seg-option"
                renderOption={(option) => t(`brand.theme.home.${option}`)}
              />
            </div>
          </div>
          <div className="refstyle-actions">
            {/* Chacun son bouton : retirer l'identité garde le thème du mois, et inversement. */}
            <button type="button" className="btn" onClick={() => { setNameDraft(''); change({ ...DEFAULT_CHURCH_BRAND, monthTheme: latest.current.monthTheme }, true) }}>
              <i className="ti ti-eraser" aria-hidden="true" /> {t('brand.reset')}
            </button>
            <button type="button" className="btn" onClick={() => changeTheme({ ...DEFAULT_MONTH_THEME }, true)}>
              <i className="ti ti-calendar-x" aria-hidden="true" /> {t('brand.theme.reset')}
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

/** Les quatre coins d'un petit écran (groupe radio), pour le logo et nom comme pour le thème. */
function PositionPad({ label, value, onChange, t }: {
  label: string
  value: ChurchBrandPosition
  onChange: (position: ChurchBrandPosition) => void
  t: Translator
}): JSX.Element {
  return (
    <RadioChoices<ChurchBrandPosition>
      label={label}
      options={POSITION_ORDER}
      value={value}
      onChange={onChange}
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
  )
}
