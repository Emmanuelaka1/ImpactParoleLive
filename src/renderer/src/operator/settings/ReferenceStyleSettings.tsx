import type {
  ReferenceColors,
  ReferencePosition,
  ReferencePreset,
  ReferenceSize,
  ReferenceStyle,
  ReferenceTransform,
  ReferenceVersionDisplay
} from '@shared/types'
import {
  DEFAULT_REFERENCE_STYLE,
  REFERENCE_ACCENT_PATTERN,
  REFERENCE_COLORS,
  REFERENCE_PRESETS,
  REFERENCE_SIZES,
  REFERENCE_TRANSFORMS,
  REFERENCE_VERSIONS,
  effectiveReferencePosition,
  lockedReferencePosition,
  normalizeReferenceStyle,
  referenceBackground
} from '@shared/referenceStyle'
import { api } from '@/lib/api'
import { useT, type Translator } from '@/lib/i18n'
import { applyReferenceStyle, publishReferenceStyle } from '@/lib/referenceStyleBus'
import { VerseReference } from '@/components/VerseReference'
import { RadioChoices } from './RadioChoices'
import { useLiveStyle } from './useLiveStyle'
import './referenceStyleSettings.css'

// Groupes radio partagés avec la section « Horloge et minuteurs » (déplacés dans RadioChoices).
export { choiceFromKey } from './RadioChoices'

/** Délai entre le dernier réglage et le relais aux sorties + l'enregistrement (curseur, pipette). */
export const REFERENCE_STYLE_COMMIT_DELAY = 250

/** Ordre de lecture (et des flèches) : rangée du haut, sous le verset, rangée du bas. */
const POSITION_ORDER: readonly ReferencePosition[] = [
  'top-left', 'top-center', 'top-right', 'below-text', 'bottom-left', 'bottom-center', 'bottom-right'
]
/** Accent proposé en passant aux couleurs personnalisées quand le thème n'en donne pas de lisible. */
const FALLBACK_ACCENT = '#7cb1ff'

/** Accent de projection du thème actif (#rrggbb), pour démarrer les couleurs personnalisées. */
function themeAccent(): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--p-accent').trim().toLowerCase()
  return REFERENCE_ACCENT_PATTERN.test(value) ? value : FALLBACK_ACCENT
}

/** Petit écran de projection : fond voilé aux couleurs du thème, verset et référence au style donné. */
function ReferenceScreen({ style, t, size, text }: { style: ReferenceStyle; t: Translator; size: 'thumb' | 'large'; text?: string }): JSX.Element {
  return (
    <span className={`refstyle-screen refstyle-screen-${size}`} aria-hidden="true">
      <span className="refstyle-stage" data-ref-style={style.preset} data-ref-position={effectiveReferencePosition(style)}>
        <VerseReference className="sref" reference={t('refstyle.sampleReference')} referenceStyle={style} />
        {text
          ? <span className="refstyle-verse">{text}</span>
          : <span className="refstyle-lines"><i /><i /><i /></span>}
      </span>
    </span>
  )
}

/**
 * Paramètres › Référence biblique : galerie des 7 styles (aperçu réel), puis position, taille,
 * version, casse, couleurs et opacité du fond.
 *
 * Enregistrement immédiat (après un court anti-rebond) plutôt que via « Enregistrer les
 * paramètres » : chaque réglage est relayé en direct aux sorties, et un style vu sur l'écran de
 * salle mais perdu à la relance serait trompeur — même règle que le sélecteur de thème voisin
 * (voir useLiveStyle, partagé avec la section « Horloge et minuteurs »).
 */
