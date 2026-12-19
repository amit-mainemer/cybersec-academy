import { Link, Navigate, useParams } from 'react-router-dom'
import { modules } from '../data/index.js'
import { useProgress, lessonKey } from '../lib/progress.js'
import Markdown from '../components/Markdown.jsx'

const KIND = { terminal: 'Terminal', browser: 'Browser', quiz: 'Quiz', docker: 'Docker' }

export default function Module() {
  const { moduleId } = useParams()
  const progress = useProgress()
  const m = modules.find((x) => x.id === moduleId)
  if (!m) return <Navigate to="/" replace />
  const ready = m.status === 'ready'
  return (
    <>
      <p className="crumbs"><Link to="/">Roadmap</Link> / Module {m.num}</p>
      <h1>{m.title}</h1>
      <p className="lede">{m.summary}</p>
      {m.intro && <Markdown text={m.intro} />}
      {!ready && <div className="notice">This module is outlined but not written yet. The lesson list below is the plan.</div>}
      <ol className="lessons">
        {m.lessons.map((l, i) => {
          const solved = progress.solved[lessonKey(m, l)]
          const inner = (
            <>
              <span className="lesson-n">{m.num}.{i + 1}</span>
              <span className="lesson-t">
                <b>{l.title}</b>
                {l.summary && <small>{l.summary}</small>}
                {!ready && l.challengeIdea && <small>Challenge: {l.challengeIdea}</small>}
              </span>
              {l.challenge && <span className={`badge ${solved ? 'solved' : 'dim'}`}>{solved ? 'Solved ✓' : KIND[l.challenge.type]}</span>}
            </>
          )
          return <li key={l.id}>{ready ? <Link to={`/module/${m.id}/${l.id}`}>{inner}</Link> : <div className="lesson-plain">{inner}</div>}</li>
        })}
      </ol>
    </>
  )
}
