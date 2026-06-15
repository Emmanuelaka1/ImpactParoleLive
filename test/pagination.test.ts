import { describe, it, expect } from 'vitest'
import type { VerseLine } from '@shared/types'
import { paginate, pageReference } from '@/lib/pagination'

const v = (n: number, text = 'court'): VerseLine => ({ n, text })

describe('paginate — nombre fixe', () => {
  it('découpe par paquets de N', () => {
    const verses = [v(1), v(2), v(3), v(4), v(5)]
    const pages = paginate(verses, 2)
    expect(pages).toHaveLength(3)
    expect(pages[0].map((x) => x.n)).toEqual([1, 2])
    expect(pages[2].map((x) => x.n)).toEqual([5])
  })

  it('une seule page si N dépasse le nombre de versets', () => {
    expect(paginate([v(1), v(2)], 10)).toHaveLength(1)
  })

  it('liste vide → aucune page', () => {
    expect(paginate([], 3)).toEqual([])
  })
})

describe('paginate — auto (budget de caractères)', () => {
  it('regroupe les versets courts sur une seule page', () => {
    expect(paginate([v(1), v(2), v(3)], 'auto')).toHaveLength(1)
  })

  it('crée une nouvelle page quand le budget est dépassé, sans couper un verset', () => {
    const long = 'x'.repeat(200)
    const verses = [v(1, long), v(2, long), v(3, long)]
    const pages = paginate(verses, 'auto')
    expect(pages.length).toBeGreaterThan(1)
    // aucun verset n'est scindé : on retrouve tous les numéros, intacts
    expect(pages.flat().map((x) => x.n)).toEqual([1, 2, 3])
  })

  it('un verset seul plus long que le budget reste sur sa propre page', () => {
    const huge = 'y'.repeat(1000)
    const pages = paginate([v(1, huge)], 'auto')
    expect(pages).toHaveLength(1)
    expect(pages[0][0].n).toBe(1)
  })

  it('perPage = 0 bascule sur le mode auto', () => {
    expect(paginate([v(1), v(2)], 0)).toHaveLength(1)
  })
})

describe('pageReference', () => {
  it('remplace la plage globale par celle de la page et ajoute i/n', () => {
    const ref = pageReference('Jean 3:16-20 · LSG', [v(16), v(17)], 0, 2)
    expect(ref).toBe('Jean 3:16-17 · LSG · 1/2')
  })

  it("n'ajoute pas i/n quand il n'y a qu'une page", () => {
    expect(pageReference('Jean 3:16-17 · LSG', [v(16), v(17)], 0, 1)).toBe('Jean 3:16-17 · LSG')
  })

  it('renvoie la référence telle quelle si le format ne correspond pas', () => {
    expect(pageReference('Genèse', [v(1)], 0, 1)).toBe('Genèse')
  })
})
