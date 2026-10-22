// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { LangContext } from '@/lib/i18n'
import { PerPageSelect } from '@/operator/PerPageSelect'

describe('PerPageSelect', () => {
  it('propose « Auto » puis 1 à 6 versets par page et rend un nombre ou « auto »', () => {
    const onChange = vi.fn()
    render(<label>Versets <PerPageSelect id="pp" className="fselect mini" value={3} onChange={onChange} /></label>)
    const select = screen.getByRole('combobox', { name: 'Versets par page' })
    expect(select).toHaveAttribute('id', 'pp')
    expect(select).toHaveClass('fselect', 'mini')
    expect(select).toHaveValue('3')
    expect([...select.querySelectorAll('option')].map((o) => o.textContent))
      .toEqual(['Auto', '1/page', '2/page', '3/page', '4/page', '5/page', '6/page'])

    fireEvent.change(select, { target: { value: '5' } })
    expect(onChange).toHaveBeenLastCalledWith(5)
    fireEvent.change(select, { target: { value: 'auto' } })
    expect(onChange).toHaveBeenLastCalledWith('auto')
  })

  it('suit la langue de l’interface', () => {
    render(<LangContext.Provider value="en"><PerPageSelect value="auto" onChange={() => {}} /></LangContext.Provider>)
    expect(screen.getByRole('combobox', { name: 'Verses per page' })).toHaveValue('auto')
  })
})
