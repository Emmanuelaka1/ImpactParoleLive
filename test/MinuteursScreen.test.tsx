// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, fireEvent, act, screen, waitFor, within } from '@testing-library/react'
import { LangContext } from '@/lib/i18n'
import type { CountdownPreset } from '@shared/types'

const { setTimer, listTimers, createTimer, removeTimer } = vi.hoisted(() => ({
  setTimer: vi.fn(),
  listTimers: vi.fn(),
  createTimer: vi.fn(),
  removeTimer: vi.fn()
}))
vi.mock('@/lib/api', () => ({
  api: {
    returnScreen: { setTimer },
    timers: { list: listTimers, create: createTimer, remove: removeTimer }
  }
}))

import MinuteursScreen from '@/operator/screens/MinuteursScreen'
import { TimerProvider } from '@/lib/timer'

const preset = (patch: Partial<CountdownPreset> = {}): CountdownPreset => ({
  id: 1,
  name: 'Prédication',
  durationSeconds: 45 * 60,
  warningThresholdSeconds: 5 * 60,
  createdAt: '2026-08-09T10:00:00.000Z',
  updatedAt: '2026-08-09T10:00:00.000Z',
  ...patch
})

beforeEach(() => {
  vi.clearAllMocks()
  listTimers.mockResolvedValue([])
  createTimer.mockImplementation(async (draft) => preset({
    id: 2,
    name: draft.name,
    durationSeconds: draft.durationSeconds,
    warningThresholdSeconds: draft.warningThresholdSeconds
  }))
  removeTimer.mockResolvedValue(true)
})

// Le moteur du minuteur vit dans <TimerProvider> (toujours monté) → on l'enveloppe pour le test.
const renderScreen = (): ReturnType<typeof render> => render(<TimerProvider><MinuteursScreen /></TimerProvider>)
/** Badge d'alerte du minuteur : région live propre, distincte des notices de l'écran. */
const timerAlert = (): HTMLElement => document.querySelector<HTMLElement>('.timer-alert[role="status"]')!

const pastorBtn = (c: HTMLElement): HTMLElement =>
  [...c.querySelectorAll('button')].find((b) => /pasteur|pastor/i.test(b.textContent || '')) as HTMLElement

