import { Link } from 'react-router-dom'
import { modules } from '../data/index.js'
import { useProgress, lessonKey } from '../lib/progress.js'

export default function Home() {
  const progress = useProgress()
  let resume = null
  if (progress.last) {
    const [mid, lid] = progress.last.split('/')
    const m = modules.find((x) => x.id === mid)
    const l = m && m.lessons.find((x) => x.id === lid)
    if (l) resume = { m, l }
  }
  return (
    <>
      <section className="hero">
        <h1>Security for backend and full-stack engineers</h1>
        <p>You already know how systems are built. This roadmap teaches you how they break: from Linux basics and recon, through web and backend bugs, to privilege escalation, CVE research and the kernel. Every lesson ends with a hands-on challenge in a simulated terminal or browser.</p>
        <div className="hero-actions">
          {resume
            ? <Link className="btn" to={`/module/${resume.m.id}/${resume.l.id}`}>Continue: {resume.l.title}</Link>
            : <Link className="btn" to={`/module/${modules[0].id}/${modules[0].lessons[0].id}`}>Start at the beginning</Link>}
          <Link className="btn ghost" to="/about">How the labs work</Link>
        </div>
      </section>
      <ol className="road">
        {modules.map((m) => {
          const withLab = m.lessons.filter((l) => l.challenge)
          const done = withLab.filter((l) => progress.solved[lessonKey(m, l)]).length
          const ready = m.status === 'ready'
          return (
            <li key={m.id} className={`road-item ${ready ? '' : 'outline'}`}>
              <div className="road-num">{String(m.num).padStart(2, '0')}</div>
              <Link to={`/module/${m.id}`} className="road-card">
                <div className="road-top">
                  <h3>{m.title}</h3>
                  <span className={`badge ${ready ? '' : 'dim'}`}>{ready ? m.level : 'Outline — coming next'}</span>
                </div>
                <p>{m.summary}</p>
                <div className="road-meta">
                  <span>{m.lessons.length} lessons</span>
                  {ready && <span>{done}/{withLab.length} challenges solved</span>}
                </div>
                {ready && <div className="bar"><i style={{ width: `${withLab.length ? (done / withLab.length) * 100 : 0}%` }} /></div>}
              </Link>
            </li>
          )
        })}
      </ol>
    </>
  )
}
