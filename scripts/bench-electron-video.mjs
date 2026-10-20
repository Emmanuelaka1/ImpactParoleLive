// Local, silent 1080p/30 fps fixture. WebCodecs gives each generated frame an
// explicit timestamp; this does not depend on MediaRecorder's wall-clock cadence.
import { Buffer } from 'node:buffer'

const uint = (n) => {
  const bytes = []
  do { bytes.unshift(n & 255); n = Math.floor(n / 256) } while (n)
  return Buffer.from(bytes)
}
const size = (n) => {
  let width = 1
  while (n >= 2 ** (7 * width) - 1) width++
  const bytes = Buffer.alloc(width)
  for (let i = width - 1; i >= 0; i--) { bytes[i] = n % 256; n = Math.floor(n / 256) }
  bytes[0] |= 1 << (8 - width)
  return bytes
}
const element = (id, value) => Buffer.concat([Buffer.from(id, 'hex'), size(value.length), value])
const number = (id, n) => element(id, uint(n))
const string = (id, text) => element(id, Buffer.from(text))
const group = (id, children) => element(id, Buffer.concat(children))

export async function createVideoFixture(page) {
  const chunks = await page.evaluate(async () => {
    if (typeof VideoEncoder === 'undefined') throw new Error('WebCodecs VideoEncoder unavailable')
    const canvas = document.createElement('canvas')
    canvas.width = 1920
    canvas.height = 1080
    const context = canvas.getContext('2d')
    const output = []
    let error
    const encoder = new VideoEncoder({
      output: (chunk) => {
        const bytes = new Uint8Array(chunk.byteLength)
        chunk.copyTo(bytes)
        output.push({ timestamp: chunk.timestamp, key: chunk.type === 'key', bytes: [...bytes] })
      },
      error: (caught) => { error = caught.message }
    })
    encoder.configure({ codec: 'vp8', width: 1920, height: 1080, bitrate: 2_000_000, framerate: 30, latencyMode: 'quality' })
    for (let index = 0; index < 60; index++) {
      context.fillStyle = '#101828'
      context.fillRect(0, 0, 1920, 1080)
      context.fillStyle = '#27d9b2'
      context.fillRect(index * 24, 240, 400, 600)
      context.fillStyle = '#f3c562'
      context.fillRect(0, 0, 1920, 20 + index * 8)
      const frame = new VideoFrame(canvas, { timestamp: Math.round(index * 1_000_000 / 30), duration: Math.round(1_000_000 / 30) })
      encoder.encode(frame, { keyFrame: index % 30 === 0 })
      frame.close()
      if (index % 10 === 9) await encoder.flush()
    }
    await encoder.flush()
    encoder.close()
    if (error) throw new Error(error)
    if (output.length !== 60) throw new Error(`Expected 60 frames, encoded ${output.length}`)
    return output
  })
  const duration = Buffer.alloc(8)
  duration.writeDoubleBE(2000)
  const header = group('1a45dfa3', [number('4286', 1), number('42f7', 1), number('42f2', 4), number('42f3', 8), string('4282', 'webm'), number('4287', 4), number('4285', 2)])
  const info = group('1549a966', [number('2ad7b1', 1_000_000), string('4d80', 'IPL benchmark'), string('5741', 'IPL benchmark'), element('4489', duration)])
  const tracks = group('1654ae6b', [group('ae', [number('d7', 1), number('73c5', 1), number('83', 1), string('86', 'V_VP8'), number('23e383', 33_333_333), group('e0', [number('b0', 1920), number('ba', 1080)])])])
  const blocks = chunks.map((chunk) => {
    const prefix = Buffer.alloc(4)
    prefix[0] = 0x81
    prefix.writeInt16BE(Math.round(chunk.timestamp / 1000), 1)
    prefix[3] = chunk.key ? 0x80 : 0
    return element('a3', Buffer.concat([prefix, Buffer.from(chunk.bytes)]))
  })
  return Buffer.concat([header, group('18538067', [info, tracks, group('1f43b675', [number('e7', 0), ...blocks])])])
}
