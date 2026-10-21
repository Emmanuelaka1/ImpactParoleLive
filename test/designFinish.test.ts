import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DICT } from '@/lib/i18n'

// Finitions visuelles du lot design : libellés sans jargon et règles CSS que jsdom ne peut pas rendre.
const stylesheet = (name: string): string =>
  readFileSync(join(process.cwd(), 'src/renderer/src/styles', name), 'utf8').replace(/\r\n/g, '\n')
const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Déclarations de la première règle dont le sélecteur commence la ligne et vaut exactement `selector`. */
const rule = (css: string, selector: string): string => {
  const match = new RegExp(`(?:^|\\n)\\s*${escape(selector)} \\{([^}]*)\\}`).exec(css)
  if (!match) throw new Error(`Règle introuvable : ${selector}`)
  return match[1]
}

describe('libellés sans jargon technique', () => {
  it('nomme les fonctions comme l’opérateur les voit', () => {
    expect(DICT['audio.openaiMissing'].fr).toBe('Transcription cloud non configurée (clé OpenAI absente).')
    expect(DICT['audio.results']).toEqual({ fr: 'Analyse biblique', en: 'Bible analysis' })
    expect(DICT['tts.title']).toEqual({ fr: 'Synthèse vocale', en: 'Text to Speech' })
    expect(DICT['audio.micUnsupported'].fr).not.toMatch(/\bAPI\b/)
    expect(DICT['app.stopVideo'].fr).not.toMatch(/^Stop\b/)
  })

  it('n’affiche ni variable d’environnement brute en état, ni numéro de version interne', () => {
    for (const [key, value] of Object.entries(DICT)) {
      expect(value.fr, key).not.toMatch(/\bV\d\b/)
      expect(value.en, key).not.toMatch(/\bV\d\b/)
      // Les variables restent citées seulement dans les consignes de configuration (« Définis … »).
      if (/[A-Z]+_API_KEY/.test(value.fr)) expect(value.fr, key).toMatch(/^(Mode local : .*)?Définis /)
    }
  })
})

describe('feuilles de style des finitions', () => {
  const studio = stylesheet('studio.css')
  const operator = stylesheet('operatorDesign.css')

  it('centre les états vides des sources (Direct et Captation) à la taille des autres états vides', () => {
    const empty = rule(studio, '.share-source-empty')
    expect(empty).toMatch(/text-align: center/)
    expect(empty).toMatch(/font-size: var\(--fs-sm\)/)
    expect(stylesheet('creationMenus.css')).not.toMatch(/\.content-captation \.share-source-empty \{[^}]*font-size/)
  })

  it('pose le culte et sa date sur deux lignes tronquées proprement dans l’entête', () => {
    expect(rule(operator, '.op .top .day')).toMatch(/flex-direction: column/)
    const line = rule(operator, '.op .top .day > span:not(.sr-only)')
    expect(line).toMatch(/white-space: nowrap/)
    expect(line).toMatch(/text-overflow: ellipsis/)
  })

  it('tronque un culte au nom long au lieu de pousser les commandes sur le sélecteur de sorties', () => {
    // Sans containment, le nom du culte fixe le min-content de la colonne minmax(min-content, 1fr).
    expect(rule(operator, '.op .top .day')).toMatch(/contain: inline-size/)
    expect(rule(operator, '.op .top-id-copy')).toMatch(/flex: 1 1 auto/)
  })

  it('garde culte et date sur une ligne dans l’entête à deux rangées (sans le faire grandir)', () => {
    const compact = /@container operator-workspace \(max-width: 1120px\) \{([\s\S]*?)\n\}/.exec(operator)?.[1] ?? ''
    expect(compact).toMatch(/\.op \.top \.day \{ flex-direction: row;/)
    expect(compact).toMatch(/\.op \.top \.day > \.day-date \{ flex: none; \}/)
    // Séparateur décoratif, ignoré des lecteurs d'écran (la virgule sr-only reste lue).
    expect(compact).toMatch(/\.op \.top \.day-date::before \{ content: '·' \/ '';/)
  })

  it('laisse l’accueil Bible suivre le flux dans la pile à une colonne', () => {
    const narrow = /@container operator-workspace \(max-width: 680px\) \{\n {2}\.content-bible \.bible-screen > \.bible-search-layout:not\(\.has-results\):has\(\.bible-welcome\) \{ grid-template-rows: none; \}/
    const css = stylesheet('contentMenus.css')
    const wide = css.indexOf(':not(.has-results):has(.bible-welcome) {\n    grid-template-rows: auto minmax(0, 1fr);')
    expect(wide).toBeGreaterThan(0)
    // Placée après la règle ≤ 980 px de même sélecteur, sinon celle-ci l'emporterait.
    expect(css.search(narrow)).toBeGreaterThan(wide)
  })

  it('fait suivre le niveau du micro à la vague, sans animation décorative', () => {
    expect(studio).not.toMatch(/capturewave/)
    expect(rule(studio, '.capture-wave span')).toMatch(/var\(--level\)/)
    // Mouvement réduit : hauteurs fixes, le niveau allume les barres au lieu de les animer.
    expect(studio).toContain('@media (prefers-reduced-motion: reduce) {\n  .capture-wave span { transform: scaleY(calc(.12 + var(--w, .5) * .36)); }')
  })

  it('garde les statuts et badges lus en direct au-dessus de 11 px', () => {
    for (const selector of ['.monitor-signal', '.pstat', '.poll-server-status', '.timer-active-badge', '.drow .lab .dstate', '.monitor-eyebrow', '.nav-status-copy small', '.mbadge']) {
      const fonts = rule(studio, selector).split(';').filter((declaration) => /^\s*font(?:-size)?:/.test(declaration)).join(';')
      expect(fonts, selector).toMatch(/var\(--fs-2xs\)/)
      expect(fonts, selector).not.toMatch(/\b(?:\d|10)(?:\.\d+)?px/)
    }
    expect(rule(operator, '.op .top .chip')).toMatch(/font-size: var\(--fs-2xs\)/)
  })
})
