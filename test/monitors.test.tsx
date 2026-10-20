// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { publishReturnTimer } from '@/lib/returnbus'
import { ProjectionMonitorFrame, ReturnPreview, SlideBox, slideContent } from '@/operator/monitors'

afterEach(() => { act(() => publishReturnTimer(null)) })

describe('moniteurs de la régie', () => {
  it('lit le décompteur pasteur sur le bus et revient à l’horloge quand il s’arrête', () => {
    const { container } = render(<ReturnPreview content={{ ref: 'Jean 3:16', text: 'Car Dieu a tant aimé' }} />)
    expect(container.querySelector('.rprev-clock')).not.toHaveClass('rprev-clock-timer')
    act(() => publishReturnTimer({ text: '04:59', label: 'Prédication', alert: 'warn' }))
    expect(container.querySelector('.rprev-clock-timer')).toHaveClass('warn')
    expect(container.querySelector('.rprev-timer-l')).toHaveTextContent('Prédication')
    expect(container.querySelector('.rprev-timer-v')).toHaveTextContent('04:59')
    act(() => publishReturnTimer(null))
    expect(container.querySelector('.rprev-clock-timer')).toBeNull()
    expect(container.querySelector('.rprev-text')).toHaveTextContent('Car Dieu a tant aimé')
  })

  it('rend fond, voile et versets avec emphase dans le cadre assemblée', () => {
    const { container } = render(
      <ProjectionMonitorFrame background={{ src: 'media://fond', mediaType: 'image', scrim: 0.4 }}>
        <SlideBox slide={{ title: 'Jean 3:16-17', text: 'A B', verses: [{ n: 16, text: 'Car Dieu' }, { n: 17, text: 'En effet' }] }} emphasis={new Set(['17:0'])} />
      </ProjectionMonitorFrame>
    )
    expect(container.querySelector('img.slidebox-bg')).toHaveAttribute('src', 'media://fond')
    expect(container.querySelector('.slidebox-scrim')).toHaveStyle({ opacity: '0.4' })
    expect([...container.querySelectorAll('.vbadge')].map((el) => el.textContent)).toEqual(['16', '17'])
    expect(container.querySelector('.hl')).toHaveTextContent('En')
  })

  it('n’envoie aucun texte au pasteur pour un média', () => {
    expect(slideContent({ title: 'Vidéo · Fonds', text: 'Boucle', media: { src: 'media://v', type: 'video' } })).toBeNull()
    expect(slideContent({ title: 'Annonce', text: 'Bienvenue' })).toEqual({ ref: 'Annonce', text: 'Bienvenue', verses: undefined, emphasis: undefined, emphasisColor: undefined })
  })
})
