// jsdom est installé pour l'environnement de test Vitest, sans @types/jsdom : déclaration
// minimale de l'API utilisée directement par test/pollServer.test.ts (page de vote exécutée).
declare module 'jsdom' {
  type DOMWindow = Window & typeof globalThis

  interface ConstructorOptions {
    url?: string
    runScripts?: 'dangerously' | 'outside-only'
    beforeParse?(window: DOMWindow): void
  }

  export class JSDOM {
    constructor(html?: string, options?: ConstructorOptions)
    readonly window: DOMWindow
  }
}
