/**
 * Lecture/écriture du format OpenLyrics (XML public, https://openlyrics.org) pour les chants.
 * Parseur volontairement léger (regex) — pas de DOM dans le process principal — suffisant
 * pour les fichiers OpenLyrics 0.8/0.9 courants et pour un aller-retour avec notre propre export.
 */

import { escapeXml } from '../shared/xml'

export interface ParsedSong {
  title: string
  author: string | null
  language: string | null
  sections: { type: string; order: number; lyrics: string }[]
}

/** Caractère d'un point de code numérique ; hors Unicode, caractère de remplacement. */
const codePoint = (code: number): string => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '\ufffd')

const decodeEntities = (s: string): string =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => codePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, n: string) => codePoint(Number(n)))
    // &amp; en dernier : « &amp;lt; » doit donner « &lt; » et non « < ».
    .replace(/&amp;/g, '&')

/** Convertit le contenu d'un bloc <lines> (avec <br/>) en texte multi-lignes. */
function linesToText(inner: string): string {
  return decodeEntities(
    inner.replace(/<br\s*\/?>/gi, '\n').replace(/<\/?[^>]+>/g, '') // retire les balises inline restantes
  )
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Étiquette lisible d'un nom de strophe OpenLyrics : "v1" → "Couplet 1", "c" → "Refrain". */
export function verseLabel(name: string): string {
  const m = name.match(/^([a-z]+)\s*(\d*)/i)
  const key = (m?.[1] ?? name).toLowerCase()
  const num = m?.[2] ?? ''
  const map: Record<string, string> = { v: 'Couplet', c: 'Refrain', b: 'Pont', p: 'Pré-refrain', e: 'Final', i: 'Intro', o: 'Outro' }
  const base = map[key] ?? name.charAt(0).toUpperCase() + name.slice(1)
  return num ? `${base} ${num}` : base
}

/** Nom de strophe OpenLyrics depuis une étiquette de section ("Couplet 1" → "v1"). */
export function verseName(type: string, index: number): string {
  const t = type.toLowerCase()
  const num = type.match(/(\d+)/)?.[1] ?? ''
  if (/refrain|chorus/.test(t)) return 'c' + num
  if (/pont|bridge/.test(t)) return 'b' + num
  if (/pré|pre/.test(t)) return 'p' + num
  if (/final|end|outro/.test(t)) return 'e' + num
  if (/intro/.test(t)) return 'i' + num
  return 'v' + (num || index + 1)
}

/** Analyse un document OpenLyrics. Renvoie null si ce n'est pas un chant exploitable. */
export function parseOpenLyrics(xml: string): ParsedSong | null {
  if (!/<song[\s>]/i.test(xml)) return null
  const title = decodeEntities((xml.match(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim())
  const author = decodeEntities((xml.match(/<author(?:\s[^>]*)?>([\s\S]*?)<\/author>/i)?.[1] ?? '').trim()) || null
  const language =
    xml.match(/<verse\b[^>]*\blang="([^"]*)"/i)?.[1] ?? xml.match(/<song\b[^>]*\bxml:lang="([^"]*)"/i)?.[1] ?? null

  const sections: ParsedSong['sections'] = []
  const verseRe = /<verse\b[^>]*\bname="([^"]*)"[^>]*>([\s\S]*?)<\/verse>/gi
  let m: RegExpExecArray | null
  let order = 1
  while ((m = verseRe.exec(xml)) !== null) {
    const blocks = [...m[2].matchAll(/<lines[^>]*>([\s\S]*?)<\/lines>/gi)].map((b) => linesToText(b[1]))
    sections.push({ type: verseLabel(m[1]), order: order++, lyrics: blocks.join('\n\n').trim() })
  }
  if (!title && !sections.length) return null
  return { title: title || 'Chant importé', author, language: language ? language.slice(0, 2) : null, sections }
}

/** Sérialise un chant en OpenLyrics 0.9. */
export function toOpenLyrics(song: { title: string; author: string | null; language?: string | null; sections: { type: string; lyrics: string }[] }): string {
  const verses = song.sections
    .map((sec, i) => {
      const lines = escapeXml(sec.lyrics).split('\n').join('<br/>')
      return `    <verse name="${verseName(sec.type, i)}">\n      <lines>${lines}</lines>\n    </verse>`
    })
    .join('\n')
  const authorXml = song.author ? `\n    <authors>\n      <author>${escapeXml(song.author)}</author>\n    </authors>` : ''
  const lang = song.language ? ` xml:lang="${escapeXml(song.language)}"` : ''
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.9"${lang}>\n` +
    `  <properties>\n    <titles>\n      <title>${escapeXml(song.title)}</title>\n    </titles>${authorXml}\n  </properties>\n` +
    `  <lyrics>\n${verses}\n  </lyrics>\n</song>\n`
  )
}
