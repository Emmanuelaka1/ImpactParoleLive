// @vitest-environment jsdom
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettingsView, ProjectionPayload, ThemePayload } from '@shared/types'

const h = vi.hoisted(() => ({
  settings: vi.fn<() => Promise<AppSettingsView>>(),
  update: null as ((p: ProjectionPayload) => void) | null,
  theme: null as ((theme: ThemePayload) => void) | null
}))
vi.mock('@/lib/api', () => ({
  api: {
    settings: { get: h.settings },
    media: { list: async () => [] },
    projection: {
      onUpdate: (cb: (p: ProjectionPayload) => void) => { h.update = cb; return () => {} },
      onControl: () => () => {},
      onBackground: () => () => {},
      onTheme: (cb: (theme: ThemePayload) => void) => { h.theme = cb; return () => {} },
      onReferenceStyle: () => () => {},
      onTimerStyle: () => () => {}
    },
    returnScreen: { onBackground: () => () => {} }
  }
}))

import Projection from '@/projection/Projection'
import { useOutputSettings } from '@/lib/useOutputSettings'
import { THEMES } from '@/lib/theme'

const relayed = (name: string): ThemePayload => ({ name, vars: THEMES[name] })

const base = { theme: 'Studio', verseLineBreak: false, defaultProjectionBackgroundId: null, defaultProjectionScrim: 0.45, defaultReturnBackgroundId: null, defaultReturnScrim: 0.45 }
const inLanguage = (appLanguage: string): AppSettingsView => ({ ...base, appLanguage } as AppSettingsView)
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((yes) => { resolve = yes })
  return { promise, resolve }
}

beforeEach(() => {
  h.settings.mockReset()
  h.update = null
  h.theme = null
})

describe('langue des fenêtres de sortie', () => {
  it('affiche l’écran de salle dans la langue de la régie, puis suit un changement', async () => {
    h.settings.mockResolvedValue(inLanguage('English'))
    const { container } = render(<Projection />)
    expect(await screen.findByText('Welcome')).toBeInTheDocument()
    expect(screen.getByText('Church')).toBeInTheDocument()
    const poll = { kind: 'poll' as const, question: 'Which workshop?', options: [{ label: 'Audio', votes: 1, pct: 100 }], total: 1 }
    act(() => h.update?.({ ...poll, mode: 'counter' }))
    expect(container.querySelector('.poll-counter')).toHaveTextContent('1vote received')
    act(() => h.update?.({ ...poll, mode: 'qr', qrDataUrl: 'data:image/png;base64,cXI=' }))
    expect(screen.getByAltText('Participation QR code')).toBeInTheDocument()
    expect(screen.getByText('Scan to vote')).toBeInTheDocument()
    act(() => h.update?.({ ...poll, total: 4, mode: 'final' }))
    expect(screen.getByText('Final result · 4 votes')).toBeInTheDocument()
    // La régie renvoie le thème après un changement de langue : la sortie relit les réglages.
    h.settings.mockResolvedValue(inLanguage('Français'))
    await act(async () => { h.theme?.(relayed('Studio')) })
    await waitFor(() => expect(screen.getByText('Résultat final · 4 votes')).toBeInTheDocument())
  })

  it('garde la réponse la plus récente quand deux relectures se croisent', async () => {
    h.settings.mockResolvedValue(inLanguage('fr'))
    const { result } = renderHook(() => useOutputSettings('return'))
    await waitFor(() => expect(h.settings).toHaveBeenCalledTimes(1))
    const first = deferred<AppSettingsView>()
    const second = deferred<AppSettingsView>()
    h.settings.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    act(() => { h.theme?.(relayed('Aurora')); h.theme?.(relayed('Aurora')) })
    await act(async () => { second.resolve(inLanguage('en')) })
    await act(async () => { first.resolve(inLanguage('fr')) })
    expect(result.current.lang).toBe('en')
  })

  it('conserve la langue courante si la relecture échoue', async () => {
    h.settings.mockResolvedValue(inLanguage('en'))
    const { result } = renderHook(() => useOutputSettings('projection'))
    await waitFor(() => expect(result.current.lang).toBe('en'))
    h.settings.mockRejectedValueOnce(new Error('Réglages indisponibles'))
    await act(async () => { h.theme?.(relayed('Studio')) })
    expect(result.current.lang).toBe('en')
  })
})
