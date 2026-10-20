import { useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { readStored, writeStored } from '@/lib/safeStorage'

export const NAV_WIDTH_COLLAPSED = 68
export const NAV_WIDTH_DEFAULT = 236
export const NAV_WIDTH_EXPANDED_MIN = 188
export const NAV_WIDTH_MAX = 360
const NAV_COLLAPSE_AT = 110

function readStoredNavWidth(): number {
  const stored = readStored('ipl.nav.width')
  if (!stored) return NAV_WIDTH_DEFAULT
  const raw = Number(stored)
  return Number.isFinite(raw) ? Math.min(NAV_WIDTH_MAX, Math.max(NAV_WIDTH_EXPANDED_MIN, raw)) : NAV_WIDTH_DEFAULT
}

function readStoredNavCollapsed(): boolean {
  return readStored('ipl.nav.collapsed') === '1'
}

/** Menu latéral : largeur redimensionnable (pointeur, clavier, double-clic) et repli, mémorisés localement. */
export function useNavLayout(): {
  navCollapsed: boolean
  navWidth: number
  displayedNavWidth: number
  toggleNavCollapsed: () => void
  resetNavWidth: () => void
  resizeNavFromKeyboard: (e: ReactKeyboardEvent<HTMLButtonElement>) => void
  startNavResize: (e: ReactPointerEvent<HTMLButtonElement>) => void
} {
  const [navCollapsed, setNavCollapsed] = useState(readStoredNavCollapsed)
  const [navWidth, setNavWidth] = useState(readStoredNavWidth)
  const displayedNavWidth = navCollapsed ? NAV_WIDTH_COLLAPSED : navWidth

  const setNavCollapsedPersisted = (collapsed: boolean): void => {
    setNavCollapsed(collapsed)
    writeStored('ipl.nav.collapsed', collapsed ? '1' : '0')
  }

  const toggleNavCollapsed = (): void => {
    setNavCollapsedPersisted(!navCollapsed)
  }

  const resetNavWidth = (): void => {
    setNavCollapsedPersisted(false)
    setNavWidth(NAV_WIDTH_DEFAULT)
    writeStored('ipl.nav.width', String(NAV_WIDTH_DEFAULT))
  }

  const resizeNavFromKeyboard = (e: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    const step = e.shiftKey ? 24 : 8
    const next = e.key === 'Home'
      ? NAV_WIDTH_EXPANDED_MIN
      : e.key === 'End'
        ? NAV_WIDTH_MAX
        : Math.min(NAV_WIDTH_MAX, Math.max(NAV_WIDTH_EXPANDED_MIN, navWidth + (e.key === 'ArrowLeft' ? -step : step)))
    setNavCollapsedPersisted(false)
    setNavWidth(next)
    writeStored('ipl.nav.width', String(next))
  }

  const startNavResize = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    let lastWidth = displayedNavWidth
    let lastCollapsed = navCollapsed
    document.body.classList.add('resizing-nav')

    const onMove = (ev: PointerEvent): void => {
      const next = Math.min(NAV_WIDTH_MAX, Math.max(NAV_WIDTH_COLLAPSED, ev.clientX))
      lastWidth = next
      if (next <= NAV_COLLAPSE_AT) {
        lastCollapsed = true
        setNavCollapsed(true)
        return
      }
      lastCollapsed = false
      const expandedWidth = Math.max(NAV_WIDTH_EXPANDED_MIN, next)
      setNavCollapsed(false)
      setNavWidth(expandedWidth)
    }

    const onUp = (): void => {
      document.body.classList.remove('resizing-nav')
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      writeStored('ipl.nav.collapsed', lastCollapsed ? '1' : '0')
      if (!lastCollapsed) {
        const expandedWidth = Math.max(NAV_WIDTH_EXPANDED_MIN, Math.min(NAV_WIDTH_MAX, lastWidth))
        writeStored('ipl.nav.width', String(expandedWidth))
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  return { navCollapsed, navWidth, displayedNavWidth, toggleNavCollapsed, resetNavWidth, resizeNavFromKeyboard, startNavResize }
}
