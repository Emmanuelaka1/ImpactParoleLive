import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { writeFileSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { serveFile, mimeOf } from '../src/main/media'

// Fichier déterministe de 300 octets : 0,1,2,…,255,0,1,…
const file = join(tmpdir(), 'ipl-media-test.bin')

beforeAll(() => {
  writeFileSync(file, Buffer.from(Array.from({ length: 300 }, (_, i) => i % 256)))
})
afterAll(() => {
  rmSync(file, { force: true })
})

describe('mimeOf', () => {
  it('mappe les extensions vidéo et image', () => {
    expect(mimeOf('clip.mp4')).toBe('video/mp4')
    expect(mimeOf('CLIP.MP4')).toBe('video/mp4')
    expect(mimeOf('movie.mov')).toBe('video/quicktime')
    expect(mimeOf('photo.png')).toBe('image/png')
    expect(mimeOf('photo.jpeg')).toBe('image/jpeg')
  })
  it('retombe sur un flux binaire générique pour l’inconnu', () => {
    expect(mimeOf('fichier.xyz')).toBe('application/octet-stream')
    expect(mimeOf('sansext')).toBe('application/octet-stream')
  })
})

describe('serveFile — requêtes Range', () => {
  it('Range ouvert "bytes=0-" → 206 couvrant tout le fichier', () => {
    const r = serveFile(file, 'bytes=0-')
    expect(r.status).toBe(206)
    expect(r.headers.get('Content-Range')).toBe('bytes 0-299/300')
    expect(r.headers.get('Content-Length')).toBe('300')
    expect(r.headers.get('Accept-Ranges')).toBe('bytes')
  })

  it('Range au milieu "bytes=100-149" → 206 avec les bons octets', async () => {
    const r = serveFile(file, 'bytes=100-149')
    expect(r.status).toBe(206)
    expect(r.headers.get('Content-Range')).toBe('bytes 100-149/300')
    expect(r.headers.get('Content-Length')).toBe('50')
    const body = Buffer.from(await r.arrayBuffer())
    expect(body).toHaveLength(50)
    expect(body[0]).toBe(100)
    expect(body[49]).toBe(149)
  })

  it('Range ouvert "bytes=290-" plafonné à la fin du fichier', () => {
    const r = serveFile(file, 'bytes=290-')
    expect(r.status).toBe(206)
    expect(r.headers.get('Content-Range')).toBe('bytes 290-299/300')
    expect(r.headers.get('Content-Length')).toBe('10')
  })

  it('sans Range → 200, fichier complet, seekable (Accept-Ranges)', async () => {
    const r = serveFile(file, null)
    expect(r.status).toBe(200)
    expect(r.headers.get('Accept-Ranges')).toBe('bytes')
    expect(r.headers.get('Content-Length')).toBe('300')
    const body = Buffer.from(await r.arrayBuffer())
    expect(body).toHaveLength(300)
  })

  it('Range suffixe "bytes=-10" → les 10 DERNIERS octets (RFC 9110)', async () => {
    const r = serveFile(file, 'bytes=-10')
    expect(r.status).toBe(206)
    expect(r.headers.get('Content-Range')).toBe('bytes 290-299/300')
    expect(r.headers.get('Content-Length')).toBe('10')
    const body = Buffer.from(await r.arrayBuffer())
    expect([...body]).toEqual([34, 35, 36, 37, 38, 39, 40, 41, 42, 43]) // octets 290..299 = (i % 256)
  })

  it('Range suffixe plus long que le fichier → fichier entier en 206', () => {
    const r = serveFile(file, 'bytes=-500')
    expect(r.status).toBe(206)
    expect(r.headers.get('Content-Range')).toBe('bytes 0-299/300')
  })

  it('Range suffixe nul "bytes=-0" → 416, Range vide "bytes=-" → 200', () => {
    expect(serveFile(file, 'bytes=-0').status).toBe(416)
    const whole = serveFile(file, 'bytes=-')
    expect(whole.status).toBe(200)
    expect(whole.headers.get('Content-Length')).toBe('300')
  })

  it('Range hors limites → 416', () => {
    const r = serveFile(file, 'bytes=999-')
    expect(r.status).toBe(416)
    expect(r.headers.get('Content-Range')).toBe('bytes */300')
  })
})