export function ReferenceStyleSettings({ initial }: { initial?: ReferenceStyle }): JSX.Element {
  const t = useT()
  const { style, status, error, change: changeStyle } = useLiveStyle<ReferenceStyle>({
    initial,
    normalize: normalizeReferenceStyle,
    publish: publishReferenceStyle,
    apply: applyReferenceStyle,
    save: (referenceStyle) => api.settings.save({ referenceStyle }),
    formatError: (message) => t('refstyle.error', { message }),
    delay: REFERENCE_STYLE_COMMIT_DELAY
  })
  const change = (patch: Partial<ReferenceStyle>, immediate = false): void => changeStyle({ ...style, ...patch }, immediate)

  const locked = lockedReferencePosition(style.preset)
  const position = effectiveReferencePosition(style)
  const background = Math.round(referenceBackground(style) * 100)
  const presetName = (preset: ReferencePreset): string => t(`refstyle.preset.${preset}`)
  const chooseColors = (colors: ReferenceColors): void =>
    change(colors === 'custom' && !style.accent ? { colors, accent: themeAccent() } : { colors })

  return (
    <section className="card settings-section refstyle" aria-labelledby="settings-reference-title">
      <div className="sectitle" id="settings-reference-title"><i className="ti ti-bookmark" aria-hidden="true" /> {t('refstyle.title')}</div>
      <p className="refstyle-intro">{t('refstyle.hint')}</p>

      <RadioChoices<ReferencePreset>
        label={t('refstyle.gallery')}
        options={REFERENCE_PRESETS}
        value={style.preset}
        // Un autre style reprend son propre fond (« fond transparent » de l'encadré…) : l'opacité
        // réglée pour le style précédent ne le suit pas, et la vignette montre ce qui sera appliqué.
        onChange={(preset) => change({ preset, background: undefined })}
        className="refstyle-gallery"
        optionClassName="refstyle-tile"
        renderOption={(preset) => (
          <>
            <ReferenceScreen style={{ ...style, preset, background: undefined }} t={t} size="thumb" />
            <span className="refstyle-tile-name">{presetName(preset)}</span>
            <small className="refstyle-tile-hint">{t(`refstyle.presetHint.${preset}`)}</small>
          </>
        )}
      />

      <div className="refstyle-body">
        <figure className="refstyle-preview">
          <figcaption>{t('refstyle.preview')}</figcaption>
          <ReferenceScreen style={style} t={t} size="large" text={t('refstyle.sampleText')} />
        </figure>

        <div className="refstyle-controls">
          <div className="frow">
            <div className="lb" id="refstyle-position-label">{t('refstyle.position')}<small>{locked ? t('refstyle.positionLocked', { style: presetName(style.preset) }) : t('refstyle.positionHint')}</small></div>
            <RadioChoices<ReferencePosition>
              label={t('refstyle.position')}
              options={POSITION_ORDER}
              value={position}
              disabled={!!locked}
              onChange={(next) => change({ position: next })}
              className="refstyle-pad"
              optionClassName="refstyle-pad-spot"
              titleOf={(option) => t(`refstyle.pos.${option}`)}
              renderOption={(option) => (
                <>
                  <span className="refstyle-pad-mark" aria-hidden="true" />
                  <span className="sr-only">{t(`refstyle.pos.${option}`)}</span>
                </>
              )}
            />
          </div>
          <div className="frow">
            <div className="lb">{t('refstyle.size')}</div>
            <RadioChoices<ReferenceSize>
              label={t('refstyle.size')} options={REFERENCE_SIZES} value={style.size}
              onChange={(size) => change({ size })}
              className="refstyle-seg" optionClassName="refstyle-seg-option"
              renderOption={(option) => t(`refstyle.size.${option}`)}
            />
          </div>
          <div className="frow">
            <div className="lb">{t('refstyle.version')}</div>
            <RadioChoices<ReferenceVersionDisplay>
              label={t('refstyle.version')} options={REFERENCE_VERSIONS} value={style.version}
              onChange={(version) => change({ version })}
              className="refstyle-seg" optionClassName="refstyle-seg-option"
              renderOption={(option) => t(`refstyle.version.${option}`)}
            />
          </div>
          <div className="frow">
            <div className="lb">{t('refstyle.transform')}</div>
            <RadioChoices<ReferenceTransform>
              label={t('refstyle.transform')} options={REFERENCE_TRANSFORMS} value={style.transform}
              onChange={(transform) => change({ transform })}
              className="refstyle-seg" optionClassName="refstyle-seg-option"
              renderOption={(option) => t(`refstyle.transform.${option}`)}
            />
          </div>
          <div className="frow">
            <div className="lb">{t('refstyle.colors')}<small>{t('refstyle.colorsHint')}</small></div>
            <div className="refstyle-colors">
              <RadioChoices<ReferenceColors>
                label={t('refstyle.colors')} options={REFERENCE_COLORS} value={style.colors}
                onChange={chooseColors}
                className="refstyle-seg" optionClassName="refstyle-seg-option"
                renderOption={(option) => t(`refstyle.colors.${option}`)}
              />
              {style.colors === 'custom' && (
                <label className="refstyle-accent">
                  <input
                    type="color"
                    value={style.accent ?? FALLBACK_ACCENT}
                    onChange={(event) => change({ accent: event.target.value })}
                    aria-label={t('refstyle.accent')}
                  />
                  <span className="refstyle-accent-value">{(style.accent ?? FALLBACK_ACCENT).toUpperCase()}</span>
                </label>
              )}
            </div>
          </div>
          <div className="frow">
            <div className="lb">{t('refstyle.background')}<small>{t('refstyle.backgroundHint')}</small></div>
            <span className="frange">
              <input
                className="vvol refstyle-range"
                type="range" min={0} max={100} step={5} value={background}
                onChange={(event) => change({ background: Number(event.target.value) / 100 })}
                aria-label={t('refstyle.background')}
                aria-valuetext={`${background} %`}
              />
              <span className="vttime">{background} %</span>
            </span>
          </div>
          <div className="refstyle-actions">
            <button type="button" className="btn" onClick={() => change({ ...DEFAULT_REFERENCE_STYLE, accent: undefined, background: undefined }, true)}>
              <i className="ti ti-restore" aria-hidden="true" /> {t('refstyle.reset')}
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
