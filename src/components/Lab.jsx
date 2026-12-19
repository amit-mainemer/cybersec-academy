import { useEffect, useMemo, useState } from 'react'
import { Machine } from '../lib/machine.js'
import { Net } from '../lib/net.js'
import { Shell } from '../lib/shell.js'
import Terminal from './Terminal.jsx'
import Browser from './Browser.jsx'
import Quiz from './Quiz.jsx'
import Markdown from './Markdown.jsx'

const TYPE_LABEL = { terminal: 'Terminal lab', browser: 'Browser lab', quiz: 'Quiz', docker: 'Docker lab (runs on your machine)' }

export default function Lab({ challenge, solved, hintsUsed, onSolve, onHint }) {
  const [resetKey, setResetKey] = useState(0)
  const [view, setView] = useState(null)
  const [flag, setFlag] = useState('')
  const [wrong, setWrong] = useState(false)
  const [notices, setNotices] = useState([])
  const [shown, setShown] = useState(hintsUsed || 0)
  const [showSolution, setShowSolution] = useState(false)
  const sc = challenge.scenario || {}

  const { net, shell } = useMemo(() => {
    const net = new Net(sc)
    const shell = sc.machine ? new Shell(new Machine(sc.machine), net, sc.machine.user) : null
    return { net, shell }
  }, [challenge, resetKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setNotices([])
    const l = (type, data) => {
      if (type === 'alert' && sc.alertFlag) setNotices((n) => [...new Set([...n, `Your script ran in the victim page. Flag: ${sc.alertFlag}`])])
      if (type === 'notice') setNotices((n) => [...new Set([...n, String(data)])])
    }
    net.listeners.add(l)
    return () => net.listeners.delete(l)
  }, [net]) // eslint-disable-line react-hooks/exhaustive-deps

  const hasTerm = !!shell
  const hasBrowser = !!sc.startUrl
  const active = view || (hasBrowser ? 'browser' : 'terminal')

  function submit(e) {
    e.preventDefault()
    if (flag.trim() === challenge.flag) { setWrong(false); onSolve() } else setWrong(true)
  }

  return (
    <section className="lab" aria-label="Challenge">
      <header className="lab-head">
        <div>
          <span className="lab-kind">{TYPE_LABEL[challenge.type] || 'Challenge'}</span>
          <h2>{challenge.title}</h2>
        </div>
        {solved ? <span className="badge solved">Solved ✓</span> : <span className="badge dim">100 pts</span>}
      </header>
      <Markdown text={challenge.brief} className="lab-brief" />

      {challenge.type === 'quiz' ? (
        <Quiz questions={challenge.questions} onPass={onSolve} solved={solved} />
      ) : (
        <>
          {(hasTerm || hasBrowser) && (
            <div className="lab-stage">
              <div className="lab-toolbar">
                {hasTerm && hasBrowser ? (
                  <div className="seg" role="tablist">
                    <button role="tab" aria-selected={active === 'browser'} className={active === 'browser' ? 'on' : ''} onClick={() => setView('browser')}>Browser</button>
                    <button role="tab" aria-selected={active === 'terminal'} className={active === 'terminal' ? 'on' : ''} onClick={() => setView('terminal')}>Terminal</button>
                  </div>
                ) : <span className="muted">{hasTerm ? 'Type help for the command list. Tab completes, ↑ recalls.' : 'A simulated browser — nothing here touches the real internet.'}</span>}
                <button className="btn small ghost" onClick={() => { setResetKey((k) => k + 1); setNotices([]) }}>Reset lab</button>
              </div>
              {hasBrowser && <div style={{ display: active === 'browser' ? 'block' : 'none' }}><Browser key={`b${resetKey}`} net={net} startUrl={sc.startUrl} /></div>}
              {hasTerm && <div style={{ display: active === 'terminal' ? 'block' : 'none' }}><Terminal key={`t${resetKey}`} shell={shell} motd={sc.motd} /></div>}
            </div>
          )}
          {notices.map((n) => <div key={n} className="notice">{n}</div>)}
          <form className="flag-form" onSubmit={submit}>
            <label htmlFor="flag">Flag</label>
            <input id="flag" value={flag} onChange={(e) => { setFlag(e.target.value); setWrong(false) }} placeholder="FLAG{...}" spellCheck={false} autoComplete="off" />
            <button className="btn">Submit</button>
            {wrong && <span className="bad" role="alert">Not the flag — check for typos and the full FLAG&#123;…&#125; form.</span>}
            {solved && !wrong && <span className="ok">Correct.</span>}
          </form>
        </>
      )}

      {challenge.hints?.length > 0 && (
        <div className="hints">
          {challenge.hints.slice(0, shown).map((h, i) => <div key={i} className="hint"><b>Hint {i + 1}</b><Markdown text={h} /></div>)}
          {shown < challenge.hints.length && (
            <button className="btn small ghost" onClick={() => { setShown(shown + 1); if (!solved) onHint(shown + 1) }}>
              Show hint {shown + 1} of {challenge.hints.length}{!solved && ' (−20 points)'}
            </button>
          )}
        </div>
      )}
      {challenge.solution && (
        <div className="solution">
          {showSolution
            ? <><b>Walkthrough</b><Markdown text={challenge.solution} /></>
            : <button className="btn small ghost" onClick={() => setShowSolution(true)}>{solved ? 'Show walkthrough' : 'Stuck? Show the full walkthrough'}</button>}
        </div>
      )}
    </section>
  )
}
