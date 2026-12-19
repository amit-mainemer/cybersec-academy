import { useMemo } from 'react'
import { marked } from 'marked'

marked.setOptions({ gfm: true, breaks: false })

/* Lesson text is authored by us in the data files, so rendering it as HTML is safe. */
export default function Markdown({ text, className = '' }) {
  const html = useMemo(() => marked.parse(String(text || '').replace(/^\n+/, '')), [text])
  return <div className={`md ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
}
