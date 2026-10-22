// @vitest-environment jsdom
import { createElement } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NAV_WIDTH_COLLAPSED, navGridColumns, useNavLayout } from '@/operator/useNavLayout'

let renders = 0
/** Coquille réduite : la grille `.op` et la poignée, branchées comme dans App. */
function Shell(): JSX.Element {
  renders++
  const nav = useNavLayout()
  return createElement('div', {
    className: `op${nav.navCollapsed ? ' nav-collapsed' : ''}`,
    style: { gridTemplateColumns: navGridColumns(nav.displayedNavWidth) }
  }, createElement('button', {
    type: 'button',
    role: 'separator',
    'aria-label': 'Redimensionner le menu',
    'aria-valuenow': nav.navWidth,
    onPointerDown: nav.startNavResize
  }))
}

const grid = (): HTMLElement => document.querySelector('.op') as HTMLElement
const handle = (): HTMLElement => screen.getByRole('separator', { name: 'Redimensionner le menu' })
const move = (clientX: number): void => { window.dispatchEvent(new MouseEvent('pointermove', { clientX })) }

describe('glisser du bord du menu', () => {
  let setItem: ReturnType<typeof vi.fn>
  beforeEach(() => {
    renders = 0
    setItem = vi.fn()
    vi.stubGlobal('localStorage', { getItem: vi.fn().mockReturnValue(null), setItem })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('déplace la grille sans rendu React pendant le geste, puis enregistre la largeur au relâchement', () => {
    render(createElement(Shell))
    expect(grid().style.gridTemplateColumns).toBe('236px minmax(0, 1fr)')
    fireEvent.pointerDown(handle())
    const before = renders

    // 40 pas, chacun dans sa propre image (act distinct), tous au-dessus du seuil de repli : la grille
    // suit le pointeur sans mise à jour d'état React ni écriture du stockage.
    for (let i = 1; i <= 40; i++) {
      act(() => { move(236 + i * 3) })
      expect(grid().style.gridTemplateColumns).toBe(`${236 + i * 3}px minmax(0, 1fr)`)
    }
    expect(renders - before).toBeLessThanOrEqual(1)
    expect(grid().style.gridTemplateColumns).toBe('356px minmax(0, 1fr)')
    expect(handle()).toHaveAttribute('aria-valuenow', '356')
    expect(setItem).not.toHaveBeenCalled()

    act(() => { window.dispatchEvent(new MouseEvent('pointerup')) })
    expect(setItem).toHaveBeenCalledWith('ipl.nav.width', '356')
    expect(setItem).toHaveBeenCalledWith('ipl.nav.collapsed', '0')
    // L'état React reprend la largeur finale : le rendu suivant garde la même grille.
    expect(grid().style.gridTemplateColumns).toBe('356px minmax(0, 1fr)')
    expect(handle()).toHaveAttribute('aria-valuenow', '356')
    expect(document.body).not.toHaveClass('resizing-nav')

    // Les mouvements après le relâchement n'ont plus d'effet.
    act(() => { move(200) })
    expect(grid().style.gridTemplateColumns).toBe('356px minmax(0, 1fr)')
  })

  it('replie puis déplie le menu au passage du seuil, sans perdre la largeur dépliée', () => {
    render(createElement(Shell))
    fireEvent.pointerDown(handle())
    act(() => { move(300) })
    const before = renders
    act(() => { move(90) })
    // Un rendu au passage du seuil : la classe change, avec la largeur dépliée à jour.
    expect(renders - before).toBe(1)
    expect(grid()).toHaveClass('nav-collapsed')
    expect(grid().style.gridTemplateColumns).toBe(`${NAV_WIDTH_COLLAPSED}px minmax(0, 1fr)`)
    expect(handle()).toHaveAttribute('aria-valuenow', '300')
    act(() => { window.dispatchEvent(new MouseEvent('pointerup')) })
    expect(setItem).toHaveBeenCalledWith('ipl.nav.collapsed', '1')
    expect(setItem).not.toHaveBeenCalledWith('ipl.nav.width', expect.anything())
    expect(grid()).toHaveClass('nav-collapsed')

    // Nouveau geste depuis l'état replié : le menu se déplie à la largeur du pointeur (au moins le minimum).
    setItem.mockClear()
    fireEvent.pointerDown(handle())
    act(() => { move(150) })
    expect(grid()).not.toHaveClass('nav-collapsed')
    expect(grid().style.gridTemplateColumns).toBe('188px minmax(0, 1fr)')
    act(() => { window.dispatchEvent(new MouseEvent('pointercancel')) })
    expect(setItem).toHaveBeenCalledWith('ipl.nav.collapsed', '0')
    expect(setItem).toHaveBeenCalledWith('ipl.nav.width', '188')
    expect(handle()).toHaveAttribute('aria-valuenow', '188')
  })
})
