import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'

const root = process.cwd()
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.woff2': 'font/woff2', '.woff': 'font/woff'
}

// Sert l'app buildée (out/renderer) à la racine, avec repli sur le projet
// pour /mockups/*. Permet d'interagir avec l'opérateur (assets en base relative).
function resolveFile(p) {
  if (p === '/') p = '/index.html'
  const n = normalize(p)
  return [join(root, 'out', 'renderer', n), join(root, n)].find(existsSync)
}

createServer(async (req, res) => {
  const p = decodeURIComponent((req.url || '/').split('?')[0])
  const file = resolveFile(p)
  if (!file) {
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('not found')
    return
  }
  const data = await readFile(file)
  res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' })
  res.end(data)
}).listen(4178, () => console.log('serving on http://localhost:4178'))
