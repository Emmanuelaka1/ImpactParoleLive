import { describe, expect, it } from 'vitest'
import { translate } from '@/lib/i18n'
import { errorDetail, PROMPT_TEMPLATES, styleLabel } from '@/operator/screens/images/helpers'
import { VISUAL_STYLES } from '@/lib/visuals'

describe('studio de visuels — logique pure', () => {
  it('retire l’enveloppe IPC d’Electron du détail d’erreur', () => {
    expect(errorDetail(new Error("Error invoking remote method 'ai:generate-images': Error: quota exhausted")))
      .toBe('quota exhausted')
    expect(errorDetail(new Error("Error invoking remote method 'ai:save': disque plein"))).toBe('disque plein')
    expect(errorDetail('refus brut')).toBe('refus brut')
  })

  it('borne le détail d’erreur à 2 000 caractères', () => {
    expect(errorDetail(new Error('x'.repeat(2_500)))).toHaveLength(2_000)
  })

  it('traduit un style connu et garde tel quel un style enregistré inconnu', () => {
    const en = (key: string): string => translate('en', key)
    expect(styleLabel(en, 'Sobre')).toBe(translate('en', 'visual.style.Sobre'))
    expect(styleLabel(en, 'Rétro')).toBe('Rétro')
  })

  it('ne propose que des modèles aux styles connus', () => {
    for (const template of PROMPT_TEMPLATES) expect(VISUAL_STYLES).toContain(template.style)
  })
})
