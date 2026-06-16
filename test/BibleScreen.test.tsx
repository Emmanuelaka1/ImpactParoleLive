// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { AppSettingsView, VerseResult } from '@shared/types'

vi.mock('@/lib/api', () => ({
  api: {
    bible: {
      versions: vi.fn(),
      searchReference: vi.fn(),
      search: vi.fn(),
      compare: vi.fn()
    },
    deroule: {
      current: vi.fn()
    },
    settings: {
      get: vi.fn()
    }
  }
}))

import { api } from '@/lib/api'
import BibleScreen from '@/operator/screens/BibleScreen'
import type { Stage } from '@/operator/stage'

const versions = [
  { id: 2, code: 'DRB', name: 'Darby', language: 'fr' },
  { id: 1, code: 'LSG', name: 'Louis Segond 1910', language: 'fr' }
]
const bibleVersions = api.bible.versions as ReturnType<typeof vi.fn>
const bibleSearchReference = api.bible.searchReference as ReturnType<typeof vi.fn>
const bibleSearch = api.bible.search as ReturnType<typeof vi.fn>
const bibleCompare = api.bible.compare as ReturnType<typeof vi.fn>
const derouleCurrent = api.deroule.current as ReturnType<typeof vi.fn>
const settingsGet = api.settings.get as ReturnType<typeof vi.fn>
const settings: AppSettingsView = {
  appLanguage: 'fr',
  bibleLanguage: 'fr',
  defaultVersion: 'LSG',
  theme: 'Studio',
  projectionScreen: '',
  returnScreen: null,
  mediaFolder: '',
  defaultProjectionBackgroundId: null,
  defaultProjectionScrim: 0.45,
  defaultReturnBackgroundId: null,
  defaultReturnScrim: 0.45
}

const fakeStage = (): Stage => ({ preview: vi.fn(), go: vi.fn(), loadForEdit: vi.fn() })
const verse = (text: string): VerseResult => ({
  reference: 'Jean 14:6',
  versionCode: 'LSG',
  text,
  book: 'Jean',
  chapter: 14,
  verse: 6,
  score: 90
})

const flush = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}
const searchInput = (): HTMLElement => screen.queryByRole('textbox') ?? screen.getByRole('combobox')

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  bibleVersions.mockResolvedValue(versions)
  bibleSearchReference.mockResolvedValue([])
  bibleSearch.mockResolvedValue([])
  bibleCompare.mockResolvedValue([])
  derouleCurrent.mockResolvedValue([])
  settingsGet.mockResolvedValue(settings)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('BibleScreen — recherche mots-clés', () => {
  it('utilise LSG comme version biblique par défaut', async () => {
    const { container } = render(<BibleScreen stage={fakeStage()} />)
    await flush()

    const chips = [...container.querySelectorAll('.bible-head .chips .cp')].map((b) => b.textContent?.trim())
    expect(chips).toEqual(['LSG', 'DRB'])
    act(() => vi.advanceTimersByTime(200))
    expect(bibleSearchReference).toHaveBeenCalledWith('Jean 3:16', 1)
    expect(bibleSearch).not.toHaveBeenCalled()
  })

  it("ne lance pas les mots-clés dans le mode référence par défaut", async () => {
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    vi.clearAllTimers()
    bibleSearch.mockClear()
    bibleSearchReference.mockClear()

    fireEvent.change(searchInput(), { target: { value: 'Jésus chemin vérité vie' } })

    act(() => vi.advanceTimersByTime(500))
    expect(bibleSearchReference).not.toHaveBeenCalled()
    expect(bibleSearch).not.toHaveBeenCalled()
    expect(screen.getByText(/mode référence/i)).toBeInTheDocument()
  })

  it("attend l'activation du mode mots-clés et au moins 7 mots", async () => {
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    vi.clearAllTimers()
    bibleSearch.mockClear()
    bibleSearchReference.mockClear()

    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    fireEvent.change(searchInput(), { target: { value: 'Jésus chemin vérité vie amour grâce' } })

    act(() => vi.advanceTimersByTime(500))
    expect(bibleSearch).not.toHaveBeenCalled()
    expect(screen.getByText(/6\/7/i)).toBeInTheDocument()

    fireEvent.change(searchInput(), { target: { value: 'Jésus chemin vérité vie amour grâce paix' } })
    act(() => vi.advanceTimersByTime(500))
    expect(bibleSearch).toHaveBeenCalledWith('Jésus chemin vérité vie amour grâce paix', 1)
    expect(bibleSearchReference).not.toHaveBeenCalled()
  })

  it('ignore les anciens résultats quand une nouvelle recherche est lancée', async () => {
    const pending = new Map<string, (r: VerseResult[]) => void>()
    bibleSearch.mockImplementation((q: string) => new Promise<VerseResult[]>((resolve) => pending.set(q, resolve)))
    render(<BibleScreen stage={fakeStage()} />)
    await flush()
    vi.clearAllTimers()
    bibleSearch.mockClear()
    bibleSearchReference.mockClear()

    const input = searchInput()
    fireEvent.click(screen.getByRole('button', { name: /mots-clés/i }))
    fireEvent.change(input, { target: { value: 'Jésus chemin vérité vie nul vient père' } })
    act(() => vi.advanceTimersByTime(500))
    expect(bibleSearch).toHaveBeenCalledWith('Jésus chemin vérité vie nul vient père', 1)

    fireEvent.change(input, { target: { value: 'amour patient bonté joie paix foi espérance' } })
    act(() => vi.advanceTimersByTime(500))
    expect(bibleSearch).toHaveBeenCalledWith('amour patient bonté joie paix foi espérance', 1)

    await act(async () => {
      pending.get('amour patient bonté joie paix foi espérance')?.([verse('Amour patient')])
      await Promise.resolve()
    })
    expect(screen.getByText('Amour patient')).toBeInTheDocument()

    await act(async () => {
      pending.get('Jésus chemin vérité vie nul vient père')?.([verse('Ancien résultat Jésus')])
      await Promise.resolve()
    })
    expect(screen.queryByText('Ancien résultat Jésus')).not.toBeInTheDocument()
    expect(screen.getByText('Amour patient')).toBeInTheDocument()
  })
})
