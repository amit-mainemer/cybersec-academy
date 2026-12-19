// A deliberately vulnerable "network diagnostics" service for local practice.
// The bug: user input is pasted into a shell command string. See Module 4.
const http = require('http')
const { exec } = require('child_process')

const page = (body) => `<!doctype html><title>NetDiag</title>
<style>body{font-family:system-ui;max-width:640px;margin:40px auto}pre{background:#eee;padding:10px}</style>
<h1>NetDiag</h1><p>Check whether a host is up.</p>
<form><input name="host" placeholder="10.0.0.1"> <button>Ping</button></form>${body}`

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  const host = url.searchParams.get('host')
  res.setHeader('content-type', 'text/html; charset=utf-8')
  if (!host) return res.end(page(''))
  // VULNERABLE: string concatenation into a shell. The fix is execFile('ping', ['-c', '1', host]) plus validation.
  exec('ping -c 1 -W 1 ' + host, { timeout: 5000 }, (err, stdout, stderr) => {
    const out = (stdout + stderr).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
    res.end(page(`<pre>${out}</pre>`))
  })
}).listen(8080, () => console.log('NetDiag on :8080'))
