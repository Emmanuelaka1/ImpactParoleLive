import type { LiveStyleStatus as Status } from './useLiveStyle'

/**
 * État d'un réglage appliqué en direct (référence biblique, horloge, identité de l'église).
 * La région polie, toujours montée, n'annonce que le résultat : « en cours » reste visible mais
 * en aria-hidden, sinon chaque cran de curseur ajouterait deux annonces à celle de la valeur.
 * Les erreurs ne passent pas par ici : elles ont déjà leur propre alerte.
 */
export function LiveStyleStatus({ status, savingLabel, savedLabel }: {
  status: Status
  savingLabel: string
  savedLabel: string
}): JSX.Element {
  return (
    <p className="refstyle-status" aria-live="polite">
      {status === 'saving'
        ? <span aria-hidden="true">{savingLabel}</span>
        : status === 'saved' ? <><i className="ti ti-check" aria-hidden="true" /> {savedLabel}</> : null}
    </p>
  )
}
