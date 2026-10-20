// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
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
})
