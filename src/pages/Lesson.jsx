import { useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { modules } from '../data/index.js'
import { useProgress, lessonKey } from '../lib/progress.js'
import Markdown from '../components/Markdown.jsx'
import Lab from '../components/Lab.jsx'
import { ClockIcon, KIND_ICON, KIND_LABEL, CheckIcon } from '../components/Icons.jsx'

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
      <header className="lesson-head">
        <p className="crumbs"><Link to="/">Roadmap</Link><span>/</span><Link to={`/module/${m.id}`}>{m.title}</Link></p>
        <span className="kicker">Module {m.num} · Lesson {i + 1} of {m.lessons.length}</span>
        <h1>{l.title}</h1>
        <div className="lesson-meta">
          {l.minutes && <span><ClockIcon />~{l.minutes} min + challenge</span>}
          {l.challenge && (() => { const I = KIND_ICON[l.challenge.type]; return <span><I />{KIND_LABEL[l.challenge.type]} lab</span> })()}
          {progress.solved[key] && <span className="ok"><CheckIcon />Solved</span>}
        </div>
      </header>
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
      <nav className="pager" aria-label="Lessons">
        {prev ? <Link to={`/module/${m.id}/${prev.id}`}><small>← Previous</small><b>{prev.title}</b></Link> : <span />}
        {next
          ? <Link className="next" to={`/module/${next.m.id}/${next.l.id}`}><small>{next.m === m ? 'Next lesson' : `Next · Module ${next.m.num}`} →</small><b>{next.l.title}</b></Link>
          : <Link className="next" to="/"><small>Done →</small><b>Back to the roadmap</b></Link>}
      </nav>
    </article>
  )
}
