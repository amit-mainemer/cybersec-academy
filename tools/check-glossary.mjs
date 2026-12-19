/* Checks the glossary and the [[term]] markers in lesson content.
   Errors (exit 1): a marker with an id missing from the glossary, a duplicate or
   incomplete glossary entry, a marker inside a lab's flag / scenario / test data,
   or an em/en dash in glossary text. Warning only: a glossary entry no content uses.
   Run: node tools/check-glossary.mjs */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { glossary, glossaryById } from '../src/data/glossary.js'
import { modules } from '../src/data/index.js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const MARK = /\[\[([a-z0-9-]+)(?:\\?\||\]\])/g
let errors = 0
const err = (msg) => { errors++; console.log(`  ✗ ${msg}`) }

// glossary shape
const seen = new Set()
for (const g of glossary) {
  if (seen.has(g.id)) err(`duplicate glossary id ${g.id}`)
  seen.add(g.id)
  for (const k of ['id', 'term', 'cat', 'def']) if (!g[k]) err(`${g.id || '?'}: missing ${k}`)
  for (const k of ['term', 'def', 'why']) if (/[\u2013\u2014]/.test(g[k] || '')) err(`${g.id}.${k}: contains an em/en dash`)
}

// every string reachable from lesson data, with where it came from
const strings = []
const walk = (v, where) => {
  if (typeof v === 'string') strings.push([where, v])
  else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${where}[${i}]`))
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (typeof x !== 'function') walk(x, `${where}.${k}`)
}
for (const m of modules) walk(m, m.id)
// plus page copy that renders through Markdown
for (const f of ['src/pages/About.jsx']) strings.push([f, fs.readFileSync(path.join(root, f), 'utf8')])

const uses = new Map()
for (const [where, s] of strings) {
  const labData = /\.challenge\.(flag|scenario|test)\b/.test(where)
  for (const m of s.matchAll(MARK)) {
    const id = m[1]
    if (labData) { if (glossaryById[id]) err(`${where}: glossary marker [[${id}]] inside lab data`); continue }
    if (!glossaryById[id]) { err(`${where}: unknown glossary id [[${id}]]`); continue }
    uses.set(id, (uses.get(id) || 0) + 1)
  }
}

const unused = glossary.filter((g) => !uses.has(g.id)).map((g) => g.id)
const total = [...uses.values()].reduce((a, b) => a + b, 0)
console.log(`glossary: ${glossary.length} terms, ${total} markers in content, ${uses.size} terms used`)
if (unused.length) console.log(`  ! unused (warning): ${unused.join(', ')}`)
console.log(errors ? `${errors} error(s)` : 'glossary ok')
process.exit(errors ? 1 : 0)
