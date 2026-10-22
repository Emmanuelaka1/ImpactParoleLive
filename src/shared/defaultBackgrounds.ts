export interface DefaultBackgroundAsset {
  fileName: string
  title: string
  tags: string[]
}

export const DEFAULT_BACKGROUND_PUBLIC_DIR = '/default-backgrounds'
export const DEFAULT_BACKGROUND_DEV_RESOURCE_DIR = 'src/renderer/public/default-backgrounds'
export const DEFAULT_BACKGROUND_PACKAGED_RESOURCE_DIR = 'default-backgrounds'
export const DEFAULT_BACKGROUND_LICENSE = 'Fond integre ImpactParoleLive'
export const DEFAULT_BACKGROUND_SOURCE_PREFIX = 'bundled-background:'

// Titres affichés (Médias, Projection, Paramètres) accentués ; fileName et tags restent en ASCII.
export const DEFAULT_BACKGROUND_ASSETS: DefaultBackgroundAsset[] = [
  { fileName: 'bordeaux-lueur-spherique.png', title: 'Bordeaux Lueur Sphérique', tags: ['bordeaux', 'sphere', 'lueur', 'sobre'] },
  { fileName: 'bleu-nuit-sphere.png', title: 'Bleu Nuit Sphère', tags: ['bleu', 'nuit', 'sphere', 'sobre'] },
  { fileName: 'gloire-violette.png', title: 'Gloire Violette', tags: ['violet', 'lumiere', 'gloire', 'culte'] },
  { fileName: 'onde-turquoise.png', title: 'Onde Turquoise', tags: ['turquoise', 'onde', 'clair', 'fluide'] },
  { fileName: 'ciel-clair.png', title: 'Ciel Clair', tags: ['ciel', 'clair', 'nuages', 'lumineux'] },
  { fileName: 'ambre-profond.png', title: 'Ambre Profond', tags: ['ambre', 'dore', 'sphere', 'profond'] },
  { fileName: 'halo-bleu-violet.png', title: 'Halo Bleu Violet', tags: ['bleu', 'violet', 'halo', 'moderne'] },
  { fileName: 'vague-bleu-royal.png', title: 'Vague Bleu Royal', tags: ['bleu', 'vague', 'royal', 'dynamique'] },
  { fileName: 'clarte-bleu-nuit.png', title: 'Clarté Bleu Nuit', tags: ['bleu', 'nuit', 'clarte', 'sobre'] },
  { fileName: 'ciel-de-gloire.png', title: 'Ciel de Gloire', tags: ['ciel', 'gloire', 'rayons', 'profond'] },
  { fileName: 'aurore-cyan.png', title: 'Aurore Cyan', tags: ['cyan', 'aurore', 'sphere', 'lumineux'] },
  { fileName: 'aube-doree.png', title: 'Aube Dorée', tags: ['aube', 'dore', 'ciel', 'lumineux'] },
  { fileName: 'bleu-profond-sphere.png', title: 'Bleu Profond Sphère', tags: ['bleu', 'profond', 'sphere', 'sobre'] },
  { fileName: 'emeraude-et-or.png', title: 'Émeraude et Or', tags: ['emeraude', 'or', 'sphere', 'elegant'] },
  { fileName: 'magenta-profond.png', title: 'Magenta Profond', tags: ['magenta', 'rose', 'sphere', 'profond'] },
  { fileName: 'nuit-etoilee.png', title: 'Nuit Étoilée', tags: ['nuit', 'etoiles', 'ciel', 'profond'] },
  { fileName: 'violet-doux.png', title: 'Violet Doux', tags: ['violet', 'doux', 'sphere', 'sobre'] },
  { fileName: 'emeraude-sombre.png', title: 'Émeraude Sombre', tags: ['emeraude', 'sombre', 'courbe', 'elegant'] },
  { fileName: 'bordeaux-texture.png', title: 'Bordeaux Texture', tags: ['bordeaux', 'texture', 'sombre', 'sobre'] },
  { fileName: 'scene-bleu-nuit.png', title: 'Scène Bleu Nuit', tags: ['bleu', 'scene', 'nuit', 'spot'] }
]

export function defaultBackgroundPublicUrl(fileName: string): string {
  return `${DEFAULT_BACKGROUND_PUBLIC_DIR}/${fileName}`
}

export function defaultBackgroundSource(fileName: string): string {
  return `${DEFAULT_BACKGROUND_SOURCE_PREFIX}${fileName}`
}

/** Fond intégré désigné par une source `bundled-background:<fichier>` ; undefined sinon. */
export function defaultBackgroundFromSource(source: string | null | undefined): DefaultBackgroundAsset | undefined {
  if (!source?.startsWith(DEFAULT_BACKGROUND_SOURCE_PREFIX)) return undefined
  const fileName = source.slice(DEFAULT_BACKGROUND_SOURCE_PREFIX.length)
  return DEFAULT_BACKGROUND_ASSETS.find((bg) => bg.fileName === fileName)
}

/**
 * Vignettes des fonds intégrés (grille des médias) : WebP 400×225 précalculées par
 * scripts/build-background-thumbs.mjs et versionnées dans `thumbs/`, à côté des fonds. La grille
 * n'a plus à décoder vingt PNG de 1672×941 (29 Mo) pour des tuiles d'environ 170 px de large.
 */
export const DEFAULT_BACKGROUND_THUMB_DIR = 'thumbs'
export const DEFAULT_BACKGROUND_THUMB_SIZE = { width: 400, height: 225 } as const

/** Chemin de la vignette, relatif au dossier des fonds : `thumbs/<nom>.webp`. */
export function defaultBackgroundThumbFileName(fileName: string): string {
  return `${DEFAULT_BACKGROUND_THUMB_DIR}/${fileName.replace(/\.[^.]+$/, '')}.webp`
}

export function defaultBackgroundThumbPublicUrl(fileName: string): string {
  return defaultBackgroundPublicUrl(defaultBackgroundThumbFileName(fileName))
}
