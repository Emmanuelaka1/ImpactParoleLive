// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReferenceStyle } from '@shared/types'
import { DEFAULT_REFERENCE_STYLE, REFERENCE_PRESETS, REFERENCE_PRESET_BACKGROUND } from '@shared/referenceStyle'
import { VerseReference } from '@/components/VerseReference'

describe('VerseReference', () => {
  it.each([
    ['Matthieu 13:13-14', 'Matthieu', '13:13-14'],
    ['1 Samuel 17:4', '1 Samuel', '17:4'],
    ['Cantique des cantiques 2:1-3', 'Cantique des cantiques', '2:1-3'],
    ['Jean 3:16-4:2', 'Jean', '3:16-4:2'],
    ['Jean 3:16,18', 'Jean', '3:16,18'],
    ['Psaumes 119', 'Psaumes', '119']
  ])('préserve toute la référence « %s » en séparant livre et passage', (reference, book, passage) => {
    const { container } = render(<VerseReference className="pref" reference={`${reference} · S21 · 1/2`} />)
    expect(container.querySelector('.verse-ref-label')?.textContent).toBe(reference)
    expect(container.querySelector('.verse-ref-book')?.textContent).toBe(book)
    expect(container.querySelector('.verse-ref-passage')?.textContent).toBe(passage)
    expect(container.querySelector('.verse-ref-version')).toHaveTextContent('S21')
  })

  it('conserve une référence non reconnue sans inventer de livre ni de version', () => {
    const { container } = render(<VerseReference className="pref" reference="Référence personnalisée" />)
    expect(container.querySelector('.verse-ref-label')).toHaveTextContent('Référence personnalisée')
    expect(container.querySelector('.verse-ref-book')).toBeNull()
    expect(container.querySelector('.verse-ref-version')).toBeNull()
  })

  it('porte le style par défaut quand aucun n’est fourni : badge en haut à gauche, couleurs et casse du thème', () => {
    const { container } = render(<VerseReference className="pref" reference="Exode 4:30 · LSG" />)
    const root = container.querySelector('.pref.verse-ref')
    expect(root).toHaveAttribute('data-ref-style', 'badge')
    expect(root).toHaveAttribute('data-ref-position', 'top-left')
    expect(root).toHaveAttribute('data-ref-size', 'medium')
    expect(root).toHaveAttribute('data-ref-version', 'badge')
    expect(root).toHaveAttribute('data-ref-transform', 'theme')
    expect(root).toHaveAttribute('data-ref-colors', 'theme')
    expect((root as HTMLElement).style.getPropertyValue('--ref-bg-alpha')).toBe('0.92')
    expect((root as HTMLElement).style.getPropertyValue('--ref-custom-accent')).toBe('')
  })

  it.each(REFERENCE_PRESETS)('pose les attributs du style « %s » et la position réellement appliquée', (preset) => {
    const style: ReferenceStyle = { preset, position: 'top-right', size: 'large', version: 'text', transform: 'uppercase', colors: 'theme' }
    const { container } = render(<VerseReference className="pref" reference="Exode 4:30 · LSG" referenceStyle={style} />)
    const root = container.querySelector('.verse-ref')
    expect(root).toHaveAttribute('data-ref-style', preset)
    expect(root).toHaveAttribute('data-ref-position', preset === 'bandeau' ? 'bottom-center' : preset === 'classique' ? 'below-text' : 'top-right')
    expect(root).toHaveAttribute('data-ref-size', 'large')
    expect(root).toHaveAttribute('data-ref-version', 'text')
    expect(root).toHaveAttribute('data-ref-transform', 'uppercase')
    expect((root as HTMLElement).style.getPropertyValue('--ref-bg-alpha')).toBe(String(REFERENCE_PRESET_BACKGROUND[preset]))
    expect(screen.getByLabelText('Version LSG')).toHaveTextContent('LSG')
  })

  it('masque la version, applique l’accent personnalisé et l’opacité réglée', () => {
    const style: ReferenceStyle = { ...DEFAULT_REFERENCE_STYLE, version: 'hidden', colors: 'custom', accent: '#e8607a', background: 0.35 }
    const { container } = render(<VerseReference className="mref" reference="1 Thessaloniciens 4:13-18 · NEG79" referenceStyle={style} />)
    const root = container.querySelector('.mref.verse-ref') as HTMLElement
    expect(root).toHaveAttribute('data-ref-colors', 'custom')
    expect(root.style.getPropertyValue('--ref-custom-accent')).toBe('#e8607a')
    expect(root.style.getPropertyValue('--ref-bg-alpha')).toBe('0.35')
    expect(container.querySelector('.verse-ref-book')).toHaveTextContent('1 Thessaloniciens')
    expect(container.querySelector('.verse-ref-passage')).toHaveTextContent('4:13-18')
    expect(container.querySelector('.verse-ref-version')).toBeNull()
  })

  it('garde les couleurs du thème quand l’accent personnalisé manque', () => {
    const style: ReferenceStyle = { ...DEFAULT_REFERENCE_STYLE, colors: 'custom' }
    const { container } = render(<VerseReference className="pref" reference="Exode 4:30" referenceStyle={style} />)
    expect(container.querySelector('.verse-ref')).toHaveAttribute('data-ref-colors', 'theme')
  })
})
