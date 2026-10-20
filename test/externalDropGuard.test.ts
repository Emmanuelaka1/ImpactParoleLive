// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { installExternalDropGuard } from '../src/renderer/src/lib/externalDropGuard'

type FakeDragEvent = Event & { dataTransfer: { types: string[]; dropEffect: string } }

// jsdom n'implémente ni DragEvent ni DataTransfer : un Event annulable suffit au garde.
function dragEvent(type: 'dragover' | 'drop', types: string[]): FakeDragEvent {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', { value: { types, dropEffect: 'copy' } })
  return event as FakeDragEvent
}

describe('garde de dépôt de fichiers externes', () => {
  let uninstall: () => void = () => {}
  afterEach(() => {
    uninstall()
    document.body.innerHTML = ''
  })

  it('refuses an Explorer file dropped outside the internal zones, so the console never navigates away', () => {
    uninstall = installExternalDropGuard(window)
    const over = dragEvent('dragover', ['Files'])
    document.body.dispatchEvent(over)
    expect(over.defaultPrevented).toBe(true)
    expect(over.dataTransfer.dropEffect).toBe('none')
    const drop = dragEvent('drop', ['Files'])
    document.body.dispatchEvent(drop)
    expect(drop.defaultPrevented).toBe(true)
  })

  it('leaves internal drags and the zones that accept a drop untouched', () => {
    uninstall = installExternalDropGuard(window)
    const internal = dragEvent('dragover', ['text/plain'])
    document.body.dispatchEvent(internal)
    expect(internal.defaultPrevented).toBe(false)

    const zone = document.createElement('div')
    zone.addEventListener('dragover', (event: Event) => {
      event.preventDefault()
      ;(event as FakeDragEvent).dataTransfer.dropEffect = 'move'
    })
    document.body.append(zone)
    const accepted = dragEvent('dragover', ['Files'])
    zone.dispatchEvent(accepted)
    expect(accepted.dataTransfer.dropEffect).toBe('move')
  })

  it('stops guarding once uninstalled', () => {
    installExternalDropGuard(window)()
    const over = dragEvent('dragover', ['Files'])
    document.body.dispatchEvent(over)
    expect(over.defaultPrevented).toBe(false)
  })
})
