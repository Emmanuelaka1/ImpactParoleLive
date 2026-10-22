// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import type { KeyboardEvent } from 'react'
import { tabFromKey, tabListKeyDown } from '@/lib/ariaTabs'

const TABS = ['suggestions', 'history', 'later'] as const

describe('navigation clavier des onglets', () => {
  it('suit les flèches en boucle ainsi que Début et Fin', () => {
    expect(tabFromKey('ArrowRight', TABS, 'suggestions')).toBe('history')
    expect(tabFromKey('ArrowRight', TABS, 'later')).toBe('suggestions')
    expect(tabFromKey('ArrowLeft', TABS, 'suggestions')).toBe('later')
    expect(tabFromKey('Home', TABS, 'later')).toBe('suggestions')
    expect(tabFromKey('End', TABS, 'suggestions')).toBe('later')
    expect(tabFromKey('Enter', TABS, 'suggestions')).toBeNull()
    expect(tabFromKey('ArrowRight', [], 'x')).toBeNull()
  })

  it('active l’onglet visé et lui donne le focus', () => {
    const target = document.createElement('button')
    target.id = 'tab-history'
    document.body.append(target)
    const select = vi.fn()
    const preventDefault = vi.fn()
    const onKeyDown = tabListKeyDown(TABS, 'suggestions', select, (tab) => `tab-${tab}`)
    onKeyDown({ key: 'ArrowRight', preventDefault } as unknown as KeyboardEvent<HTMLElement>)
    expect(select).toHaveBeenCalledWith('history')
    expect(preventDefault).toHaveBeenCalled()
    expect(document.activeElement).toBe(target)

    onKeyDown({ key: 'a', preventDefault } as unknown as KeyboardEvent<HTMLElement>)
    expect(select).toHaveBeenCalledOnce()
    target.remove()
  })
})
