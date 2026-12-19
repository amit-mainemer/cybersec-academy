import { useRef, useState } from 'react'
import { useProgress, exportProgress, importProgress } from '../lib/progress.js'
import Markdown from '../components/Markdown.jsx'

const text = `
## How the labs work

Every challenge runs **inside this page**. There are three kinds:

| Lab | What you get |
|---|---|
| **Terminal** | A simulated Linux shell with its own filesystem, users, permissions, sudo rules, SUID programs and a small network you can \`nmap\`, \`curl\` and \`ssh\` into. Type \`help\` for the command list. |
| **Browser** | A simulated browser pointed at a deliberately vulnerable web app. It has an address bar, *View source*, a *Network* tab with raw requests and responses, a *Cookies* editor and a *Request builder* (like Burp Repeater). SQL injection labs run against a real SQLite database compiled to WebAssembly. |
| **Quiz** | Short concept checks. All answers must be right to pass. |

Underlined terms in the lessons (like [[ssrf|SSRF]] or [[suid|SUID]]) explain themselves: hover, focus or tap one to see a short definition. The [full glossary](#/glossary) lists them all.

Nothing you type leaves your browser. The "servers" are JavaScript functions in this site, and lab pages render in a sandboxed frame with no access to the internet or to this site's storage.

## Scoring

Each challenge is worth **100 points**. Every hint you open before solving costs 20 (minimum 40). The walkthrough is always available. Reading it doesn't cost points, but you learn much more if you try first.

## Honour system

The site is static, so flags are in its JavaScript. You *could* read them in the source. Don't. The point is the skill, not the badge.

## Real practice: the Docker labs

The simulator teaches the reasoning. For real tools against real software, the repository has a \`docker/\` folder with vulnerable containers you run on your own machine, bound to \`127.0.0.1\` only. See \`docker/README.md\`.

## The rules

Only test systems you own or have written permission to test. Everything in this course is either simulated or runs on your own machine. Bug bounty programs are fine *within their published scope*.
`

function download() {
  const blob = new Blob([exportProgress()], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `security-academy-progress-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export default function About() {
  const progress = useProgress()
  const fileRef = useRef(null)
  const [msg, setMsg] = useState(null)
  const solved = Object.keys(progress.solved).length

  async function restore(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const added = importProgress(await file.text())
      setMsg({ ok: true, text: added ? `Restored ${added} solved challenge${added === 1 ? '' : 's'}.` : 'Nothing new in that backup: you already have all of it.' })
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  return (
    <>
      <h1>Rules and labs</h1>
      <Markdown text={text} />

      <section className="save-panel" aria-labelledby="save-h">
        <h2 id="save-h">Your progress</h2>
        <p>
          Saved automatically in this browser's local storage after every solve and hint, and shared across tabs.
          There is no account, so it stays on this device. Clearing site data erases it, and Safari can drop it
          if you don't visit for a few weeks. Keep a backup file if you care about your streak.
        </p>
        <p className="save-stat"><b>{solved}</b> challenge{solved === 1 ? '' : 's'} solved on this device</p>
        <div className="save-actions">
          <button className="btn" onClick={download}>Download backup</button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()}>Restore from file</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={restore} />
          <button className="btn ghost danger" onClick={() => { if (window.confirm('Erase all progress and points on this device? This cannot be undone.')) { progress.reset(); setMsg({ ok: true, text: 'Progress erased.' }) } }}>Reset progress</button>
        </div>
        {msg && <p className={msg.ok ? 'ok' : 'bad'} role="status">{msg.text}</p>}
      </section>
    </>
  )
}
