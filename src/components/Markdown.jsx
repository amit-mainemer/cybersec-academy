import { useMemo } from 'react'
import { marked } from 'marked'
import { glossaryById } from '../data/glossary.js'

/* Glossary terms in lesson text: [[term-id|visible text]] or [[term-id]].
   Inside a GFM table row the pipe is written \| (marked unescapes it per cell).
   The label is parsed as inline markdown, so [[id|`code`]] keeps its code style.
   Rendered as a focusable inline span (a <button> could not wrap across lines);
   TermPopover, mounted once in Layout, handles hover, focus, tap and the popup. */
const termExtension = {
  name: 'gterm',
  level: 'inline',
  start(src) {
    const i = src.indexOf('[[')
    return i < 0 ? undefined : i
  },
  tokenizer(src) {
    const m = /^\[\[([a-z0-9-]+)(?:\|((?:[^\]\n]|\](?!\]))+))?\]\]/.exec(src)
    if (!m) return undefined
    const entry = glossaryById[m[1]]
    const label = m[2] ?? entry?.term ?? m[1]
    return { type: 'gterm', raw: m[0], id: m[1], known: !!entry, tokens: this.lexer.inlineTokens(label) }
  },
  renderer(t) {
    const inner = this.parser.parseInline(t.tokens)
    if (!t.known) return inner
    return `<span class="gterm" role="button" tabindex="0" data-term="${t.id}">${inner}</span>`
  },
}

marked.use({ gfm: true, breaks: false, extensions: [termExtension] })

/* Lesson text is authored by us in the data files, so rendering it as HTML is safe. */
export default function Markdown({ text, className = '' }) {
  const html = useMemo(() => marked.parse(String(text || '').replace(/^\n+/, '')), [text])
  return <div className={`md ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
}
