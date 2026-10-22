import { Suspense, lazy, memo, useState, type ComponentType, type ReactNode } from 'react'
import { useT } from '@/lib/i18n'
import { ErrorBoundary } from '@/components/ErrorBoundary'

function ScreenLoading(): JSX.Element {
  const t = useT()
  return <div className="card" role="status" aria-live="polite"><p className="empty">{t('core.screenLoading')}</p></div>
}

function ScreenLoadError({ retry }: { retry: () => void }): JSX.Element {
  const t = useT()
  return (
    <div className="card">
      <p className="empty" role="alert">{t('core.screenLoadError')}</p>
      <button type="button" className="btn" onClick={retry}>{t('core.retry')}</button>
    </div>
  )
}

/** Protège un écran déjà chargé (ex. la Bible) : une erreur de rendu n'éteint que cet écran, avec réessai. */
export function ScreenBoundary({ children }: { children: ReactNode }): JSX.Element {
  const [attempt, setAttempt] = useState(0)
  return (
    <ErrorBoundary key={attempt} fallback={<ScreenLoadError retry={() => setAttempt((value) => value + 1)} />}>
      {children}
    </ErrorBoundary>
  )
}

/** Load secondary screens only when selected. The surrounding controls remain mounted
 * during loading or failure; retry replaces React.lazy's cached rejection, not the app.
 * L'écran est mémoïsé : un changement d'état de la coquille ne le re-rend que si ses props
 * changent (la coquille lui passe des rappels stables). */
export function deferredScreen<Props extends object>(load: () => Promise<{ default: ComponentType<Props> }>): ComponentType<Props> {
  // These screen components receive ordinary props, never a forwarded ref.
  const createScreen = (): ComponentType<Props> => lazy(load) as unknown as ComponentType<Props>
  let cached = createScreen()

  return memo(function DeferredScreen(props: Props): JSX.Element {
    const [{ Screen, attempt }, setScreen] = useState(() => ({ Screen: cached, attempt: 0 }))
    const retry = (): void => {
      cached = createScreen()
      setScreen((previous) => ({ Screen: cached, attempt: previous.attempt + 1 }))
    }

    return (
      <ErrorBoundary key={attempt} fallback={<ScreenLoadError retry={retry} />}>
        <Suspense fallback={<ScreenLoading />}><Screen {...props} /></Suspense>
      </ErrorBoundary>
    )
  })
}
