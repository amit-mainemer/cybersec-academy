import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { glossary } from '../data/glossary.js'
import { GlossText } from '../components/TermPopover.jsx'

const CATS = [...new Set(glossary.map((g) => g.cat))]
const sorted = [...glossary].sort((a, b) => a.term.replace(/^[^\w]+/, '').localeCompare(b.term.replace(/^[^\w]+/, ''), 'en', { sensitivity: 'base' }))

export default function Glossary() {
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [cat, setCat] = useState(null)

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const hits = sorted.filter((g) => (!cat || g.cat === cat) && (!needle ||
      g.term.toLowerCase().includes(needle) || g.id.includes(needle) ||
      g.def.toLowerCase().includes(needle) || (g.why || '').toLowerCase().includes(needle)))
    if (!needle) return hits
    // entries whose name matches come before those that only mention the word
    const named = (g) => g.term.toLowerCase().includes(needle) || g.id.includes(needle)
    return [...hits.filter(named), ...hits.filter((g) => !named(g))]
  }, [q, cat])

  const onSearch = (v) => {
    setQ(v)
    setParams(v ? { q: v } : {}, { replace: true })
  }

  return (
    <>
      <span className="kicker">Reference</span>
      <h1>Glossary</h1>
      <p className="lede">Every tool, protocol and attack term used in the lessons, in plain language. In a lesson, hover or tap an underlined term to see its entry.</p>

      <div className="gl-tools">
        <input
          type="search" className="gl-search" value={q} onChange={(e) => onSearch(e.target.value)}
          placeholder={`Search ${glossary.length} terms`} aria-label="Search the glossary" autoComplete="off" spellCheck="false"
        />
        <div className="gl-chips" role="group" aria-label="Filter by category">
          <button type="button" className={`gl-chip${cat ? '' : ' on'}`} aria-pressed={!cat} onClick={() => setCat(null)}>All</button>
          {CATS.map((c) => (
            <button key={c} type="button" className={`gl-chip${cat === c ? ' on' : ''}`} aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)}>{c}</button>
          ))}
        </div>
      </div>

      <p className="muted" role="status">{list.length === glossary.length ? `${list.length} terms` : `${list.length} of ${glossary.length} terms`}</p>
      {list.length ? (
        <dl className="gl-list">
          {list.map((g) => (
            <div key={g.id} className="gl-item" id={`g-${g.id}`}>
              <dt><span className="gl-term">{g.term}</span><span className="gl-cat">{g.cat}</span></dt>
              <dd>
                <p><GlossText text={g.def} /></p>
                {g.why && <p className="gl-why"><b>Why it matters</b><GlossText text={g.why} /></p>}
              </dd>
            </div>
          ))}
        </dl>
      ) : <p>No term matches <b>{q}</b>.</p>}
    </>
  )
}
