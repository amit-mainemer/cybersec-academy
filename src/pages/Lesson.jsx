import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { modules } from '../data/index.js'
import { useProgress, lessonKey } from '../lib/progress.js'
import Markdown from '../components/Markdown.jsx'
import Lab from '../components/Lab.jsx'
import { ClockIcon, KIND_ICON, KIND_LABEL, CheckIcon } from '../components/Icons.jsx'

/* Reads the rendered lesson's h2s, tracks which one is on screen, and the
   overall reading progress. HashRouter owns the URL hash, so the outline
   scrolls with buttons rather than #anchors. */
function useOutline(rootRef, key) {
  const [items, setItems] = useState([])
  const [active, setActive] = useState(null)
  const [read, setRead] = useState(0)
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const hs = [...root.querySelectorAll('.lesson-body h2')]
    const lab = root.querySelector('.lab')
    const list = hs.map((h, i) => { h.id = `s-${i}`; return { id: h.id, text: h.textContent, el: h } })
    if (lab) { lab.id = 's-lab'; list.push({ id: 's-lab', text: 'Challenge', el: lab, lab: true }) }
    setItems(list)
    const onScroll = () => {
      const y = window.scrollY + 120
      let cur = list[0]?.id || null
      for (const it of list) if (it.el.getBoundingClientRect().top + window.scrollY <= y) cur = it.id
      setActive(cur)
      const end = root.getBoundingClientRect().bottom + window.scrollY - window.innerHeight
      setRead(Math.min(1, Math.max(0, window.scrollY / Math.max(1, end))))
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll) }
  }, [rootRef, key])
  return { items, active, read }
}

export default function Lesson() {
  const { moduleId, lessonId } = useParams()
  const progress = useProgress()
  const m = modules.find((x) => x.id === moduleId)
  const i = m ? m.lessons.findIndex((x) => x.id === lessonId) : -1
  const l = i >= 0 ? m.lessons[i] : null
  const key = l ? lessonKey(m, l) : null
  const touch = progress.touch
  const rootRef = useRef(null)
  useEffect(() => { if (key) touch(key) }, [key, touch])
  const { items, active, read } = useOutline(rootRef, key)
  if (!l || m.status !== 'ready') return <Navigate to={m ? `/module/${m.id}` : '/'} replace />

  // next lesson, crossing into the next written module
  let next = m.lessons[i + 1] ? { m, l: m.lessons[i + 1] } : null
  if (!next) { const nm = modules[modules.indexOf(m) + 1]; if (nm && nm.status === 'ready') next = { m: nm, l: nm.lessons[0] } }
  const prev = m.lessons[i - 1]
  const go = (it) => window.scrollTo({ top: it.el.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' })
  const solved = !!progress.solved[key]

  return (
    <div className="lesson-layout">
      <div className="read-progress" style={{ transform: `scaleX(${read})` }} aria-hidden="true" />
      <article className="lesson" ref={rootRef}>
        <header className="lesson-head">
          <p className="crumbs"><Link to="/">Roadmap</Link><span>/</span><Link to={`/module/${m.id}`}>{m.title}</Link></p>
          <span className="kicker">Module {m.num} · Lesson {i + 1} of {m.lessons.length}</span>
          <h1>{l.title}</h1>
          <div className="lesson-meta">
            {l.minutes && <span><ClockIcon />~{l.minutes} min + challenge</span>}
            {l.challenge && (() => { const I = KIND_ICON[l.challenge.type]; return <span><I />{KIND_LABEL[l.challenge.type]} lab</span> })()}
            {solved && <span className="ok"><CheckIcon />Solved</span>}
          </div>
        </header>
        <Markdown text={l.body} className="lesson-body" />
        {l.challenge && (
          <Lab
            key={key}
            challenge={l.challenge}
            solved={solved}
            hintsUsed={progress.hints[key]}
            onSolve={() => progress.solve(key)}
            onHint={(n) => progress.useHint(key, n)}
          />
        )}
        <nav className="pager" aria-label="Lessons">
          {prev ? <Link to={`/module/${m.id}/${prev.id}`}><small>← Previous</small><b>{prev.title}</b></Link> : <span />}
          {next
            ? <Link className="next" to={`/module/${next.m.id}/${next.l.id}`}><small>{next.m === m ? 'Next lesson' : `Next · Module ${next.m.num}`} →</small><b>{next.l.title}</b></Link>
            : <Link className="next" to="/"><small>Done →</small><b>Back to the roadmap</b></Link>}
        </nav>
      </article>

      {items.length > 1 && (
        <aside className="toc" aria-label="On this page">
          <span className="kicker">On this page</span>
          <ol>
            {items.map((it) => (
              <li key={it.id} className={`${it.id === active ? 'on' : ''}${it.lab ? ' lab-link' : ''}`}>
                <button type="button" onClick={() => go(it)}>
                  {it.lab ? <>{solved ? <CheckIcon /> : <span className="dot" />}{it.text}</> : it.text}
                </button>
              </li>
            ))}
          </ol>
          <div className="toc-lessons">
            <span className="kicker">Module {m.num}</span>
            <ol>
              {m.lessons.map((x, j) => (
                <li key={x.id} className={`${x === l ? 'here' : ''}${progress.solved[lessonKey(m, x)] ? ' done' : ''}`}>
                  <Link to={`/module/${m.id}/${x.id}`}><span>{m.num}.{j + 1}</span>{x.title}</Link>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      )}
    </div>
  )
}
