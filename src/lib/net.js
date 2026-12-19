/* The simulated lab network. A scenario describes hosts; each host has ports,
   and an HTTP port has a handler function that plays the part of the server.
   Requests never leave the page. */

import { Machine } from './machine.js'

/* how to obtain the sql.js module: the site sets a browser loader, the lab
   checker (tools/check-labs.mjs) sets a Node one */
export const sqlConfig = { load: null }

export class Net {
  constructor(scenario = {}) {
    this.scenario = scenario
    this.hosts = scenario.hosts || {}
    this.machines = {}
    this.dbs = {}
    this.state = {}          // free-form per-lab memory for handlers
    this.listeners = new Set() // lab-level events (e.g. "xss fired")
  }

  emit(type, data) { this.listeners.forEach((l) => l(type, data)) }

  resolve(name) {
    if (!name) return null
    if ((name === 'localhost' || name === '127.0.0.1') && arguments[1] && this.hosts[arguments[1]]) return { ip: arguments[1], host: this.hosts[arguments[1]] }
    for (const [ip, h] of Object.entries(this.hosts)) {
      if (ip === name || (h.names || []).includes(name)) return { ip, host: h }
    }
    return null
  }

  /* the machine behind a host (for ssh and for server-side command execution) */
  machineFor(ip) {
    const h = this.hosts[ip]
    if (!h || !h.machine) return null
    if (!this.machines[ip]) this.machines[ip] = new Machine({ ip, ...h.machine })
    return this.machines[ip]
  }

  /* A real SQLite database (sql.js, compiled to WebAssembly) so SQL injection
     labs behave like the real thing. Loaded on first use. */
  async db(key, schema) {
    if (!this.dbs[key]) {
      const SQL = await sqlConfig.load()
      const raw = new SQL.Database()
      if (schema) raw.run(schema)
      this.dbs[key] = {
        raw,
        /* returns an array of row objects; throws with the SQLite error text */
        all(sql) {
          const res = raw.exec(sql)
          if (!res.length) return []
          const last = res[res.length - 1]
          return last.values.map((row) => Object.fromEntries(last.columns.map((c, i) => [c, row[i]])))
        },
        run(sql) { raw.run(sql) },
      }
    }
    return this.dbs[key]
  }
}

export function parseQuery(s) {
  const out = {}
  if (!s) return out
  for (const pair of s.split('&')) {
    if (!pair) continue
    const i = pair.indexOf('=')
    const k = i < 0 ? pair : pair.slice(0, i)
    const v = i < 0 ? '' : pair.slice(i + 1)
    try { out[decodeURIComponent(k.replace(/\+/g, ' '))] = decodeURIComponent(v.replace(/\+/g, ' ')) } catch { out[k] = v }
  }
  return out
}

export function parseUrl(url) {
  let u = url.trim()
  if (!/^[a-z]+:\/\//i.test(u)) u = 'http://' + u
  const m = u.match(/^([a-z]+):\/\/([^/:?#]+)(?::(\d+))?([^?#]*)(?:\?([^#]*))?/i)
  if (!m) return null
  const scheme = m[1].toLowerCase()
  return {
    scheme,
    host: m[2],
    port: m[3] ? Number(m[3]) : scheme === 'https' ? 443 : 80,
    path: m[4] || '/',
    search: m[5] || '',
    href: `${scheme}://${m[2]}${m[3] ? ':' + m[3] : ''}${m[4] || '/'}${m[5] ? '?' + m[5] : ''}`,
  }
}

export const STATUS = { 200: 'OK', 201: 'Created', 204: 'No Content', 301: 'Moved Permanently', 302: 'Found', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 500: 'Internal Server Error' }

/* Send one HTTP request into the simulated network.
   opts: { method, url, headers, body, cookies, from }  ->  { status, headers, body, setCookies, url } */
export async function httpRequest(net, opts) {
  const u = parseUrl(opts.url)
  if (!u) throw new Error(`could not parse URL: ${opts.url}`)
  const found = net.resolve(u.host, opts.from)
  if (!found) throw new Error(`Could not resolve host: ${u.host}`)
  const port = found.host.ports && found.host.ports[u.port]
  const fromHost = net.hosts[opts.from]
  // "internal" hosts have no route from the learner's side of the network
  if (found.host.internal && (!fromHost || fromHost.attacker)) throw new Error(`Failed to connect to ${u.host} port ${u.port}: Connection timed out`)
  // "localOnly" ports are bound to 127.0.0.1 on their host
  if (!port || (port.localOnly && opts.from !== found.ip)) throw new Error(`Failed to connect to ${u.host} port ${u.port}: Connection refused`)
  if (!port.http) throw new Error(`${u.host}:${u.port} does not speak HTTP`)

  const headers = {}
  for (const [k, v] of Object.entries(opts.headers || {})) headers[k.toLowerCase()] = String(v)
  const cookies = { ...(opts.cookies || {}) }
  if (headers.cookie) {
    for (const part of headers.cookie.split(';')) {
      const i = part.indexOf('=')
      if (i > 0) cookies[part.slice(0, i).trim()] = part.slice(i + 1).trim()
    }
  }
  const body = opts.body || ''
  const ctype = headers['content-type'] || ''
  let json = null
  if (ctype.includes('json')) { try { json = JSON.parse(body) } catch { json = null } }
  const req = {
    method: (opts.method || 'GET').toUpperCase(),
    url: u.href, host: u.host, port: u.port, path: u.path,
    query: parseQuery(u.search),
    headers, cookies, body, json,
    form: ctype.includes('json') ? {} : parseQuery(body),
    from: opts.from || 'learner',
  }
  let res
  try {
    res = await port.http(req, net)
  } catch (e) {
    res = { status: 500, body: `<h1>500 Internal Server Error</h1><pre>${String(e.message || e)}</pre>` }
  }
  if (typeof res === 'string') res = { body: res }
  res = res || { status: 404, body: '<h1>404 Not Found</h1>' }
  const out = {
    status: res.status || 200,
    headers: { server: port.version || port.service || 'lab', 'content-type': 'text/html; charset=utf-8', ...(res.headers || {}) },
    body: res.body == null ? '' : typeof res.body === 'string' ? res.body : JSON.stringify(res.body, null, 2),
    setCookies: res.cookies || {},
    url: u.href,
    req,
  }
  if (res.body != null && typeof res.body !== 'string') out.headers['content-type'] = 'application/json'
  if (res.redirect) { out.status = res.status || 302; out.headers.location = res.redirect }
  return out
}

export function rawResponse(res, withBody = true) {
  const lines = [`HTTP/1.1 ${res.status} ${STATUS[res.status] || ''}`.trim()]
  for (const [k, v] of Object.entries(res.headers)) lines.push(`${k}: ${v}`)
  for (const [k, v] of Object.entries(res.setCookies || {})) {
    lines.push(`set-cookie: ${k}=${typeof v === 'object' ? v.value + (v.httpOnly ? '; HttpOnly' : '') : v}`)
  }
  return lines.join('\n') + (withBody ? '\n\n' + res.body : '')
}

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
