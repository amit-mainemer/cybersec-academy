import { useEffect } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { modules } from '../data/index.js'
import { useProgress, pointsFor } from '../lib/progress.js'

export default function Layout({ children }) {
  const progress = useProgress()
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  const points = Object.keys(progress.solved).reduce((s, k) => s + pointsFor(progress, k), 0)
  const total = modules.reduce((s, m) => s + m.lessons.filter((l) => l.challenge).length, 0)
  return (
    <>
      <header className="top">
        <Link to="/" className="brand"><span className="brand-mark">&gt;_</span> Security Academy</Link>
        <nav>
          <NavLink to="/" end>Roadmap</NavLink>
          <NavLink to="/about">Rules &amp; labs</NavLink>
        </nav>
        <div className="score" title="Challenges solved and points">
          <b>{Object.keys(progress.solved).length}</b>/{total} solved · <b>{points}</b> pts
        </div>
      </header>
      <main className="wrap">{children}</main>
      <footer className="foot">
        Everything on this site runs inside your browser against simulated machines. Only test systems you own or have written permission to test.
      </footer>
    </>
  )
}
