import { afterEach, describe, expect, it, vi } from 'vitest'
import { rendererContentSecurityPolicy } from '../electron.vite.config'

const directive = (policy: string, name: string): string[] =>
  policy.split(';').map((entry) => entry.trim().split(/\s+/)).find(([key]) => key === name)?.slice(1) ?? []

describe('Content-Security-Policy du renderer (injectée au build)', () => {
  // Sans argument, la politique lit OPENAI_BASE_URL : la variable du poste ne doit pas fausser le test.
  afterEach(() => { vi.unstubAllEnvs() })

  it('allows only bundled scripts and the resources the pages really load', () => {
    vi.stubEnv('OPENAI_BASE_URL', '')
    const policy = rendererContentSecurityPolicy()
    expect(directive(policy, 'script-src')).toEqual(["'self'"])
    expect(directive(policy, 'object-src')).toEqual(["'none'"])
    expect(directive(policy, 'base-uri')).toEqual(["'none'"])
    // media:// (fichiers, vignettes, TTS), data: (SVG/PNG, QR), blob: (captation).
    expect(directive(policy, 'img-src')).toEqual(expect.arrayContaining(['data:', 'blob:', 'media:']))
    expect(directive(policy, 'media-src')).toEqual(expect.arrayContaining(['blob:', 'media:']))
    expect(directive(policy, 'font-src')).toEqual(["'self'", 'data:'])
    expect(directive(policy, 'connect-src')).toEqual(["'self'", 'media:', 'https://api.openai.com'])
  })

  it('derives the OpenAI origin from OPENAI_BASE_URL and ignores an invalid value', () => {
    vi.stubEnv('OPENAI_BASE_URL', 'https://proxy.example.org/openai/v1')
    expect(directive(rendererContentSecurityPolicy(), 'connect-src')).toEqual(["'self'", 'media:', 'https://proxy.example.org'])
    expect(directive(rendererContentSecurityPolicy('http://localhost:4000/v1/'), 'connect-src'))
      .toEqual(["'self'", 'media:', 'http://localhost:4000'])
    expect(directive(rendererContentSecurityPolicy('pas une url'), 'connect-src'))
      .toEqual(["'self'", 'media:', 'https://api.openai.com'])
  })
})
