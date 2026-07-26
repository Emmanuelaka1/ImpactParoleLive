// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { isTextEntryEvent } from '../src/renderer/src/operator/App'

describe('raccourcis clavier globaux', () => {
  it.each(['input', 'textarea', 'select'])('laisse la saisie atteindre un élément %s', (tag) => {
    const element = document.createElement(tag)
    document.body.append(element)
    let detected = false
    element.addEventListener('keydown', (event) => { detected = isTextEntryEvent(event) })

    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true, composed: true }))

    expect(detected).toBe(true)
    element.remove()
  })

  it('laisse également la saisie atteindre un éditeur contenteditable', () => {
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    document.body.append(editor)
    let detected = false
    editor.addEventListener('keydown', (event) => { detected = isTextEntryEvent(event) })

    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true, composed: true }))

    expect(detected).toBe(true)
    editor.remove()
  })
})
