import { useRef, type KeyboardEvent, type ReactNode } from 'react'

/** Choix suivant pour une flèche (gauche/haut : précédent, droite/bas : suivant), Début, Fin ; sinon null. */
export function choiceFromKey<T>(key: string, options: readonly T[], current: T): T | null {
  if (!options.length) return null
  const index = Math.max(0, options.indexOf(current))
  if (key === 'ArrowRight' || key === 'ArrowDown') return options[(index + 1) % options.length]
  if (key === 'ArrowLeft' || key === 'ArrowUp') return options[(index - 1 + options.length) % options.length]
  if (key === 'Home') return options[0]
  if (key === 'End') return options[options.length - 1]
  return null
}

/**
 * Groupe de boutons radio (motif ARIA) des réglages de style (référence biblique, horloge et
 * minuteurs) : un seul arrêt de tabulation, les flèches changent le choix et déplacent le focus.
 * `renderOption` dessine le contenu de chaque bouton.
 */
export function RadioChoices<T extends string>({ label, options, value, onChange, disabled = false, className, optionClassName, renderOption, titleOf }: {
  label: string
  options: readonly T[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
  className: string
  optionClassName: string
  renderOption: (option: T) => ReactNode
  /** Infobulle de chaque choix (choix dessinés sans texte visible). */
  titleOf?: (option: T) => string
}): JSX.Element {
  const group = useRef<HTMLDivElement>(null)
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const next = choiceFromKey(event.key, options, value)
    if (!next || disabled) return
    event.preventDefault()
    if (next !== value) onChange(next)
    group.current?.querySelector<HTMLButtonElement>(`[data-choice="${next}"]`)?.focus()
  }
  // Valeur absente des choix (logo introuvable) : rien n'est coché, le premier choix garde l'arrêt de tabulation.
  const tabStop = options.includes(value) ? value : options[0]
  return (
    <div ref={group} className={className} role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} onKeyDown={onKeyDown}>
      {options.map((option) => {
        const checked = option === value
        return (
          <button
            key={option}
            type="button"
            role="radio"
            data-choice={option}
            aria-checked={checked}
            tabIndex={option === tabStop ? 0 : -1}
            disabled={disabled}
            className={`${optionClassName}${checked ? ' on' : ''}`}
            title={titleOf?.(option)}
            onClick={() => { if (!checked) onChange(option) }}
          >
            {renderOption(option)}
          </button>
        )
      })}
    </div>
  )
}
