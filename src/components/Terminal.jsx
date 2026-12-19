import { useEffect, useRef, useState } from 'react'

/* The on-page terminal. It only talks to the simulated Shell object. */
export default function Terminal({ shell, motd }) {
  const [lines, setLines] = useState(() => (motd ? [{ k: 'out', text: motd }] : []))
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [, force] = useState(0)
  const hist = useRef({ i: -1, draft: '' })
  const box = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight }, [lines, busy])

  async function submit() {
    const line = input
    const prompt = shell.prompt()
    const secret = shell.secret
    setInput('')
    hist.current.i = -1
    setBusy(true)
    let out
    try { out = await shell.run(line) } catch (e) { out = `simulator error: ${e.message}` }
    setBusy(false)
    if (out && out.includes('\x1bclear')) { setLines([]); return }
    setLines((ls) => [...ls, { k: 'in', prompt, text: secret ? '' : line }, ...(out ? [{ k: 'out', text: out.replace(/\n$/, '') }] : [])].slice(-400))
    force((n) => n + 1)
  }

  function onKey(e) {
    if (e.key === 'Enter') { e.preventDefault(); if (!busy) submit(); return }
    if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); setLines([]); return }
    if (e.key === 'c' && e.ctrlKey && !window.getSelection().toString()) {
      e.preventDefault()
      setLines((ls) => [...ls, { k: 'in', prompt: shell.prompt(), text: input + '^C' }])
      shell.pending = null; setInput(''); return
    }
    if (shell.secret) return
    const h = shell.history
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!h.length) return
      if (hist.current.i === -1) { hist.current.draft = input; hist.current.i = h.length }
      hist.current.i = Math.max(0, hist.current.i - 1)
      setInput(h[hist.current.i])
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (hist.current.i === -1) return
      hist.current.i++
      if (hist.current.i >= h.length) { hist.current.i = -1; setInput(hist.current.draft) } else setInput(h[hist.current.i])
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const r = shell.complete(input)
      if (r.line) setInput(r.line)
      else if (r.options && r.options.length) setLines((ls) => [...ls, { k: 'in', prompt: shell.prompt(), text: input }, { k: 'out', text: r.options.join('  ') }])
    }
  }

  return (
    <div className="term" ref={box} onClick={() => { if (!window.getSelection().toString()) inputRef.current?.focus() }}>
      {lines.map((l, i) => l.k === 'in'
        ? <div key={i} className="term-line"><span className="term-prompt">{l.prompt}</span>{l.text}</div>
        : <pre key={i} className="term-out">{l.text}</pre>)}
      <div className="term-line term-input-row">
        <span className="term-prompt">{shell.prompt()}</span>
        <input
          ref={inputRef}
          className="term-input"
          type={shell.secret ? 'password' : 'text'}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKey}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          aria-label="Terminal input"
        />
      </div>
    </div>
  )
}
