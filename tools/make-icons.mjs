/* Generates the raster app-icons (home-screen / PWA) from the same shield-and-
   prompt design as public/favicon.svg. Pure Node — no image libraries — so it
   runs anywhere: it rasterizes the vector shapes with 4x supersampling and
   encodes PNGs directly with zlib. Re-run with:  node tools/make-icons.mjs */
import zlib from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')

/* ---- geometry, in the 64x64 space of the SVG, normalized to 0..1 ---- */
const N = (v) => v / 64
const lerp = (a, b, t) => a + (b - a) * t
const lerpRGB = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t)

const BG_TOP = [20, 28, 40]      // #141c28
const BG_BOT = [10, 14, 20]      // #0a0e14
const SH_TOP = [110, 231, 183]   // #6ee7b7
const SH_BOT = [34, 197, 94]     // #22c55e
const GLYPH = [10, 14, 20]       // #0a0e14

/* shield outline, matching the SVG path, as a polygon (two cubic edges sampled) */
function cubic(p0, p1, p2, p3, steps) {
  const out = []
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, u = 1 - t
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ])
  }
  return out
}
const SHIELD = [
  [11, 9], [53, 9], [53, 30],
  ...cubic([53, 30], [53, 44], [44, 52], [32, 57], 24),
  ...cubic([32, 57], [20, 52], [11, 44], [11, 30], 24),
  [11, 9],
].map(([x, y]) => [N(x), N(y)])

function inPoly(x, y, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/* glyph: ">" chevron + "_" underscore, as round-capped strokes */
const SEGS = [
  [[25, 21], [39, 30]], [[39, 30], [25, 39]], // chevron
  [[25, 44], [40, 44]],                       // underscore
].map(([a, b]) => [[N(a[0]), N(a[1])], [N(b[0]), N(b[1])]])
const STROKE_R = N(2.6)

function distSeg(px, py, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1]
  const wx = px - a[0], wy = py - a[1]
  const t = clamp01((wx * vx + wy * vy) / (vx * vx + vy * vy))
  const dx = px - (a[0] + t * vx), dy = py - (a[1] + t * vy)
  return Math.hypot(dx, dy)
}
const inGlyph = (x, y) => SEGS.some(([a, b]) => distSeg(x, y, a, b) <= STROKE_R)

/* ---- renderer with s x s supersampling.
   scale < 1 shrinks the shield toward the centre, leaving the safe-zone margin a
   maskable icon needs (Android may crop it to a circle). ---- */
function render(size, s = 4, scale = 1) {
  const R = size * s
  const px = new Uint8Array(size * size * 4)
  const acc = new Float64Array(size * size * 3)
  for (let yy = 0; yy < R; yy++) {
    const ny = (yy + 0.5) / R
    const sy = 0.5 + (ny - 0.5) / scale
    for (let xx = 0; xx < R; xx++) {
      const nx = (xx + 0.5) / R
      const sx = 0.5 + (nx - 0.5) / scale
      let c
      if (inGlyph(sx, sy) && inPoly(sx, sy, SHIELD)) c = GLYPH
      else if (inPoly(sx, sy, SHIELD)) c = lerpRGB(SH_TOP, SH_BOT, clamp01((sy - N(9)) / (N(57) - N(9))))
      else c = lerpRGB(BG_TOP, BG_BOT, ny)
      const oi = ((yy / s) | 0) * size + ((xx / s) | 0)
      acc[oi * 3] += c[0]; acc[oi * 3 + 1] += c[1]; acc[oi * 3 + 2] += c[2]
    }
  }
  const n = s * s
  for (let i = 0; i < size * size; i++) {
    px[i * 4] = Math.round(acc[i * 3] / n)
    px[i * 4 + 1] = Math.round(acc[i * 3 + 1] / n)
    px[i * 4 + 2] = Math.round(acc[i * 3 + 2] / n)
    px[i * 4 + 3] = 255
  }
  return px
}

/* ---- minimal PNG encoder ---- */
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function chunk(type, data) {
  const t = Buffer.from(type, 'ascii')
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0)
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0)
  return Buffer.concat([len, t, data, crc])
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6
  const stride = size * 4
  const raw = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y++) { raw[y * (stride + 1)] = 0; Buffer.from(rgba.buffer, y * stride, stride).copy(raw, y * (stride + 1) + 1) }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

for (const [name, size, scale] of [['apple-touch-icon.png', 180, 1], ['icon-192.png', 192, 1], ['icon-512.png', 512, 1], ['icon-maskable-512.png', 512, 0.78]]) {
  writeFileSync(join(OUT, name), png(size, render(size, 4, scale)))
  console.log('wrote', name, size + 'x' + size)
}
