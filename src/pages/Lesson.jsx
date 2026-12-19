import { useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { modules } from '../data/index.js'
import { useProgress, lessonKey } from '../lib/progress.js'
import Markdown from '../components/Markdown.jsx'
import Lab from '../components/Lab.jsx'

export default function Lesson() {
  const { moduleId, lessonId } = useParams()
  const progress = useProgress()
  const m = modules.find((x) => x.id === moduleId)
  const i = m ? m.lessons.findIndex((x) => x.id === lessonId) : -1
  const l = i >= 0 ? m.lessons[i] : null
  const key = l ? lessonKey(m, l) : null
  const touch = progress.touch
  useEffect(() => { if (key) touch(key) }, [key, touch])
  if (!l || m.status !== 'ready') return <Navigate to={m ? `/module/${m.id}` : '/'} replace />

  // next lesson, crossing into the next written module
  let next = m.lessons[i + 1] ? { m, l: m.lessons[i + 1] } : null
  if (!next) { const nm = modules[modules.indexOf(m) + 1]; if (nm && nm.status === 'ready') next = { m: nm, l: nm.lessons[0] } }
  const prev = m.lessons[i - 1]

  return (
    <article className="lesson">
      <p className="crumbs"><Link to="/">Roadmap</Link> / <Link to={`/module/${m.id}`}>{m.title}</Link> / {m.num}.{i + 1}</p>
      <h1>{l.title}</h1>
      {l.minutes && <p className="muted">About {l.minutes} minutes, plus the challenge</p>}
      <Markdown text={l.body} />
      {l.challenge && (
        <Lab
          key={key}
          challenge={l.challenge}
          solved={!!progress.solved[key]}
          hintsUsed={progress.hints[key]}
          onSolve={() => progress.solve(key)}
          onHint={(n) => progress.useHint(key, n)}
        />
      )}
      <nav className="pager">
        {prev ? <Link className="btn ghost" to={`/module/${m.id}/${prev.id}`}>← {prev.title}</Link> : <span />}
        {next ? <Link className="btn" to={`/module/${next.m.id}/${next.l.id}`}>{next.l.title} →</Link> : <Link className="btn" to="/">Back to the roadmap</Link>}
      </nav>
    </article>
  )
}
