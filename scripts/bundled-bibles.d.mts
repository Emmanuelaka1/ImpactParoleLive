// Types de scripts/bundled-bibles.mjs (script Node sans transpilation), importé par
// test/packaging.test.ts. À garder aligné sur les exports du .mjs.

export declare const BIBLE_CATALOG_PATH: string

/** Codes des Bibles marquées `bundled: true` dans le texte source du catalogue. */
export declare function bundledBibleCodes(catalogSource: string): string[]

/** Lit src/shared/bibleCatalog.ts sous `root` (cwd par défaut) et en extrait les codes embarqués. */
export declare function readBundledBibleCodes(root?: string): string[]
