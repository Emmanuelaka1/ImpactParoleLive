/**
 * Détection de références bibliques dans un texte (transcription audio, §7).
 * Volontairement permissif (n'importe quel « mot + chapitre[:verset] ») : la validation
 * réelle se fait ensuite via la recherche biblique (un faux livre ne renvoie aucun verset),
 * de sorte qu'on ne projette jamais un texte inventé (§7.6).
 */
export interface DetectedRef {
  reference: string // « Jean 3:16 » ou « Romains 8 »
  book: string
  chapter: number
  verse?: number
  /** Position de la dernière mention dans le texte (l'ordre du tableau suit les formes reconnues, pas le texte). */
  index: number
}

// `\b` ignore les lettres accentuées (sans drapeau u, « É » n'est pas un caractère de mot) :
// « Ésaïe 53:5 » donnait « saïe 53:5 ». Le début de mot est donc une négation arrière Unicode.
const WORD_START = '(?<![\\p{L}\\d])'
const REF_RE = new RegExp(`${WORD_START}((?:[1-3]\\s)?[A-Za-zÀ-ÿ]{3,})\\s+(\\d{1,3})(?:\\s*[:.\\s]\\s*(\\d{1,3}))?`, 'gu')
const WORD = '[A-Za-zÀ-ÿ]{2,}'
const BOOK = `(?:(?:[1-3]|1er|1re|premier|première|premiere|second|seconde|deuxième|deuxieme|troisième|troisieme)\\s+)?${WORD}(?:\\s+(?:de|des|du|d'|${WORD})){0,3}`
const NUMBER = `(?:\\d{1,3}|${WORD}(?:[-\\s]+${WORD}){0,5})`
const SPOKEN_REF_RE = new RegExp(`${WORD_START}(${BOOK})\\s+(?:chapitre|chap\\.?|ch\\.?)\\s+(${NUMBER})(?:\\s+(?:versets?|v\\.?)\\s+(${NUMBER}))?`, 'giu')
const BOOK_VERSET_RE = new RegExp(`${WORD_START}(${BOOK})\\s+(${NUMBER})\\s+(?:versets?|v\\.?)\\s+(${NUMBER})`, 'giu')

