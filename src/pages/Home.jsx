import { Link } from 'react-router-dom'
import { modules } from '../data/index.js'
import { useProgress, lessonKey, pointsFor } from '../lib/progress.js'
import { KIND_ICON, KIND_LABEL, Segs } from '../components/Icons.jsx'
import HeroTerminal from '../components/HeroTerminal.jsx'
import { moduleVideo } from '../data/videos.js'

const PHASES = [
  { key: 'Beginner', name: 'Foundations' },
  { key: 'Intermediate', name: 'Breaking applications' },
  { key: 'Advanced', name: 'Owning the machine' },
  { key: 'Expert', name: 'The kernel' },
]
const phaseOf = (m) => PHASES.find((p) => m.level.startsWith(p.key)) || PHASES[PHASES.length - 1]

export default function Home() {
  const progress = useProgress()
  let resume = null
  if (progress.last) {
    const [mid, lid] = progress.last.split('/')
    const m = modules.find((x) => x.id === mid)
    const l = m && m.lessons.find((x) => x.id === lid)
    if (l) resume = { m, l }
  }
  const ready = modules.filter((m) => m.status === 'ready')
  const labs = ready.reduce((s, m) => s + m.lessons.filter((l) => l.challenge).length, 0)
  const solved = Object.keys(progress.solved).length
  const points = Object.keys(progress.solved).reduce((s, k) => s + pointsFor(progress, k), 0)
  const upNext = ready.find((m) => m.lessons.some((l) => l.challenge && !progress.solved[lessonKey(m, l)]))

  return (
    <>
      <section className="hero">
        <div>
          <span className="kicker">Field manual for engineers</span>
          <h1>Learn how the systems <em>you build</em> get broken.</h1>
          <p>You already know how backends, APIs and infrastructure are put together. This is the other half: Linux and recon, web and backend bugs, auth, privilege escalation, CVE research and the kernel. Every lesson ends in a hands-on challenge in a simulated terminal or browser.</p>
          <div className="hero-actions">
            {resume
              ? <Link className="btn big" to={`/module/${resume.m.id}/${resume.l.id}`}>Continue: {resume.l.title} →</Link>
              : <Link className="btn big" to={`/module/${modules[0].id}/${modules[0].lessons[0].id}`}>Start lesson 1.1 →</Link>}
            <Link className="btn ghost big" to="/about">How the labs work</Link>
          </div>
        </div>
        <HeroTerminal />
      </section>
      <div className="stats" aria-label="Course stats">
        <div className="stat"><b>{ready.length}<small>/{modules.length}</small></b><span>Modules live</span></div>
        <div className="stat"><b>{labs}</b><span>Hands-on labs</span></div>
        <div className="stat hot"><b>{solved}</b><span>Labs solved</span></div>
        <div className="stat hot"><b>{points}</b><span>Points</span></div>
      </div>

      {PHASES.map((ph, pi) => {
        const ms = modules.filter((m) => phaseOf(m) === ph)
        if (!ms.length) return null
        return (
          <section key={ph.key} className="phase" aria-labelledby={`ph-${pi}`}>
            <div className="phase-head">
              <span className="kicker">Phase {String(pi + 1).padStart(2, '0')}</span>
              <h2 id={`ph-${pi}`}>{ph.name}</h2>
            </div>
            <ol className="road">
              {ms.map((m) => <RoadItem key={m.id} m={m} progress={progress} next={m === upNext} />)}
            </ol>
          </section>
        )
      })}
    </>
  )
}

function RoadItem({ m, progress, next }) {
  const withLab = m.lessons.filter((l) => l.challenge)
  const done = withLab.filter((l) => progress.solved[lessonKey(m, l)]).length
  const ready = m.status === 'ready'
  const state = !ready ? 'outline' : done === withLab.length && done > 0 ? 'done' : done > 0 ? 'started' : 'ready'
  const kinds = {}
  withLab.forEach((l) => { kinds[l.challenge.type] = (kinds[l.challenge.type] || 0) + 1 })
  const num = String(m.num).padStart(2, '0')
  const video = moduleVideo(m.id)
  return (
    <li className={`road-item ${state}${next ? ' next' : ''}`}>
      <span className="road-node" aria-hidden="true" />
      <Link to={`/module/${m.id}`} className="road-card">
        <span className="road-num" aria-hidden="true">{num}</span>
        <div className="road-top">
          <h3><span className="n">{num}</span>{m.title}</h3>
          {next ? <span className="tag-next">{done ? 'Continue' : 'Up next'} →</span> : ready ? <span className="road-go" aria-hidden="true">→</span> : <span className="tag-soon">In prep</span>}
        </div>
        <p>{m.summary}</p>
        <div className="road-meta">
          <span>{m.level}</span>
          <span>{m.lessons.length} lessons</span>
          {video && <span className="vid-chip" title="Module kickoff video">▶ {video.length}</span>}
          {ready && (
            <span className="kinds">
              {Object.entries(kinds).map(([k, n]) => { const I = KIND_ICON[k]; return <span key={k} title={`${n} ${KIND_LABEL[k]} labs`}><I />{n}</span> })}
            </span>
          )}
          {ready && <span className="prog"><Segs total={withLab.length} done={done} /><span>{done}/{withLab.length}</span></span>}
        </div>
      </Link>
    </li>
  )
}
