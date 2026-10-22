// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import type { ProjectedChurchBrand, ProjectionBackground, ProjectionPayload, ReferenceStyle, ReturnTimer, TimerDisplayStyle } from '@shared/types'
import { DEFAULT_TIMER_STYLE } from '@shared/timerStyle'
import { DEFAULT_MONTH_THEME } from '@shared/churchBrand'

const h = vi.hoisted(() => ({
  projectionUpdate: null as ((p: ProjectionPayload) => void) | null,
  returnContent: null as ((p: ProjectionPayload | null) => void) | null,
  returnTimer: null as ((t: ReturnTimer) => void) | null,
  returnBackground: null as ((b: ProjectionBackground) => void) | null,
  referenceStyle: null as ((style: ReferenceStyle) => void) | null,
  timerStyle: null as ((style: TimerDisplayStyle) => void) | null,
  churchBrand: null as ((brand: ProjectedChurchBrand) => void) | null
}))

vi.mock('@/lib/api', () => ({
  api: {
    projection: {
      onUpdate: (cb: (p: ProjectionPayload) => void) => { h.projectionUpdate = cb; return () => {} },
      onTheme: () => () => {},
      onReferenceStyle: (cb: (style: ReferenceStyle) => void) => { h.referenceStyle = cb; return () => {} },
      onTimerStyle: (cb: (style: TimerDisplayStyle) => void) => { h.timerStyle = cb; return () => {} },
      onChurchBrand: (cb: (brand: ProjectedChurchBrand) => void) => { h.churchBrand = cb; return () => {} }
    },
    returnScreen: {
      onContent: (cb: (p: ProjectionPayload | null) => void) => { h.returnContent = cb; return () => {} },
      onTimer: (cb: (t: ReturnTimer) => void) => { h.returnTimer = cb; return () => {} },
      onBackground: (cb: (b: ProjectionBackground) => void) => { h.returnBackground = cb; return () => {} }
    },
    media: { list: async () => [] },
    settings: {
      get: async () => ({
        appLanguage: 'fr',
        bibleLanguage: 'fr',
        defaultVersion: 'LSG',
        theme: 'Studio',
        projectionScreen: 'Moniteur 2',
        returnScreen: null,
        mediaFolder: '',
        defaultProjectionBackgroundId: null,
        defaultProjectionScrim: 0.45,
        defaultReturnBackgroundId: null,
        defaultReturnScrim: 0.45,
        verseLineBreak: false
      })
    }
  }
}))

import ReturnView from '@/return/ReturnView'

