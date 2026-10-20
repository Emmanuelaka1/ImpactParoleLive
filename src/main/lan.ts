import type { IncomingMessage } from 'http'
import { networkInterfaces } from 'os'

/** Utilitaires partagés par les mini-serveurs du réseau local (sondage, diffusion navigateur). */

/** Erreur de requête portant le statut HTTP à renvoyer au client. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

/**
 * Adresse IPv4 privée la plus probable pour être jointe depuis un téléphone :
 * Wi-Fi puis Ethernet, en écartant les adaptateurs virtuels (WSL, Hyper-V, Docker…)
 * qui sont souvent listés en premier sous Windows.
 */
export function privateIpv4(interfaces: ReturnType<typeof networkInterfaces> = networkInterfaces()): string | null {
  const candidates = Object.entries(interfaces)
    .flatMap(([name, entries]) => (entries ?? []).map((entry) => ({ name, entry })))
    .filter(({ entry }) => entry.family === 'IPv4' && !entry.internal)
    .filter(({ entry }) => (
      entry.address.startsWith('10.')
      || entry.address.startsWith('192.168.')
      || /^172\.(1[6-9]|2\d|3[01])\./.test(entry.address)
    ))
    .map(({ name, entry }) => {
      const normalized = name.toLowerCase()
      const virtual = /(virtual|vethernet|wsl|docker|vmware|virtualbox|hyper-v|tailscale|zerotier)/.test(normalized)
      const interfaceScore = /(wi-?fi|wlan|wireless)/.test(normalized)
        ? 100
        : /(ethernet|local area|réseau local)/.test(normalized) ? 80 : 40
      const subnetScore = entry.address.startsWith('192.168.') ? 30 : entry.address.startsWith('10.') ? 20 : 10
      return { address: entry.address, score: interfaceScore + subnetScore - (virtual ? 200 : 0) }
    })
    .sort((left, right) => right.score - left.score)
  return candidates[0]?.address ?? null
}

/**
 * Lit un corps JSON qui doit être un objet. Au-delà de `maxBytes`, le reste est lu
 * sans être conservé (la durée reste bornée par le requestTimeout du serveur) puis
 * la requête est rejetée en 413 : le client reçoit une vraie réponse plutôt qu'une
 * connexion coupée.
 */
export function readJsonObject(req: IncomingMessage, maxBytes: number): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0
    let tooLarge = false
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > maxBytes) {
        tooLarge = true
        chunks.length = 0
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) {
        reject(new HttpError(413, 'Requête trop volumineuse.'))
        return
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
      } catch {
        reject(new HttpError(400, 'JSON invalide.'))
        return
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        reject(new HttpError(400, 'JSON invalide.'))
        return
      }
      resolve(parsed as Record<string, unknown>)
    })
    req.on('error', reject)
  })
}
