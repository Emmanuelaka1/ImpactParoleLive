/**
 * Outils communs aux clients HTTP du processus principal (OpenAI, ElevenLabs) :
 * délai maximal traduit en français et lecture uniforme des messages d'erreur.
 */

function isAbort(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name
  return name === 'TimeoutError' || name === 'AbortError'
}

/**
 * Exécute un échange HTTP complet (envoi, réponse et lecture du corps) avec un délai maximal.
 * Le signal fourni à `task` doit être passé à fetch ; son expiration devient un message français
 * au lieu de la DOMException anglaise « The operation was aborted due to timeout ».
 */
export async function withTimeout<T>(label: string, ms: number, task: (signal: AbortSignal) => Promise<T>): Promise<T> {
  try {
    return await task(AbortSignal.timeout(ms))
  } catch (error) {
    if (isAbort(error)) {
      throw new Error(`${label} : délai de ${Math.round(ms / 1000)} s dépassé. Vérifie la connexion Internet.`)
    }
    throw error
  }
}

/** Message d'erreur lisible d'une réponse HTTP en échec (formats OpenAI et ElevenLabs). */
export async function readApiError(response: Response): Promise<string> {
  const raw = await response.text().catch(() => '')
  if (!raw) return `${response.status} ${response.statusText}`.trim()
  try {
    const json = JSON.parse(raw) as {
      detail?: { message?: string } | string
      error?: { message?: string }
      message?: string
    }
    if (typeof json.detail === 'string') return json.detail
    return json.detail?.message ?? json.error?.message ?? json.message ?? raw.slice(0, 500)
  } catch {
    return raw.slice(0, 500)
  }
}
