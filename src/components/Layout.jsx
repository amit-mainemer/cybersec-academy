import { useEffect } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { modules } from '../data/index.js'
import { useProgress, pointsFor } from '../lib/progress.js'
import { Logo } from './Icons.jsx'
import TermPopover from './TermPopover.jsx'

export default function Layout({ children }) {
  const progress = useProgress()
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  const points = Object.keys(progress.solved).reduce((s, k) => s + pointsFor(progress, k), 0)
  const total = modules.reduce((s, m) => s + m.lessons.filter((l) => l.challenge).length, 0)
  return (
    <>
      <header className="top">
        <Link to="/" className="brand" aria-label="Security Academy home"><Logo /><span>Security<span className="full"> Academy</span></span></Link>
        <nav>
          <NavLink to="/" end>Roadmap</NavLink>
          <NavLink to="/about">Rules</NavLink>
        </nav>
        <div className="score" title="Challenges solved and points">
          <span><b>{Object.keys(progress.solved).length}</b>/{total}</span>
          <i />
          <span className="pts"><b>{points}</b> pts</span>
        </div>
      </header>
      <main className={`wrap${/^\/module\/[^/]+\/[^/]+/.test(pathname) ? ' wide' : pathname === '/about' || pathname === '/glossary' ? ' narrow' : ''}`}>{children}</main>
      <footer className="foot">
        Everything on this site runs inside your browser against simulated machines. Only test systems you own or have written permission to test.
        <span className="foot-links"><Link to="/glossary">Glossary</Link><Link to="/about">Rules and labs</Link></span>
      </footer>
      <TermPopover />
    </>
  )
}