describe('MinuteursScreen — écran de retour pasteur', () => {
  it('pousse le décompteur sur l’écran pasteur quand on l’active (même minuteur statique)', () => {
    const { container } = renderScreen()
    fireEvent.click(pastorBtn(container))
    // Compte à rebours par défaut = 10 min → « 10:00 » ; libellé = intervention (« Prédication »), au-dessus du seuil → pas d'alerte.
    // Part écoulée de la durée (barre de progression) : rien encore.
    expect(setTimer).toHaveBeenCalledWith({ text: '10:00', label: 'Prédication', alert: undefined, progress: 0 })
  })

  it('masque le décompteur quand on le désactive', () => {
    const { container } = renderScreen()
    const btn = pastorBtn(container)
    fireEvent.click(btn) // on
    setTimer.mockClear()
    fireEvent.click(btn) // off
    expect(setTimer).toHaveBeenCalledWith({ text: '' })
  })

  it('accepte une durée personnalisée saisie (ex. 90 min → 90:00)', () => {
    const { container } = renderScreen()
    const input = container.querySelector('input[type="number"]') as HTMLInputElement
    fireEvent.change(input, { target: { value: '90' } })
    expect(container.querySelector('.big-timer')?.textContent).toBe('1:30:00')
  })

  it('signale le seuil atteint (jaune = « warn ») quand la durée est sous le seuil (1 min < seuil 2 min)', () => {
    const { container } = renderScreen()
    const input = container.querySelector('input[type="number"]') as HTMLInputElement
    fireEvent.change(input, { target: { value: '1' } }) // 1 min, sous le seuil par défaut (2 min)
    fireEvent.click(pastorBtn(container))
    expect(setTimer).toHaveBeenCalledWith({ text: '01:00', label: 'Prédication', alert: 'warn', progress: 0 })
  })

  it('continue en négatif (dépassement « over » = rouge) après 00:00', () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    try {
      const { container } = renderScreen()
      const input = container.querySelector('input[type="number"]') as HTMLInputElement
      fireEvent.change(input, { target: { value: '1' } }) // 60 s
      fireEvent.click(container.querySelector('.timer-ctrls .btn.primary') as HTMLElement) // Démarrer
      fireEvent.click(pastorBtn(container)) // pousser vers l'écran pasteur
      act(() => { vi.advanceTimersByTime(65_000) }) // 65 s → -00:05
      expect(container.querySelector('.big-timer')?.textContent).toBe('-00:05')
      // Dépassement : la barre reste pleine.
      expect(setTimer).toHaveBeenLastCalledWith({ text: '-00:05', label: 'Prédication', alert: 'over', progress: 1 })
    } finally {
      vi.useRealTimers()
    }
  })

  it('crée un compte à rebours persistant puis le charge dans la console', async () => {
    const { container } = renderScreen()
    await waitFor(() => expect(listTimers).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: 'Nouveau compte à rebours' }))
    const createForm = within(screen.getByRole('form', { name: 'Nouveau compte à rebours' }))
    fireEvent.change(createForm.getByLabelText('Nom'), { target: { value: 'Temps de prière' } })
    fireEvent.change(createForm.getByRole('spinbutton', { name: /Durée/i }), { target: { value: '15' } })
    fireEvent.change(createForm.getByRole('combobox', { name: /Seuil d'alerte/i }), { target: { value: '2' } })
    fireEvent.click(createForm.getByRole('button', { name: 'Créer' }))

    await waitFor(() => expect(createTimer).toHaveBeenCalledWith({
      name: 'Temps de prière',
      durationSeconds: 15 * 60,
      warningThresholdSeconds: 2 * 60
    }))
    expect(await screen.findByText('Temps de prière')).toBeInTheDocument()
    expect(container.querySelector('.big-timer')?.textContent).toBe('15:00')
    expect(screen.getByText('Chargé')).toBeInTheDocument()
  })

  it('charge et démarre un compte à rebours depuis la liste', async () => {
    listTimers.mockResolvedValueOnce([preset()])
    const { container } = renderScreen()

    expect(await screen.findByText('Prédication')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer Prédication' }))

    expect(container.querySelector('.big-timer')?.textContent).toBe('45:00')
    expect(screen.getByRole('button', { name: /Pause/i })).toBeInTheDocument()
    expect(screen.getByText('Compte à rebours démarré.')).toBeInTheDocument()
  })

  it('ne met pas en pause lorsqu’on reclique le type déjà sélectionné', () => {
    const { container } = renderScreen()
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
    fireEvent.click(container.querySelector('.timer-workspace .row.on')!)
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    fireEvent.click(screen.getByText('Chronomètre', { exact: true }))
    expect(screen.getByRole('button', { name: 'Démarrer' })).toBeInTheDocument()
  })

  it('demande confirmation avant de supprimer un compte à rebours', async () => {
    listTimers.mockResolvedValueOnce([preset()])
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    try {
      renderScreen()
      expect(await screen.findByText('Prédication')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Supprimer Prédication' }))

      expect(confirm).toHaveBeenCalledWith('Supprimer le compte à rebours « Prédication » ?')
      await waitFor(() => expect(removeTimer).toHaveBeenCalledWith(1))
      await waitFor(() => expect(screen.queryByText('Prédication')).not.toBeInTheDocument())
    } finally {
      confirm.mockRestore()
    }
  })

  it('garde intervention et durée pendant le passage en anglais', async () => {
    const view = render(<LangContext.Provider value="fr"><TimerProvider><MinuteursScreen /></TimerProvider></LangContext.Provider>)
    await waitFor(() => expect(listTimers).toHaveBeenCalled())
    fireEvent.change(screen.getByLabelText('Intervention'), { target: { value: 'Prière personnelle' } })
    fireEvent.change(screen.getByLabelText('Durée personnalisée (minutes)'), { target: { value: '12' } })
    view.rerender(<LangContext.Provider value="en"><TimerProvider><MinuteursScreen /></TimerProvider></LangContext.Provider>)
    expect(screen.getByLabelText('Speaking slot')).toHaveValue('Prière personnelle')
    expect(screen.getByLabelText('Custom duration (minutes)')).toHaveValue(12)
    fireEvent.click(screen.getByRole('button', { name: 'Show (pastor)' }))
    expect(setTimer).toHaveBeenLastCalledWith({ text: '12:00', label: 'Prière personnelle', alert: undefined, progress: 0 })
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
  })

  it('laisse vider la durée personnalisée puis saisir 45 min, et refuse plus de 600 min', () => {
    const { container } = renderScreen()
    const input = screen.getByLabelText('Durée personnalisée (minutes)')
    fireEvent.change(input, { target: { value: '' } })
    expect(input).toHaveValue(null)
    expect(container.querySelector('.big-timer')?.textContent).toBe('10:00')
    fireEvent.change(input, { target: { value: '45' } })
    expect(input).toHaveValue(45)
    expect(container.querySelector('.big-timer')?.textContent).toBe('45:00')
    fireEvent.change(input, { target: { value: '9999' } })
    expect(container.querySelector('.big-timer')?.textContent).toBe('45:00')
    fireEvent.blur(input)
    expect(input).toHaveValue(45)
  })

  it('nomme le choix de durée et traduit ses libellés', () => {
    renderScreen()
    const duration = screen.getByRole('combobox', { name: 'Durée' })
    expect(duration).toHaveClass('timer-duration-select')
    expect(screen.getByRole('option', { name: '120 min' })).toBeInTheDocument()
    fireEvent.change(duration, { target: { value: '15' } })
    expect(screen.getByLabelText('Durée personnalisée (minutes)')).toHaveValue(15)
    expect(screen.getByRole('button', { name: '+5 min' })).toBeInTheDocument()
  })

  it('demande confirmation avant de remplacer un décompte en cours affiché au pasteur', async () => {
    listTimers.mockResolvedValueOnce([preset()])
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    try {
      const { container } = renderScreen()
      expect(await screen.findByText('Prédication')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
      fireEvent.click(pastorBtn(container))
      const customDuration = screen.getByLabelText('Durée personnalisée (minutes)')

      fireEvent.click(screen.getByRole('button', { name: 'Démarrer Prédication' }))
      expect(confirm).toHaveBeenLastCalledWith('Le minuteur en cours est affiché sur l’écran pasteur. L’arrêter et le remplacer ?')
      fireEvent.click(screen.getByText('Chronomètre', { exact: true }))
      fireEvent.change(screen.getByRole('combobox', { name: 'Durée' }), { target: { value: '5' } })
      fireEvent.change(customDuration, { target: { value: '20' } })
      expect(confirm).toHaveBeenCalledTimes(4)
      expect(customDuration).toHaveValue(10)
      expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
      expect(screen.queryByText('Compte à rebours démarré.')).not.toBeInTheDocument()

      confirm.mockReturnValue(true)
      fireEvent.click(screen.getByRole('button', { name: 'Démarrer Prédication' }))
      expect(customDuration).toHaveValue(45)
      expect(screen.getByText('Compte à rebours démarré.')).toBeInTheDocument()
    } finally {
      confirm.mockRestore()
    }
  })

  it('ne demande rien quand le décompte n’est pas affiché au pasteur', () => {
    const confirm = vi.spyOn(window, 'confirm')
    try {
      renderScreen()
      fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
      fireEvent.change(screen.getByRole('combobox', { name: 'Durée' }), { target: { value: '5' } })
      expect(confirm).not.toHaveBeenCalled()
      expect(screen.getByLabelText('Durée personnalisée (minutes)')).toHaveValue(5)
    } finally {
      confirm.mockRestore()
    }
  })

  it('signale le seuil et le dépassement par un libellé, pas seulement par la couleur', () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    try {
      const { container } = renderScreen()
      const bigTimer = (): Element => container.querySelector('.big-timer')!
      expect(timerAlert()).toBeEmptyDOMElement()
      fireEvent.change(screen.getByLabelText('Durée personnalisée (minutes)'), { target: { value: '1' } })
      expect(bigTimer()).toHaveClass('warn')
      expect(bigTimer()).not.toHaveAttribute('style')
      expect(timerAlert()).toHaveTextContent('Seuil atteint')
      // Badge dans l'en-tête de la console : son apparition ne décale pas les commandes sous le minuteur.
      expect(timerAlert().closest('.ch')).not.toBeNull()

      fireEvent.click(screen.getByRole('button', { name: 'Démarrer' }))
      act(() => { vi.advanceTimersByTime(61_000) })
      expect(bigTimer()).toHaveClass('over')
      expect(bigTimer().textContent).toBe('-00:01')
      expect(timerAlert()).toHaveTextContent('Temps dépassé')
    } finally {
      vi.useRealTimers()
    }
  })

  it('garde le badge du préréglage chargé après un changement d’onglet', async () => {
    listTimers.mockResolvedValue([preset()])
    const view = render(<TimerProvider><MinuteursScreen /></TimerProvider>)
    expect(await screen.findByText('Prédication')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Charger Prédication' }))
    expect(screen.getByText('Chargé')).toBeInTheDocument()
    view.rerender(<TimerProvider><div>Autre onglet</div></TimerProvider>)
    view.rerender(<TimerProvider><MinuteursScreen /></TimerProvider>)
    expect(await screen.findByText('Chargé')).toBeInTheDocument()
  })

  it('pousse vers l’écran pasteur des libellés dans la langue de l’interface', () => {
    render(<LangContext.Provider value="en"><TimerProvider><MinuteursScreen /></TimerProvider></LangContext.Provider>)
    fireEvent.click(screen.getByRole('button', { name: 'Show (pastor)' }))
    expect(setTimer).toHaveBeenLastCalledWith({ text: '10:00', label: 'Sermon', alert: undefined, progress: 0 })
    fireEvent.click(screen.getByRole('button', { name: 'Stopwatch' }))
    // Chronomètre : pas de durée, donc pas de barre de progression.
    expect(setTimer).toHaveBeenLastCalledWith({ text: '00:00', label: 'Stopwatch', alert: undefined })
  })
})
