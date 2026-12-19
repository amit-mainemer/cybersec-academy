import { Link, Navigate, useParams } from 'react-router-dom'
import { modules } from '../data/index.js'
import { useProgress, lessonKey } from '../lib/progress.js'
import Markdown from '../components/Markdown.jsx'
import { KIND_ICON, KIND_LABEL, CheckIcon, Segs } from '../components/Icons.jsx'
import ModuleVideo from '../components/ModuleVideo.jsx'

export default function Module() {
  const { moduleId } = useParams()
  const progress = useProgress()
  const m = modules.find((x) => x.id === moduleId)
  if (!m) return <Navigate to="/" replace />
  const ready = m.status === 'ready'
  const withLab = m.lessons.filter((l) => l.challenge)
  const done = withLab.filter((l) => progress.solved[lessonKey(m, l)]).length
  const target = m.lessons.find((l) => l.challenge && !progress.solved[lessonKey(m, l)]) || m.lessons[0]
  const ti = m.lessons.indexOf(target)
  return (
    <>
      <p className="crumbs"><Link to="/">Roadmap</Link><span>/</span>Module {m.num}</p>
      <header className="mod-head">
        <span className="mod-num" aria-hidden="true">{String(m.num).padStart(2, '0')}</span>
        <span className="kicker">{m.level} · {m.lessons.length} lessons</span>
        <h1>{m.title}</h1>
        <p className="lede">{m.summary}</p>
        {ready && withLab.length > 0 && (
          <div className="mod-progress"><Segs total={withLab.length} done={done} /><span>{done} of {withLab.length} challenges solved</span></div>
        )}
        {ready && (
          <div className="mod-cta">
            <Link className="btn big" to={`/module/${m.id}/${target.id}`}>
              {done === 0 ? 'Start the module' : done === withLab.length ? 'Review from the start' : `Continue with ${m.num}.${ti + 1}`} →
            </Link>
          </div>
        )}
      </header>
      <ModuleVideo key={m.id} mod={m} />
      {m.intro && <Markdown text={m.intro} />}
      {!ready && <div className="notice">This module is outlined but not written yet. The lesson list below is the plan.</div>}
      <ol className="lessons">
        {m.lessons.map((l, i) => {
          const solved = !!progress.solved[lessonKey(m, l)]
          const I = l.challenge && KIND_ICON[l.challenge.type]
          const inner = (
            <>
              <span className="lesson-n">{m.num}.{i + 1}</span>
              <span className="lesson-t">
                <b>{l.title}</b>
                {l.summary && <small>{l.summary}</small>}
                {!ready && l.challengeIdea && <small>Challenge: {l.challengeIdea}</small>}
              </span>
              {l.challenge && (solved
                ? <span className="badge solved"><CheckIcon />Solved</span>
                : <span className="badge dim"><I />{KIND_LABEL[l.challenge.type]}</span>)}
            </>
          )
          return <li key={l.id} className={solved ? 'solved' : ''}>{ready ? <Link to={`/module/${m.id}/${l.id}`}>{inner}</Link> : <div className="lesson-plain">{inner}</div>}</li>
        })}
      </ol>
    </>
  )
}
