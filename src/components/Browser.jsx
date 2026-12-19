import { useCallback, useEffect, useRef, useState } from 'react'
import { httpRequest, rawResponse, parseUrl, escapeHtml } from '../lib/net.js'

/* A pretend browser. Pages come from handler functions in the lab scenario and
   are drawn inside a sandboxed frame that cannot reach the real internet or
   this site's own storage, so anything a learner injects stays inside the lab. */

function resolveUrl(base, href) {
  if (/^[a-z]+:\/\//i.test(href)) return href
  const b = parseUrl(base)
  const origin = `${b.scheme}://${b.host}${b.port !== 80 && b.port !== 443 ? ':' + b.port : ''}`
  if (href.startsWith('/')) return origin + href
  if (href.startsWith('?')) return origin + b.path + href
  if (!href) return base
  return origin + b.path.slice(0, b.path.lastIndexOf('/') + 1) + href
}

function rawRequest(req) {
  const u = parseUrl(req.url)
  const head = [`${req.method} ${u.path}${u.search ? '?' + u.search : ''} HTTP/1.1`, `Host: ${u.host}`]
  for (const [k, v] of Object.entries(req.headers)) if (k !== 'cookie') head.push(`${k}: ${v}`)
  const ck = Object.entries(req.cookies).map(([k, v]) => `${k}=${v}`).join('; ')
  if (ck) head.push(`cookie: ${ck}`)
  return head.join('\n') + (req.body ? '\n\n' + req.body : '')
}

const bridge = (id, cookieStr) => `<meta http-equiv="Content-Security-Policy" content="default-src 'unsafe-inline' 'unsafe-eval' data:"><script>(function(){
var send=function(m){m.__lab=${JSON.stringify(id)};parent.postMessage(m,'*')};
window.alert=function(m){send({type:'alert',msg:String(m)})};window.confirm=function(){return true};window.prompt=function(m){send({type:'alert',msg:String(m)});return ''};
var ck=${JSON.stringify(cookieStr)};try{Object.defineProperty(document,'cookie',{get:function(){return ck},set:function(v){send({type:'cookie',v:String(v)})}})}catch(e){}
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(a){e.preventDefault();send({type:'nav',method:'GET',url:a.getAttribute('href')})}},true);
document.addEventListener('submit',function(e){e.preventDefault();var f=e.target;var d=new URLSearchParams(new FormData(f)).toString();send({type:'nav',method:(f.getAttribute('method')||'GET').toUpperCase(),url:f.getAttribute('action')||'',body:d})},true);
var pend={},n=0;
window.fetch=function(url,o){o=o||{};return new Promise(function(r){var i=++n;pend[i]=r;send({type:'fetch',id:i,url:String(url),method:o.method||'GET',body:o.body?String(o.body):'',headers:o.headers||{}})})};
addEventListener('message',function(e){var d=e.data;if(d&&d.__labres&&pend[d.id]){var b=d.body;pend[d.id]({status:d.status,ok:d.status<400,text:function(){return Promise.resolve(b)},json:function(){return Promise.resolve(JSON.parse(b))}});delete pend[d.id]}});
})();</script>`

let seq = 0

export default function Browser({ net, startUrl }) {
  const [frameId] = useState(() => `lab${++seq}`)
  const [addr, setAddr] = useState(startUrl)
  const [page, setPage] = useState(null) // { url, res, error }
  const [log, setLog] = useState([])
  const [tab, setTab] = useState('page')
  const [sel, setSel] = useState(null)
  const [toast, setToast] = useState(null)
  const [, bump] = useState(0)
  const jar = useRef({}) // host -> { name: { value, httpOnly } }
  const stack = useRef({ list: [], i: -1 })
  const frame = useRef(null)
  const cur = useRef(startUrl)
  const [rb, setRb] = useState({ method: 'GET', url: startUrl, headers: '', body: '', out: '' })

  const cookiesFor = (host, includeHttpOnly = true) => {
    const out = {}
    for (const [k, c] of Object.entries(jar.current[host] || {})) if (includeHttpOnly || !c.httpOnly) out[k] = c.value
    return out
  }
  const store = (host, set) => {
    for (const [k, v] of Object.entries(set || {})) {
      jar.current[host] = jar.current[host] || {}
      if (v === null || v === '') delete jar.current[host][k]
      else jar.current[host][k] = typeof v === 'object' ? { value: String(v.value), httpOnly: !!v.httpOnly } : { value: String(v), httpOnly: false }
    }
  }

  /* one request, with the browser's cookies for that host attached */
  const send = useCallback(async ({ method = 'GET', url, body = '', headers = {} }) => {
    const u = parseUrl(url)
    const h = { ...headers }
    if (body && !Object.keys(h).some((k) => k.toLowerCase() === 'content-type')) h['content-type'] = 'application/x-www-form-urlencoded'
    const res = await httpRequest(net, { method, url, body, headers: h, cookies: cookiesFor(u.host), from: 'learner' })
    store(u.host, res.setCookies)
    setLog((l) => [...l, { n: l.length + 1, req: rawRequest(res.req), res: rawResponse(res), status: res.status, method, url: res.url }].slice(-60))
    return res
  }, [net])

  const navigate = useCallback(async ({ method = 'GET', url, body = '' }, push = true) => {
    let target = resolveUrl(cur.current, url)
    if (method === 'GET' && body) { target += (target.includes('?') ? '&' : '?') + body; body = '' }
    let res; let error = null
    try {
      for (let hop = 0; hop < 6; hop++) {
        res = await send({ method, url: target, body })
        if (res.headers.location && res.status >= 300 && res.status < 400) { target = resolveUrl(target, res.headers.location); method = 'GET'; body = ''; continue }
        break
      }
    } catch (e) { error = e.message }
    cur.current = target
    setAddr(target)
    setPage({ url: target, res, error })
    setTab('page')
    if (push) { const s = stack.current; s.list = s.list.slice(0, s.i + 1); s.list.push(target); s.i = s.list.length - 1 }
  }, [send])

  useEffect(() => { navigate({ url: startUrl }) }, [navigate, startUrl])

  useEffect(() => {
    async function onMsg(e) {
      const d = e.data
      if (!d || d.__lab !== frameId || e.source !== frame.current?.contentWindow) return
      if (d.type === 'alert') {
        setToast(`alert() ran in the page: ${d.msg}`)
        net.emit('alert', d.msg)
      } else if (d.type === 'nav') {
        navigate({ method: d.method, url: d.url, body: d.body })
      } else if (d.type === 'cookie') {
        const i = d.v.indexOf('=')
        if (i > 0) { store(parseUrl(cur.current).host, { [d.v.slice(0, i).trim()]: d.v.slice(i + 1).split(';')[0] }); bump((n) => n + 1) }
      } else if (d.type === 'fetch') {
        let status = 0; let body = ''
        try { const r = await send({ method: d.method, url: resolveUrl(cur.current, d.url), body: d.body, headers: d.headers }); status = r.status; body = r.body } catch (err) { body = String(err.message) }
        e.source.postMessage({ __labres: true, id: d.id, status, body }, '*')
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [frameId, navigate, send, net])

  const go = (delta) => {
    const s = stack.current
    const i = s.i + delta
    if (i < 0 || i >= s.list.length) return
    s.i = i
    navigate({ url: s.list[i] }, false)
  }

  const host = page ? parseUrl(page.url).host : ''
  let doc = ''
  if (page) {
    const ckStr = Object.entries(cookiesFor(host, false)).map(([k, v]) => `${k}=${v}`).join('; ')
    const base = '<style>body{font-family:system-ui,sans-serif;margin:18px;color:#1b1f24;background:#fff;line-height:1.5}input,button,select,textarea{font:inherit;padding:6px 8px;margin:2px 0}table{border-collapse:collapse}td,th{border:1px solid #d0d7de;padding:5px 9px;text-align:left}pre{background:#f3f4f6;padding:10px;overflow:auto}a{color:#0969da}</style>'
    if (page.error) doc = `${base}<h2>This site can’t be reached</h2><p>${escapeHtml(page.error)}</p>`
    else if ((page.res.headers['content-type'] || '').includes('html')) doc = bridge(frameId, ckStr) + base + page.res.body
    else doc = `${base}<pre>${escapeHtml(page.res.body)}</pre>`
  }

  async function sendBuilder() {
    const headers = {}
    for (const l of rb.headers.split('\n')) { const i = l.indexOf(':'); if (i > 0) headers[l.slice(0, i).trim()] = l.slice(i + 1).trim() }
    try {
      const res = await send({ method: rb.method, url: rb.url, body: rb.body, headers })
      setRb((r) => ({ ...r, out: rawResponse(res) }))
    } catch (e) { setRb((r) => ({ ...r, out: `Error: ${e.message}` })) }
  }

  const entry = sel != null ? log.find((l) => l.n === sel) : log[log.length - 1]
  const hostCookies = Object.entries(jar.current[host] || {})

  return (
    <div className="browser">
      <form className="browser-bar" onSubmit={(e) => { e.preventDefault(); navigate({ url: addr.trim() }) }}>
        <button type="button" onClick={() => go(-1)} aria-label="Back" title="Back">←</button>
        <button type="button" onClick={() => go(1)} aria-label="Forward" title="Forward">→</button>
        <button type="button" onClick={() => navigate({ url: cur.current }, false)} aria-label="Reload" title="Reload">⟳</button>
        <input value={addr} onChange={(e) => setAddr(e.target.value)} spellCheck={false} aria-label="Address bar" />
        <button type="submit">Go</button>
      </form>
      <div className="browser-tabs" role="tablist">
        {[['page', 'Page'], ['source', 'View source'], ['network', `Network (${log.length})`], ['cookies', 'Cookies'], ['builder', 'Request builder']].map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {toast && <div className="browser-toast" onClick={() => setToast(null)}>{toast} <span>dismiss</span></div>}
      <div className="browser-body">
        <iframe ref={frame} title="Lab page" sandbox="allow-scripts allow-forms" srcDoc={doc} style={{ display: tab === 'page' ? 'block' : 'none' }} />
        {tab === 'source' && <pre className="devpane">{page?.error || page?.res?.body || ''}</pre>}
        {tab === 'network' && (
          <div className="devpane net">
            <div className="net-list">
              {log.length === 0 && <p className="muted">No requests yet.</p>}
              {[...log].reverse().map((l) => (
                <button key={l.n} className={entry && entry.n === l.n ? 'on' : ''} onClick={() => setSel(l.n)}>
                  <b className={l.status >= 400 ? 'bad' : l.status >= 300 ? 'warn' : 'ok'}>{l.status}</b> {l.method} {l.url.replace(/^https?:\/\//, '')}
                </button>
              ))}
            </div>
            {entry && (
              <div className="net-detail">
                <h5>Request</h5><pre>{entry.req}</pre>
                <h5>Response</h5><pre>{entry.res}</pre>
                <button className="btn small" onClick={() => { const [first, ...rest] = entry.req.split('\n\n'); const hl = first.split('\n'); setRb({ method: entry.method, url: entry.url, headers: hl.slice(2).join('\n'), body: rest.join('\n\n'), out: '' }); setTab('builder') }}>Edit and resend →</button>
              </div>
            )}
          </div>
        )}
        {tab === 'cookies' && (
          <div className="devpane">
            <p className="muted">Cookies this browser holds for <b>{host}</b>. Edit a value and it is sent with the next request.</p>
            {hostCookies.length === 0 && <p className="muted">None yet.</p>}
            {hostCookies.map(([k, c]) => (
              <label key={k} className="cookie-row">
                <span>{k}{c.httpOnly && <em> HttpOnly</em>}</span>
                <input value={c.value} spellCheck={false} onChange={(e) => { c.value = e.target.value; bump((n) => n + 1) }} />
                <button className="btn small" onClick={() => { delete jar.current[host][k]; bump((n) => n + 1) }}>Delete</button>
              </label>
            ))}
            <form className="cookie-row" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.target); if (f.get('n')) { store(host, { [f.get('n')]: String(f.get('v')) || ' ' }); bump((n) => n + 1); e.target.reset() } }}>
              <input name="n" placeholder="name" spellCheck={false} /><input name="v" placeholder="value" spellCheck={false} /><button className="btn small">Add</button>
            </form>
          </div>
        )}
        {tab === 'builder' && (
          <div className="devpane builder">
            <p className="muted">Send any request by hand — the browser’s cookies for the host are attached automatically. This is what tools like Burp Repeater or <code>curl</code> do.</p>
            <div className="builder-row">
              <select value={rb.method} onChange={(e) => setRb({ ...rb, method: e.target.value })} aria-label="Method">
                {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => <option key={m}>{m}</option>)}
              </select>
              <input value={rb.url} onChange={(e) => setRb({ ...rb, url: e.target.value })} spellCheck={false} aria-label="URL" />
              <button className="btn" onClick={sendBuilder}>Send</button>
            </div>
            <textarea rows={3} placeholder={'Extra headers, one per line\nContent-Type: application/json'} value={rb.headers} onChange={(e) => setRb({ ...rb, headers: e.target.value })} spellCheck={false} aria-label="Headers" />
            <textarea rows={3} placeholder="Request body" value={rb.body} onChange={(e) => setRb({ ...rb, body: e.target.value })} spellCheck={false} aria-label="Body" />
            {rb.out && <pre>{rb.out}</pre>}
          </div>
        )}
      </div>
    </div>
  )
}
