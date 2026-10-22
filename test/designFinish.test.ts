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

  it('laisse la largeur du menu latéral au style en ligne de la régie, sans variable héritée', () => {
    // useNavLayout pose grid-template-columns en ligne : une variable héritée sur .op ferait
    // recalculer le style de toute la régie à chaque pas du redimensionnement.
    expect(studio).not.toMatch(/--nav-w\b/)
    expect(rule(studio, '.op')).toMatch(/grid-template-columns: 236px minmax\(0, 1fr\)/)
  })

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

describe('états, thèmes et cascade de la surcouche des menus', () => {
  const studio = stylesheet('studio.css')
  const creation = stylesheet('creationMenus.css')
  const live = stylesheet('liveMenus.css')
  /** Toutes les déclarations des règles dont le sélecteur (seul) vaut exactement `selector`. */
  const rules = (css: string, selector: string): string =>
    [...css.matchAll(new RegExp(`(?:^|\\n)\\s*${escape(selector)} \\{([^}]*)\\}`, 'g'))].map((match) => match[1]).join(';')

  it('dérive la durée d’une prise en cours des jetons du thème (lisible en thème clair)', () => {
    expect(rule(studio, '.capture-console.recording .big-timer')).toMatch(/color: color-mix\(in srgb, var\(--danger\) 72%, var\(--txt\)\)/)
    expect(studio).not.toMatch(/#ff8d89/i)
  })

  it('pose la miniature pasteur sur le fond --slide du thème, comme la vraie fenêtre', () => {
    expect(rule(studio, '.rprev')).toMatch(/background: var\(--slide\)/)
    expect(rule(studio, '.rscreen')).toMatch(/background: var\(--slide/)
    // Les habillages Contraste et Studio Vert ne corrigent plus le fond à la main : ils gardent la bordure.
    for (const skin of ['Contraste', 'Studio Vert']) {
      const block = new RegExp(`:root\\[data-theme-skin="${skin}"\\] \\.slidebox,\\n:root\\[data-theme-skin="${skin}"\\] \\.rprev \\{([^}]*)\\}`).exec(studio)?.[1] ?? ''
      expect(block, skin).toMatch(/border-color:/)
      expect(block, skin).not.toMatch(/background/)
    }
  })

  it('laisse les états sélectionné et survol de la base reprendre la main sur la surcouche', () => {
    // Le fond de repos vit dans la règle de base ; la surcouche (plus spécifique ou chargée après) n'en pose plus.
    expect(rule(studio, '.poll-list-row')).toMatch(/background: var\(--bg\)/)
    expect(rules(live, '.op .content-sondages .poll-list-row')).not.toMatch(/background/)
    expect(rule(studio, '.tts-voice-card')).toMatch(/background: var\(--bg3\)/)
    expect(rules(creation, '.content-tts .tts-voice-card')).not.toMatch(/background/)
    expect(rule(studio, '.tts-models button')).toMatch(/background: var\(--bg3\)/)
    expect(rules(creation, '.content-tts .tts-models button')).not.toMatch(/background/)
    expect(rule(studio, '.version-choice')).toMatch(/background: var\(--bg\)/)
    expect(live).not.toMatch(/\.version-choice(?:\.on)? \{[^}]*background/)
    // Teinte de sélection et survol dérivés des jetons, visibles en thème clair (plus de blanc translucide).
    expect(rule(studio, '.poll-list-row:hover')).toMatch(/color-mix\(in srgb, var\(--txt\) \d+%, var\(--bg\)\)/)
    expect(rule(studio, '.poll-list-row.on')).toMatch(/color-mix\(in srgb, var\(--accent\) 10%, var\(--bg\)\)/)
    expect(rule(studio, '.poll-list-row.on:hover')).toMatch(/var\(--accent\)/)
    expect(rule(studio, '.tts-voice-card.on')).toMatch(/background: color-mix\(in srgb, var\(--accent\) 10%, var\(--bg3\)\)/)
    expect(rule(studio, '.tts-models button.on')).toMatch(/background: color-mix\(in srgb, var\(--accent\) 9%, var\(--bg3\)\)/)
    expect(rule(studio, '.version-choice.on:hover')).toMatch(/var\(--accent\) 16%/)
  })

  it('teinte la sortie choisie et le survol d’emphase des couleurs du thème et de l’opérateur', () => {
    expect(rule(studio, '.popr.on')).toBe(' background: color-mix(in srgb, var(--accent) 13%, transparent); ')
    expect(rule(studio, '.slidebox.emph .word:hover')).toBe(' background: color-mix(in srgb, var(--emph, #f1c875) 22%, transparent); ')
  })

  it('ne garde plus de règles mortes pour la miniature pasteur et les livres de la Bible', () => {
    expect(studio).not.toMatch(/rprev-ref|rprev-idle|\.g-[a-z]/)
    expect(rule(studio, '.bk')).toBe(' text-align: left; cursor: pointer; transition: var(--t-colors); ')
    expect(studio).not.toMatch(/\n\.bk:hover|\n\.bk\.on/)
    // Aucun filtre n'atteint plus les livres : le survol n'a rien à annuler.
    expect(rule(stylesheet('contentMenus.css'), '.content-bible .bk:hover')).not.toMatch(/filter/)
  })

  it('n’étire plus la racine du document avec les éléments masqués des réglages', () => {
    expect(rule(studio, '.sr-only')).toMatch(/position: absolute; top: 0; left: 0;/)
    expect(rule(live, '.op .content-parametres .settings-sections')).toMatch(/position: relative;/)
  })

  it('empile libellé et puces de Style dans IA Visuels, comme Format et Variantes', () => {
    expect(rule(creation, '.content-visuels .visual-fields .frow')).toMatch(/flex-direction: column; gap: 6px; border-bottom: 0;/)
    expect(rule(creation, '.content-visuels .visual-fields .frow > .chips')).toMatch(/margin: 0;/)
  })

  it('aligne les champs des minuteurs et met l’unité « min » à la taille des métadonnées', () => {
    expect(rule(live, '.op .content-minuteurs .timer-duration-field > .meta')).toMatch(/font: 12px var\(--mono\); color: var\(--muted\);/)
    for (const field of ['.timer-duration-field', '.timer-speaker-input', '.frow > .fselect']) {
      expect(rule(live, `.op .content-minuteurs .timer-console-card ${field}`), field).toMatch(/width: min\(var\(--timer-field-w\), 100%\)/)
    }
  })

  it('donne aux pastilles de surlignage une cible de 24 px sans changer la pastille visible ni la barre', () => {
    expect(rule(studio, '.sw')).toMatch(/position: relative; width: 18px; height: 18px;/)
    expect(rule(studio, '.sw')).not.toMatch(/margin/)
    // 14 px intérieurs (18 px moins la bordure de 2 px) + 2 × 5 px = 24 px.
    expect(rule(studio, '.sw::before')).toBe(" content: ''; position: absolute; inset: -5px; ")
    // Le pas reste de 23 px (18 px + gap de 5 px) : aucune marge entre pastilles, qui élargirait la rangée
    // de 10 px et ferait déborder la barre du moniteur (« Écran pasteur » rogné, golden Bible décalé).
    expect(rule(studio, '.swatches')).toMatch(/gap: 5px;/)
    expect(studio).not.toMatch(/\.sw\s*\+\s*\.sw|\.sw\s*~\s*\.sw/)
  })
})
