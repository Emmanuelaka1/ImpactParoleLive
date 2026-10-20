import { Component, Suspense, lazy, useState, type ComponentType, type ReactNode } from 'react'
import { useT } from '@/lib/i18n'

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

class ScreenLoadBoundary extends Component<{ children: ReactNode; retry: () => void }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  render(): ReactNode {
    return this.state.failed ? <ScreenLoadError retry={this.props.retry} /> : this.props.children
  }
}

/** Load secondary screens only when selected. The surrounding controls remain mounted
 * during loading or failure; retry replaces React.lazy's cached rejection, not the app. */
export function deferredScreen<Props extends object>(load: () => Promise<{ default: ComponentType<Props> }>): ComponentType<Props> {
  // These screen components receive ordinary props, never a forwarded ref.
  const createScreen = (): ComponentType<Props> => lazy(load) as unknown as ComponentType<Props>
  let cached = createScreen()

  return function DeferredScreen(props: Props): JSX.Element {
    const [{ Screen, attempt }, setScreen] = useState(() => ({ Screen: cached, attempt: 0 }))
    const retry = (): void => {
      cached = createScreen()
      setScreen((previous) => ({ Screen: cached, attempt: previous.attempt + 1 }))
    }

    return (
      <ScreenLoadBoundary key={attempt} retry={retry}>
        <Suspense fallback={<ScreenLoading />}><Screen {...props} /></Suspense>
      </ScreenLoadBoundary>
    )
  }
}
