import { useLayoutEffect, useRef } from 'react'

interface OutputTextFitOptions {
  enabled: boolean
  content: unknown
  layout?: unknown
  /** Omit to keep the stylesheet's preferred size (not the last fitted size). */
  maxFontSize?: number
  minFontSize?: number
}

/**
 * Fits readable output inside its actual layout slot. The fixed title keeps its
 * own size; the return screen's grid has already reserved its clock/timer row.
 */
export function useOutputTextFit({
  enabled, content, layout, maxFontSize, minFontSize = 18
}: OutputTextFitOptions) {
  const frameRef = useRef<HTMLDivElement | null>(null)
  const textRef = useRef<HTMLDivElement | null>(null)
  const titleRef = useRef<HTMLDivElement | null>(null)

  useLayoutEffect(() => {
    const frame = frameRef.current
    const text = textRef.current
    if (!enabled || !frame || !text) return
    const title = titleRef.current
    let active = true
    let scheduled: number | undefined
    const pixels = (value: string): number => Number.parseFloat(value) || 0

    const fit = (): void => {
      if (!active) return
      const frameStyle = getComputedStyle(frame)
      const titleStyle = title ? getComputedStyle(title) : null
      const width = frame.clientWidth - pixels(frameStyle.paddingLeft) - pixels(frameStyle.paddingRight)
      const height = frame.clientHeight - pixels(frameStyle.paddingTop) - pixels(frameStyle.paddingBottom)
        - (title ? title.getBoundingClientRect().height : 0)
        - (titleStyle ? pixels(titleStyle.marginTop) + pixels(titleStyle.marginBottom) : 0)
      // Hidden/unmounted outputs have no useful geometry yet; ResizeObserver
      // will run again once the window has been laid out.
      if (width <= 0 || height <= 0) return
      text.style.fontSize = ''
      const preferred = maxFontSize ?? (pixels(getComputedStyle(text).fontSize) || 60)
      const fits = (): boolean => text.scrollWidth <= width + 1 && text.scrollHeight <= height + 1
      text.style.fontSize = `${preferred}px`
      if (fits()) return
      let low = Math.min(minFontSize, preferred)
      let high = Math.ceil(preferred) - 1
      let best = low
      while (low <= high) {
        const size = Math.floor((low + high) / 2)
        text.style.fontSize = `${size}px`
        if (fits()) {
          best = size
          low = size + 1
        } else high = size - 1
      }
      text.style.fontSize = `${best}px`
    }
    const schedule = (): void => {
      if (!active || scheduled !== undefined) return
      scheduled = requestAnimationFrame(() => {
        scheduled = undefined
        fit()
      })
    }

    fit()
    window.addEventListener('resize', schedule)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    observer?.observe(frame)
    if (title) observer?.observe(title)
    // A theme may change an already installed font without a font-loading event.
    const themeObserver = new MutationObserver(schedule)
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme'] })
    const fonts = document.fonts
    fonts?.addEventListener('loadingdone', schedule)
    void fonts?.ready.then(schedule)
    return () => {
      active = false
      window.removeEventListener('resize', schedule)
      observer?.disconnect()
      themeObserver.disconnect()
      fonts?.removeEventListener('loadingdone', schedule)
      if (scheduled !== undefined) cancelAnimationFrame(scheduled)
    }
  }, [enabled, content, layout, maxFontSize, minFontSize])

  return { frameRef, textRef, titleRef }
}
