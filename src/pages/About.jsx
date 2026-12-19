import { useProgress } from '../lib/progress.js'
import Markdown from '../components/Markdown.jsx'

const text = `
## How the labs work

Every challenge runs **inside this page**. There are three kinds:

| Lab | What you get |
|---|---|
| **Terminal** | A simulated Linux shell with its own filesystem, users, permissions, sudo rules, SUID programs and a small network you can \`nmap\`, \`curl\` and \`ssh\` into. Type \`help\` for the command list. |
| **Browser** | A simulated browser pointed at a deliberately vulnerable web app. It has an address bar, *View source*, a *Network* tab with raw requests and responses, a *Cookies* editor and a *Request builder* (like Burp Repeater). SQL injection labs run against a real SQLite database compiled to WebAssembly. |
| **Quiz** | Short concept checks. All answers must be right to pass. |

Nothing you type leaves your browser. The "servers" are JavaScript functions in this site, and lab pages render in a sandboxed frame with no access to the internet or to this site's storage.

## Scoring

Each challenge is worth **100 points**. Every hint you open before solving costs 20 (minimum 40). The walkthrough is always available — reading it doesn't cost points, but you learn much more if you try first.

Progress is saved in your browser's local storage.

## Honour system

The site is static, so flags are in its JavaScript. You *could* read them in the source. Don't — the point is the skill, not the badge.

## Real practice: the Docker labs

The simulator teaches the reasoning. For real tools against real software, the repository has a \`docker/\` folder with vulnerable containers you run on your own machine, bound to \`127.0.0.1\` only. See \`docker/README.md\`.

## The rules

Only test systems you own or have written permission to test. Everything in this course is either simulated or runs on your own machine. Bug bounty programs are fine *within their published scope*.
`

export default function About() {
  const { reset } = useProgress()
  return (
    <>
      <h1>Rules and labs</h1>
      <Markdown text={text} />
      <p><button className="btn ghost" onClick={() => { if (window.confirm('Erase all progress and points on this device? This cannot be undone.')) reset() }}>Reset my progress</button></p>
    </>
  )
}
