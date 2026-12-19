/* Builds the raster app icons (home screen / PWA) from public/favicon.svg with
   headless Chrome, so the PNGs always match the SVG. Re-run with:
   node tools/make-icons.mjs   (set CHROME=... if Chrome lives elsewhere) */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
const svg = readFileSync(join(OUT, 'favicon.svg'), 'utf8')

// Full-bleed square for iOS and Android, which round the corners themselves.
const square = svg.replace('rx="112"', 'rx="0"')
// Maskable: shrink the artwork into the centre safe zone (Android may crop to a circle).
const maskable = square
  .replace('<!-- the shield -->', '<g transform="translate(256 256) scale(.78) translate(-256 -256)">')
  .replace(/<\/svg>\s*$/, '</g></svg>')

const tmp = mkdtempSync(join(tmpdir(), 'icons-'))
const shoot = (name, size, art) => {
  const html = join(tmp, name + '.html')
  writeFileSync(html, `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${art}`)
  execFileSync(CHROME, ['--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1', `--user-data-dir=${join(tmp, 'p')}`,
    '--default-background-color=00000000', `--window-size=${size},${size}`, `--screenshot=${join(OUT, name)}`, 'file://' + html], { stdio: 'ignore' })
  console.log('wrote', name, `${size}x${size}`)
}
shoot('apple-touch-icon.png', 180, square)
shoot('icon-192.png', 192, svg)
shoot('icon-512.png', 512, svg)
shoot('icon-maskable-512.png', 512, maskable)
rmSync(tmp, { recursive: true, force: true })