const WORD_NUMBERS = new Map<string, number>([
  ['zero', 0], ['un', 1], ['une', 1], ['deux', 2], ['trois', 3], ['quatre', 4],
  ['cinq', 5], ['six', 6], ['sept', 7], ['huit', 8], ['neuf', 9],
  ['dix', 10], ['onze', 11], ['douze', 12], ['treize', 13], ['quatorze', 14],
  ['quinze', 15], ['seize', 16]
])
const TENS = new Map<string, number>([
  ['vingt', 20], ['trente', 30], ['quarante', 40], ['cinquante', 50], ['soixante', 60]
])
const BAD_BOOKS = new Set(['chapitre', 'chap', 'ch', 'verset', 'versets'])
const BOOK_ALIASES = [
  ['genese', 'Genèse'], ['exode', 'Exode'], ['levitique', 'Lévitique'],
  ['nombres', 'Nombres'], ['deuteronome', 'Deutéronome'], ['josue', 'Josué'],
  ['juges', 'Juges'], ['ruth', 'Ruth'], ['1 samuel', '1 Samuel'], ['2 samuel', '2 Samuel'],
  ['1 rois', '1 Rois'], ['2 rois', '2 Rois'], ['1 chroniques', '1 Chroniques'],
  ['2 chroniques', '2 Chroniques'], ['esdras', 'Esdras'], ['nehemie', 'Néhémie'],
  ['esther', 'Esther'], ['job', 'Job'], ['psaumes', 'Psaumes'], ['psaume', 'Psaume'],
  ['proverbes', 'Proverbes'], ['ecclesiaste', 'Ecclésiaste'],
  ['cantique des cantiques', 'Cantique des cantiques'], ['esaie', 'Ésaïe'],
  ['isaie', 'Ésaïe'], ['jeremie', 'Jérémie'], ['lamentations', 'Lamentations'],
  ['ezechiel', 'Ézéchiel'], ['daniel', 'Daniel'], ['osee', 'Osée'], ['joel', 'Joël'],
  ['amos', 'Amos'], ['abdias', 'Abdias'], ['jonas', 'Jonas'], ['michee', 'Michée'],
  ['nahum', 'Nahum'], ['habacuc', 'Habacuc'], ['sophonie', 'Sophonie'],
  ['aggee', 'Aggée'], ['zacharie', 'Zacharie'], ['malachie', 'Malachie'],
  ['matthieu', 'Matthieu'], ['marc', 'Marc'], ['luc', 'Luc'], ['jean', 'Jean'],
  ['actes', 'Actes'], ['romains', 'Romains'], ['1 corinthiens', '1 Corinthiens'],
  ['2 corinthiens', '2 Corinthiens'], ['galates', 'Galates'], ['ephesiens', 'Éphésiens'],
  ['philippiens', 'Philippiens'], ['colossiens', 'Colossiens'],
  ['1 thessaloniciens', '1 Thessaloniciens'], ['2 thessaloniciens', '2 Thessaloniciens'],
  ['1 timothee', '1 Timothée'], ['2 timothee', '2 Timothée'], ['tite', 'Tite'],
  ['philemon', 'Philémon'], ['hebreux', 'Hébreux'], ['jacques', 'Jacques'],
  ['1 pierre', '1 Pierre'], ['2 pierre', '2 Pierre'], ['1 jean', '1 Jean'],
  ['2 jean', '2 Jean'], ['3 jean', '3 Jean'], ['jude', 'Jude'], ['apocalypse', 'Apocalypse']
].sort((a, b) => b[0].length - a[0].length)

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeBook(book: string): string {
  const raw = book
    .replace(/^(?:premier|première|premiere|1er|1re|un|une)\s+/i, '1 ')
    .replace(/^(?:second|seconde|deuxième|deuxieme)\s+/i, '2 ')
    .replace(/^(?:troisième|troisieme)\s+/i, '3 ')
    .replace(/\b(?:chapitre|chap\.?|ch\.?|versets?|v\.?)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  const normalized = normalize(raw)
  const alias = BOOK_ALIASES.find(([suffix]) => normalized === suffix || normalized.endsWith(` ${suffix}`))
  return alias?.[1] ?? raw
}

function parseUnderHundred(tokens: string[]): number | undefined {
  const words = tokens.filter((t) => t !== 'et')
  if (words.length === 0) return undefined
  if (words.length === 1) return WORD_NUMBERS.get(words[0]) ?? TENS.get(words[0])

  const [first, second, ...rest] = words
  if (first === 'dix') {
    const n = WORD_NUMBERS.get(second)
    return n && n < 10 && rest.length === 0 ? 10 + n : undefined
  }
  if (first === 'soixante') {
    const n = parseUnderHundred([second, ...rest])
    if (n !== undefined && n <= 19) return 60 + n
  }
  if (first === 'quatre' && (second === 'vingt' || second === 'vingts')) {
    const n = parseUnderHundred(rest)
    return n === undefined ? 80 : 80 + n
  }
  const ten = TENS.get(first)
  const unit = parseUnderHundred([second, ...rest])
  if (ten !== undefined && unit !== undefined && unit < 10) return ten + unit
  return undefined
}

function parseNumber(value: string): number | undefined {
  const raw = value.trim()
  if (/^\d{1,3}$/.test(raw)) return Number(raw)
  const tokens = normalize(raw).split(' ').filter(Boolean)
  if (tokens.length === 0) return undefined
  const cent = tokens.indexOf('cent')
  if (cent >= 0) {
    const before = tokens.slice(0, cent)
    const after = tokens.slice(cent + 1)
    const multiplier = before.length ? parseUnderHundred(before) : 1
    if (!multiplier) return undefined
    const rest = after.length ? parseUnderHundred(after) : 0
    return rest === undefined ? undefined : multiplier * 100 + rest
  }
  return parseUnderHundred(tokens)
}

/** Ajoute la référence (une seule fois) ; false si le passage ne forme pas une référence valide. */
function addRef(out: DetectedRef[], seen: Set<string>, index: number, bookRaw: string, chapterRaw: string, verseRaw?: string): boolean {
  const book = normalizeBook(bookRaw)
  if (!book) return false
  if (BAD_BOOKS.has(normalize(book))) return false
  const chapter = parseNumber(chapterRaw)
  const verse = verseRaw ? parseNumber(verseRaw) : undefined
  if (!chapter || chapter > 150 || (verseRaw && (!verse || verse > 176))) return false
  const reference = verse ? `${book} ${chapter}:${verse}` : `${book} ${chapter}`
  const key = reference.toLowerCase()
  if (seen.has(key)) {
    // Référence citée à nouveau : elle redevient récente.
    const previous = out.find((ref) => ref.reference.toLowerCase() === key)
    if (previous && index > previous.index) previous.index = index
    return true
  }
  seen.add(key)
  out.push({ reference, book, chapter, verse, index })
  return true
}

export function detectReferences(text: string): DetectedRef[] {
  const out: DetectedRef[] = []
  const seen = new Set<string>()
  // Passages déjà lus par les formes parlées : « Romains 8 verset 28 » ne doit pas
  // produire en plus « Romains 8 » (chapitre entier) via la forme courte. Seule une forme
  // parlée valide masque son passage : un nombre en lettres avale les mots suivants
  // (« vingt trois puis Jean ») et ne doit pas cacher la référence chiffrée qui suit.
  const spoken: Array<[number, number]> = []
  let m: RegExpExecArray | null
  SPOKEN_REF_RE.lastIndex = 0
  while ((m = SPOKEN_REF_RE.exec(text)) !== null) {
    if (addRef(out, seen, m.index, m[1], m[2], m[3])) spoken.push([m.index, m.index + m[0].length])
  }

  BOOK_VERSET_RE.lastIndex = 0
  while ((m = BOOK_VERSET_RE.exec(text)) !== null) {
    if (addRef(out, seen, m.index, m[1], m[2], m[3])) spoken.push([m.index, m.index + m[0].length])
  }

  REF_RE.lastIndex = 0
  while ((m = REF_RE.exec(text)) !== null) {
    const start = m.index
    if (spoken.some(([from, to]) => start >= from && start < to)) continue
    addRef(out, seen, start, m[1], m[2], m[3])
  }
  return out
}