describe('ReturnView', () => {
  it('n’affiche jamais l’identité de l’église, même relayée par la régie', () => {
    const { container } = render(<ReturnView />)
    act(() => {
      h.churchBrand?.({ name: 'Église de la Grâce', logoMediaId: 6, logoSrc: 'media://m/6', display: 'both', position: 'top-left', size: 'large', showOnHome: true, monthTheme: DEFAULT_MONTH_THEME })
      h.projectionUpdate?.({ kind: 'verse', text: 'Car Dieu a tant aimé le monde', reference: 'Jean 3:16' })
    })
    expect(container.querySelector('.church-brand')).toBeNull()
    expect(container).not.toHaveTextContent('Église de la Grâce')
  })

  it('n’affiche pas de message d’attente quand aucun contenu pasteur n’est actif', () => {
    const { container } = render(<ReturnView />)
    expect(container.querySelector('.ridle')).toBeNull()
    expect(container.textContent).not.toContain('En attente')
  })

  it('affiche les passages multi-versets avec les memes badges que la projection', () => {
    const { container } = render(<ReturnView />)

    act(() => {
      h.projectionUpdate?.({
        kind: 'verse',
        text: 'AB',
        reference: 'Jean 3:12-13 · LSG · 2/4',
        verseLineBreak: true,
        verses: [
          { n: 12, text: 'Si vous ne croyez pas' },
          { n: 13, text: "Personne n'est monte au ciel" }
        ]
      })
    })

    expect(container.querySelector('.rscreen.verse-lines')).not.toBeNull()
    expect(container.querySelectorAll('.rscreen .vrow')).toHaveLength(2)
    expect([...container.querySelectorAll('.rscreen .vbadge')].map((el) => el.textContent)).toEqual(['12', '13'])
    expect(container.querySelector('.rscreen .verse-ref-label')?.textContent).toBe('Jean 3:12-13')
    expect(container.querySelector('.rscreen .verse-ref-version')).toHaveTextContent('LSG')
    expect(container.querySelector('.rscreen .rref')).not.toHaveTextContent('2/4')
    expect(container.querySelector('.rscreen .vlines')?.textContent).toContain('Si vous ne croyez pas')
    expect(container.querySelector('.rscreen .vlines')?.textContent).toContain("Personne n'est monte au ciel")
  })

  it('garde la référence dans l’en-tête mais adopte le style, la taille, la version et la casse de la salle', () => {
    const { container } = render(<ReturnView />)
    act(() => { h.projectionUpdate?.({ kind: 'verse', text: 'Aaron rapporta', reference: 'Exode 4:30 · LSG' }) })
    const reference = (): Element | null => container.querySelector('.rheader > .rref.verse-ref')
    expect(reference()).toHaveAttribute('data-ref-style', 'badge')
    act(() => { h.referenceStyle?.({ preset: 'classique', position: 'top-right', size: 'small', version: 'text', transform: 'none', colors: 'theme' }) })
    expect(reference()).toHaveAttribute('data-ref-style', 'classique')
    expect(reference()).toHaveAttribute('data-ref-size', 'small')
    expect(reference()).toHaveAttribute('data-ref-version', 'text')
    expect(reference()).toHaveAttribute('data-ref-transform', 'none')
    expect(container.querySelector('.verse-ref-version')).toHaveTextContent('LSG')
    // Toujours dans l'en-tête, à côté de l'horloge : la position ne concerne que la salle.
    expect(container.querySelector('.rmain .verse-ref')).toBeNull()
    expect(container.querySelector('.rheader > .rclock')).not.toBeNull()
  })

  it('applique à chaud les styles de l’horloge et du minuteur relayés par la régie', () => {
    const { container } = render(<ReturnView />)
    const clock = (): Element | null => container.querySelector('.rheader > .rclock.td')
    // Par défaut : le panneau actuel, heure sur 24 h avec les secondes.
    expect(clock()).toHaveAttribute('data-td-kind', 'clock')
    expect(clock()).toHaveAttribute('data-td-style', 'panneau')
    expect(clock()?.querySelector('.td-value')?.textContent).toMatch(/^\d{2}:\d{2}:\d{2}$/)
    act(() => { h.timerStyle?.({ ...DEFAULT_TIMER_STYLE, clock: { preset: 'segments', format: 'hh:mm', hour12: true, size: 'large', colors: 'custom', accent: '#e8607a' } }) })
    expect(clock()).toHaveAttribute('data-td-style', 'segments')
    expect(clock()).toHaveAttribute('data-td-size', 'large')
    expect(clock()).toHaveAttribute('data-td-colors', 'custom')
    expect((clock() as HTMLElement).style.getPropertyValue('--td-custom-color')).toBe('#e8607a')
    expect(clock()?.querySelector('.td-value')?.textContent).toMatch(/^\d{1,2}:\d{2}$/)
    // AM/PM localisé, composé à part ; les « 8 » éteints de l'afficheur suivent le texte.
    expect(clock()?.querySelector('.td-period')?.textContent).toMatch(/^(AM|PM)$/)
    expect(clock()?.querySelector('.td-value')?.getAttribute('data-ghost')).toMatch(/^8{1,2}:88$/)

    act(() => { h.timerStyle?.({ ...DEFAULT_TIMER_STYLE, timer: { preset: 'neon', label: 'above', size: 'small', progress: true, colors: 'theme' } }) })
    act(() => { h.returnTimer?.({ text: '01:12', label: 'Prédication', alert: 'warn', progress: 0.88 }) })
    const timer = container.querySelector('.rheader > .rclock-timer.td') as HTMLElement
    expect(timer).toHaveAttribute('data-td-kind', 'timer')
    expect(timer).toHaveAttribute('data-td-style', 'neon')
    expect(timer).toHaveAttribute('data-td-label', 'above')
    expect(timer).toHaveAttribute('data-td-state', 'warn')
    expect(timer).toHaveClass('warn')
    expect(timer.style.getPropertyValue('--td-progress')).toBe('0.88')
    expect(timer.querySelector('.td-progress')).not.toBeNull()
    // L'état est écrit, pas seulement coloré.
    expect(timer.querySelector('.td-state')).toHaveTextContent('Seuil atteint')
    expect(timer.querySelector('.rtimer-l')).toHaveTextContent('Prédication')
    act(() => { h.returnTimer?.({ text: '-00:42', label: 'Prédication', alert: 'over', progress: 1 }) })
    expect(container.querySelector('.td-state')).toHaveTextContent('Temps dépassé')
    expect(container.querySelector('.rclock-timer')).toHaveAttribute('data-td-state', 'over')
  })

  it('garde l’accueil pasteur sans texte ni message d’attente', () => {
    const { container } = render(<ReturnView />)

    act(() => {
      h.returnContent?.({ kind: 'home' })
    })

    expect(container.querySelector('.ridle')).toBeNull()
    expect(container.textContent).not.toContain('En attente')
  })

  it('masque fond et décompteur en écran noir, puis retrouve leur état courant', () => {
    const { container } = render(<ReturnView />)
    act(() => {
      h.returnBackground?.({ src: 'media://pastor', mediaType: 'image', scrim: 0.4 })
      h.returnTimer?.({ text: '10:00', label: 'Prédication' })
      h.returnContent?.({ kind: 'black' })
    })
    expect(container.querySelector('.rscreen.black')).toHaveStyle({ background: '#000' })
    expect(container.querySelector('.rbg')).toBeNull()
    expect(container.querySelector('.rclock')).toBeNull()
    act(() => {
      h.returnTimer?.({ text: '09:58', label: 'Prédication' })
      h.returnContent?.({ kind: 'text', text: 'Reprise' })
    })
    expect(container.querySelector('.rbg')).toHaveAttribute('src', 'media://pastor')
    expect(container.querySelector('.rtimer-v')).toHaveTextContent('09:58')
    expect(container.querySelector('.rtext')).toHaveTextContent('Reprise')
  })

  it('retrouve la page chant dédiée et son décompteur après un écran noir', () => {
    const { container } = render(<ReturnView />)
    act(() => {
      h.projectionUpdate?.({ kind: 'song', title: 'Chant assemblée', text: 'Première page' })
      h.returnContent?.({ kind: 'black' })
      h.returnTimer?.({ text: '04:30', label: 'Chant' })
    })
    expect(container.querySelector('.rtext')).toBeNull()
    act(() => {
      h.returnContent?.({
        kind: 'song', title: 'Chant pasteur · Strophe 2 · 2/3',
        text: 'Grâce et paix\nSur tous nos chemins\nNous marchons ensemble', emphasis: ['0:0']
      })
    })
    expect(container.querySelector('.rtext')?.textContent).toBe('Grâce et paix\nSur tous nos chemins\nNous marchons ensemble')
    expect(container.querySelector('.rtext .hl')).toHaveTextContent('Grâce')
    expect(container.querySelector('.rref')).toHaveTextContent('Chant pasteur · Strophe 2 · 2/3')
    expect(container.querySelector('.rtimer-v')).toHaveTextContent('04:30')
  })
})
