/* A small simulated shell that runs against a Machine. It understands pipes,
   redirection, quoting, variables, command substitution, permissions, SUID,
   sudo rules and a toy network. It is a teaching simulator, not a real shell. */

import { ShErr, normPath, dirname, basename, modeString } from './machine.js'
import { httpRequest, rawResponse, parseUrl } from './net.js'

const DEFAULT_PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'

/* ---------- tokenizer ---------- */

function tokenize(line, env, home) {
  const toks = []
  let i = 0
  let cur = null // { v, quoted, glob }
  const push = () => { if (cur) { toks.push({ t: 'w', v: cur.v, glob: cur.glob && !cur.quoted }); cur = null } }
  const add = (s, quoted) => { cur = cur || { v: '', quoted: false, glob: false }; cur.v += s; if (quoted) cur.quoted = true }
  const readVar = () => {
    // at line[i] === '$'
    let m = line.slice(i).match(/^\$\{(\w+)\}/) || line.slice(i).match(/^\$(\w+)/)
    if (m) { i += m[0].length; return env[m[1]] ?? '' }
    if (line[i + 1] === '?') { i += 2; return String(env['?'] ?? 0) }
    i += 1
    return '$'
  }
  while (i < line.length) {
    const ch = line[i]
    if (ch === ' ' || ch === '\t') { push(); i++; continue }
    if (ch === "'") {
      const j = line.indexOf("'", i + 1)
      const end = j < 0 ? line.length : j
      add(line.slice(i + 1, end), true); i = end + 1; continue
    }
    if (ch === '"') {
      i++
      add('', true)
      while (i < line.length && line[i] !== '"') {
        if (line[i] === '\\' && '"\\$`'.includes(line[i + 1])) { add(line[i + 1]); i += 2 }
        else if (line[i] === '$') add(readVar())
        else { add(line[i]); i++ }
      }
      i++; continue
    }
    if (ch === '\\') { add(line[i + 1] ?? '', true); i += 2; continue }
    if (ch === '$') { add(readVar()); continue }
    if (ch === '#' && !cur) break
    if (ch === '|' || ch === '&' || ch === ';' || ch === '>' || ch === '<') {
      push()
      const two = line.slice(i, i + 2)
      if (['||', '&&', '>>'].includes(two)) { toks.push({ t: 'op', v: two }); i += 2 }
      else { toks.push({ t: 'op', v: ch }); i++ }
      continue
    }
    if (ch === '~' && !cur && (i + 1 >= line.length || ' /'.includes(line[i + 1]))) { add(home); i++; continue }
    if (ch === '*' || ch === '?') { add(ch); cur.glob = true; i++; continue }
    add(ch); i++
  }
  push()
  return toks
}

function globToRe(pat) {
  return new RegExp('^' + pat.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.').replace(/\[!/g, '[^') + '$')
}

const lines = (s) => { const a = s.split('\n'); if (a[a.length - 1] === '') a.pop(); return a }
const nl = (s) => (s && !s.endsWith('\n') ? s + '\n' : s)

/* split flags like -la into a set, and return the non-flag arguments */
function flags(args, withValue = '') {
  const f = {}; const rest = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--') { rest.push(...args.slice(i + 1)); break }
    if (a.startsWith('--') && a.length > 2) { f[a.slice(2)] = true; continue }
    if (a.startsWith('-') && a.length > 1 && !/^-\d+$/.test(a)) {
      for (let j = 1; j < a.length; j++) {
        const ch = a[j]
        if (withValue.includes(ch)) { f[ch] = a.slice(j + 1) || args[++i]; break }
        f[ch] = true
      }
      continue
    }
    rest.push(a)
  }
  return [f, rest]
}

/* ---------- the shell ---------- */

export class Shell {
  constructor(machine, net, user) {
    this.net = net
    this.history = []
    this.pending = null
    this.frames = []
    this.pushFrame(machine, user || Object.keys(machine.users).find((u) => u !== 'root') || 'root')
  }

  pushFrame(m, user, ruser, keepCwd) {
    const home = m.users[user]?.home || '/'
    const prev = this.frames[this.frames.length - 1]
    this.frames.push({
      m, user, ruser: ruser || user,
      cwd: keepCwd && prev ? prev.cwd : m.get(home) ? home : '/',
      env: { PATH: DEFAULT_PATH, HOME: home, USER: user, SHELL: '/bin/bash', ...(m.spec.env || {}), ...(keepCwd && prev ? { PATH: prev.env.PATH } : {}) },
    })
  }

  get f() { return this.frames[this.frames.length - 1] }

  prompt() {
    if (this.pending) return this.pending.prompt
    const f = this.f
    const home = f.m.users[f.user]?.home
    const cwd = home && (f.cwd === home || f.cwd.startsWith(home + '/')) ? '~' + f.cwd.slice(home.length) : f.cwd
    return `${f.user}@${f.m.host}:${cwd}${f.user === 'root' ? '#' : '$'} `
  }

  get secret() { return !!(this.pending && this.pending.secret) }

  ask(prompt, cb, secret = false) { this.pending = { prompt, cb, secret } }

  /* run one line typed by the learner; returns text to print */
  async run(line) {
    if (this.pending) {
      const p = this.pending
      this.pending = null
      return (await p.cb(line)) || ''
    }
    if (line.trim()) this.history.push(line)
    const f = this.f
    const r = await this.evalLine(line, { user: f.user, ruser: f.ruser })
    await this.tickCron(f.m)
    return r.out
  }

  /* run a line on a machine as a user without an interactive session
     (used by "servers" in web labs to simulate command execution) */
  static async runOn(machine, net, user, line, cwd) {
    const sh = new Shell(machine, net, user)
    if (cwd) sh.f.cwd = cwd
    const r = await sh.evalLine(line, { user, ruser: user })
    return r.out
  }

  async tickCron(m) {
    for (const job of m.cron) {
      job.n++
      if (job.n % job.every === 0) {
        const sh = new Shell(m, this.net, job.user)
        try { await sh.evalLine(job.cmd, { user: job.user, ruser: job.user }) } catch { /* cron is silent */ }
      }
    }
  }

  async substitute(line, who) {
    // $(...) and `...` outside single quotes
    let out = ''; let i = 0; let sq = false
    while (i < line.length) {
      const ch = line[i]
      if (ch === "'" ) { sq = !sq; out += ch; i++; continue }
      if (!sq && ch === '$' && line[i + 1] === '(') {
        let depth = 1; let j = i + 2
        while (j < line.length && depth) { if (line[j] === '(') depth++; else if (line[j] === ')') depth--; j++ }
        const inner = line.slice(i + 2, j - 1)
        const r = await this.evalLine(inner, who)
        out += r.out.replace(/\n+$/, '').replace(/\n/g, ' '); i = j; continue
      }
      if (!sq && ch === '`') {
        const j = line.indexOf('`', i + 1)
        if (j > 0) {
          const r = await this.evalLine(line.slice(i + 1, j), who)
          out += r.out.replace(/\n+$/, '').replace(/\n/g, ' '); i = j + 1; continue
        }
      }
      out += ch; i++
    }
    return out
  }

  async evalLine(line, who) {
    const f = this.f
    let quietErr = false; let mergeErr = false
    line = line.replace(/2>\s*&1/g, () => { mergeErr = true; return '' })
      .replace(/2>\s*\/dev\/null/g, () => { quietErr = true; return '' })
      .replace(/&>\s*\/dev\/null/g, () => { quietErr = true; return '> /dev/null' })
    if (/\$\(|`/.test(line)) line = await this.substitute(line, who)
    const toks = tokenize(line, f.env, f.env.HOME || '/')
    // glob expansion
    const expanded = []
    for (const t of toks) {
      if (t.t === 'w' && t.glob) {
        const full = normPath(t.v, f.cwd)
        const re = globToRe(basename(full))
        const hits = f.m.children(dirname(full)).filter((p) => re.test(basename(p)) && !basename(p).startsWith('.'))
        if (hits.length) { for (const h of hits) expanded.push({ t: 'w', v: t.v.includes('/') ? (t.v.startsWith('/') ? h : dirname(t.v) + '/' + basename(h)) : basename(h) }); continue }
      }
      expanded.push(t)
    }
    // split into pipelines joined by ; && ||
    const seq = [[]]; const joins = []
    for (const t of expanded) {
      if (t.t === 'op' && [';', '&&', '||', '&'].includes(t.v)) { joins.push(t.v); seq.push([]) } else seq[seq.length - 1].push(t)
    }
    let out = ''; let code = 0
    for (let s = 0; s < seq.length; s++) {
      if (s > 0 && ((joins[s - 1] === '&&' && code !== 0) || (joins[s - 1] === '||' && code === 0))) continue
      if (!seq[s].length) continue
      const cmds = [[]]
      for (const t of seq[s]) { if (t.t === 'op' && t.v === '|') cmds.push([]); else cmds[cmds.length - 1].push(t) }
      let stdin = ''
      for (let k = 0; k < cmds.length; k++) {
        const argv = []; let redirect = null; let inFile = null
        for (let x = 0; x < cmds[k].length; x++) {
          const t = cmds[k][x]
          if (t.t === 'op' && (t.v === '>' || t.v === '>>')) { redirect = { file: cmds[k][++x]?.v, append: t.v === '>>' }; continue }
          if (t.t === 'op' && t.v === '<') { inFile = cmds[k][++x]?.v; continue }
          argv.push(t.v)
        }
        const errs = []
        let res = ''
        code = 0
        try {
          if (inFile) stdin = f.m.read(who.user, normPath(inFile, f.cwd))
          if (argv.length) res = (await this.exec(argv, stdin, who, errs)) || ''
        } catch (e) {
          if (!(e instanceof ShErr)) throw e
          errs.push(`${argv[0] || 'sh'}: ${e.message}`)
          code = e.code || 1
        }
        if (errs.length && !res && !code) code = 1
        const errText = quietErr ? '' : errs.map((e) => e + '\n').join('')
        if (mergeErr) res = errText + res; else out += errText
        if (redirect) {
          try {
            if (!redirect.file) throw new ShErr('syntax error near unexpected token `newline\'')
            f.m.write(who.user, normPath(redirect.file, this.f.cwd), res, redirect.append)
          } catch (e) { out += quietErr ? '' : `sh: ${e.message}\n`; code = 1 }
          res = ''
        }
        stdin = res
      }
      out += nl(stdin)
      f.env['?'] = code
    }
    return { out, code }
  }

  /* find the file a command name refers to */
  which(name, who) {
    const f = this.f
    if (name.includes('/')) return normPath(name, f.cwd)
    for (const d of (f.env.PATH || '').split(':')) {
      if (!d) continue
      const p = normPath(name, normPath(d, f.cwd))
      const n = f.m.get(p)
      if (n && n.type === 'f') return p
    }
    return null
  }

  async exec(argv, stdin, who, errs, builtinOnly) {
    const f = this.f
    const m = f.m
    const name = argv[0]
    if (/^\w+=/.test(name) && argv.length === 1) { const i = name.indexOf('='); f.env[name.slice(0, i)] = name.slice(i + 1); return '' }
    const path = builtinOnly ? null : this.which(name, who)
    let run = who
    let impl = null
    if (path) {
      const node = m.get(path)
      if (!node && BUILTINS[basename(path)] && /^\/(usr\/)?(local\/)?s?bin$/.test(dirname(path))) {
        return this.exec([basename(path), ...argv.slice(1)], stdin, who, errs, true)
      }
      if (!node) throw Object.assign(new ShErr('No such file or directory'), { code: 127 })
      if (node.type === 'd') throw Object.assign(new ShErr('Is a directory'), { code: 126 })
      if (!m.canReach(who.user, path) || !m.can(who.user, node, 1) || (who.user === 'root' && !(node.mode & 0o111))) throw Object.assign(new ShErr('Permission denied'), { code: 126 })
      if (node.mode & 0o4000) run = { user: node.owner, ruser: who.ruser }
      if (m.bins[path]) impl = (c, a) => m.bins[path](c, a)
      else if (node.content.startsWith('#!')) impl = (c) => this.runScript(node.content, c.who)
      else if (BUILTINS[basename(path)]) impl = BUILTINS[basename(path)]
      else throw Object.assign(new ShErr('cannot execute binary file: Exec format error'), { code: 126 })
    } else if (BUILTINS[name] && !name.includes('/')) {
      impl = BUILTINS[name]
    } else {
      throw Object.assign(new ShErr('command not found'), { code: 127 })
    }
    const sh = this
    const c = {
      sh, m, net: this.net, who: run, user: run.user, ruser: run.ruser, stdin, argv0: name,
      get cwd() { return sh.f.cwd }, get env() { return sh.f.env },
      err: (msg) => errs.push(msg),
      path: (p) => normPath(p, sh.f.cwd),
      read: (p) => m.read(run.user, normPath(p, sh.f.cwd)),
      run: async (line) => (await sh.evalLine(line, run)).out,
    }
    return impl(c, argv.slice(1))
  }

  async runScript(content, who) {
    let out = ''
    for (const raw of content.split('\n')) {
      const l = raw.trim()
      if (!l || l.startsWith('#')) continue
      out += (await this.evalLine(l, who)).out
    }
    return out
  }

  /* tab completion: returns { line } or { options } */
  complete(line) {
    const f = this.f
    const m = line.match(/(\S*)$/)
    const word = m[1]
    const first = line.trim() === word
    let options
    if (first && !word.includes('/')) {
      options = Object.keys(BUILTINS).filter((n) => n.startsWith(word))
    } else {
      const full = word.endsWith('/') ? normPath(word, f.cwd) + '/x' : normPath(word || 'x', f.cwd)
      const dir = dirname(full)
      const base = word.endsWith('/') || !word ? '' : basename(full)
      const pre = word.slice(0, word.length - base.length)
      options = f.m.children(dir).filter((p) => basename(p).startsWith(base)).map((p) => pre + basename(p) + (f.m.get(p).type === 'd' ? '/' : ''))
    }
    if (options.length === 1) return { line: line.slice(0, line.length - word.length) + options[0] + (options[0].endsWith('/') ? '' : ' ') }
    return { options }
  }
}

/* ---------- commands ---------- */

function fmtLs(m, path, name) {
  const n = m.get(path)
  const size = n.type === 'd' ? 4096 : n.content.length
  return `${modeString(n)} 1 ${n.owner.padEnd(8)} ${n.group.padEnd(8)} ${String(size).padStart(6)} Jan 12 09:14 ${name}`
}

function textInput(c, files) {
  if (!files.length) return [['', c.stdin]]
  return files.map((p) => [p, c.read(p)])
}

function resolveHost(c, name) {
  return c.net.resolve(name, c.m.ip)
}

const BUILTINS = {
  help: () => `Simulated lab shell. Commands you can use:
  files     ls cd pwd cat head tail less file stat strings find grep wc sort uniq cut tr rev base64 xxd
  edit      echo printf touch mkdir rm cp mv chmod chown   (use > and >> to write files)
  identity  whoami id sudo su ssh exit
  system    ps env export uname hostname history which getcap crontab ss date
  network   ping dig nslookup nmap nc curl
  shell     pipes |  ;  &&  >  >>  2>/dev/null  $VAR  $(cmd)  Tab completes, Up recalls
Tip: most commands accept the common flags (ls -la, grep -rn, find -perm ...).`,

  pwd: (c) => c.cwd,
  whoami: (c) => c.user,
  hostname: (c) => c.m.host,
  date: () => new Date().toString(),
  true: () => '',
  sleep: () => '',
  clear: () => '\x1bclear',
  uname: (c, a) => (a.join('').includes('a') ? c.m.uname : a.join('').includes('r') ? c.m.uname.split(' ')[2] : 'Linux'),
  history: (c) => c.sh.history.map((h, i) => `${String(i + 1).padStart(4)}  ${h}`).join('\n'),

  id: (c, a) => {
    const name = a[0] || c.ruser
    const u = c.m.users[name]
    if (!u) throw new ShErr(`'${name}': no such user`)
    let s = `uid=${u.uid}(${name}) gid=${u.uid}(${name})`
    if (!a[0] && c.user !== c.ruser) s += ` euid=${c.m.users[c.user].uid}(${c.user})`
    return s + ` groups=${u.groups.map((g) => `${c.m.users[g]?.uid ?? 100 + g.length}(${g})`).join(',')}`
  },

  cd: (c, a) => {
    const target = a[0] === '-' ? (c.env.OLDPWD || c.cwd) : c.path(a[0] || c.env.HOME || '/')
    const n = c.m.get(target)
    if (!n) throw new ShErr(`${a[0]}: No such file or directory`)
    if (n.type !== 'd') throw new ShErr(`${a[0]}: Not a directory`)
    if (!c.m.canReach(c.user, target) || !c.m.can(c.user, n, 1)) throw new ShErr(`${a[0]}: Permission denied`)
    c.env.OLDPWD = c.cwd
    c.sh.f.cwd = target
    return ''
  },

  ls: (c, a) => {
    const [f, rest] = flags(a)
    const targets = rest.length ? rest : ['.']
    const out = []
    for (const t of targets) {
      const p = c.path(t)
      const n = c.m.get(p)
      if (!n) { c.err(`ls: cannot access '${t}': No such file or directory`); continue }
      if (n.type === 'f' || f.d) { out.push(f.l ? fmtLs(c.m, p, t) : t); continue }
      if (!c.m.canReach(c.user, p + '/x') || !c.m.can(c.user, n, 4)) { c.err(`ls: cannot open directory '${t}': Permission denied`); continue }
      if (targets.length > 1) out.push(`${t}:`)
      let kids = c.m.children(p)
      if (!f.a && !f.A) kids = kids.filter((k) => !basename(k).startsWith('.'))
      if (f.l) {
        out.push(`total ${kids.length * 4}`)
        if (f.a) { out.push(fmtLs(c.m, p, '.')); out.push(fmtLs(c.m, dirname(p), '..')) }
        for (const k of kids) out.push(fmtLs(c.m, k, basename(k)))
      } else {
        out.push([...(f.a ? ['.', '..'] : []), ...kids.map(basename)].join('  '))
      }
    }
    return out.join('\n')
  },

  cat: (c, a) => {
    const [, rest] = flags(a)
    let out = ''
    for (const [p, text] of safeInputs(c, rest, 'cat')) out += text
    return out
  },
  less: (c, a) => BUILTINS.cat(c, a),
  more: (c, a) => BUILTINS.cat(c, a),

  head: (c, a) => {
    const [f, rest] = flags(a, 'n')
    const n = Number(f.n || (a.find((x) => /^-\d+$/.test(x)) || '-10').slice(1))
    return safeInputs(c, rest.filter((x) => !/^-\d+$/.test(x)), 'head').map(([, t]) => lines(t).slice(0, n).join('\n')).join('\n')
  },
  tail: (c, a) => {
    const [f, rest] = flags(a, 'n')
    const n = Number(f.n || (a.find((x) => /^-\d+$/.test(x)) || '-10').slice(1))
    return safeInputs(c, rest.filter((x) => !/^-\d+$/.test(x)), 'tail').map(([, t]) => lines(t).slice(-n).join('\n')).join('\n')
  },

  wc: (c, a) => {
    const [f, rest] = flags(a)
    return safeInputs(c, rest, 'wc').map(([p, t]) => {
      const l = lines(t).length; const w = t.split(/\s+/).filter(Boolean).length
      const v = f.l ? l : f.w ? w : f.c ? t.length : `${l} ${w} ${t.length}`
      return p ? `${v} ${p}` : String(v)
    }).join('\n')
  },

  sort: (c, a) => {
    const [f, rest] = flags(a)
    let ls = safeInputs(c, rest, 'sort').flatMap(([, t]) => lines(t))
    ls.sort(f.n ? (x, y) => parseFloat(x) - parseFloat(y) : undefined)
    if (f.r) ls.reverse()
    if (f.u) ls = [...new Set(ls)]
    return ls.join('\n')
  },
  uniq: (c, a) => {
    const [f, rest] = flags(a)
    const ls = safeInputs(c, rest, 'uniq').flatMap(([, t]) => lines(t))
    const out = []
    for (const l of ls) { const last = out[out.length - 1]; if (last && last[0] === l) last[1]++; else out.push([l, 1]) }
    return out.map(([l, n]) => (f.c ? `${String(n).padStart(7)} ${l}` : l)).join('\n')
  },
  cut: (c, a) => {
    const [f, rest] = flags(a, 'dfc')
    const d = f.d ?? '\t'
    const pick = (arr, spec) => spec.split(',').flatMap((s) => {
      const [x, y] = s.split('-')
      if (y === undefined) return [arr[Number(x) - 1]]
      return arr.slice(Number(x || 1) - 1, y ? Number(y) : undefined)
    }).filter((v) => v !== undefined)
    return safeInputs(c, rest, 'cut').flatMap(([, t]) => lines(t)).map((l) => (f.c ? pick([...l], f.c).join('') : pick(l.split(d), f.f || '1').join(d))).join('\n')
  },
  tr: (c, a) => {
    const [f, rest] = flags(a)
    const expand = (s) => (s || '').replace(/(\w)-(\w)/g, (_, x, y) => { let r = ''; for (let i = x.charCodeAt(0); i <= y.charCodeAt(0); i++) r += String.fromCharCode(i); return r }).replace(/\\n/g, '\n')
    const from = expand(rest[0]); const to = expand(rest[1])
    return [...c.stdin].map((ch) => { const i = from.indexOf(ch); if (i < 0) return ch; return f.d ? '' : to[Math.min(i, to.length - 1)] ?? ch }).join('')
  },
  rev: (c, a) => safeInputs(c, a, 'rev').flatMap(([, t]) => lines(t)).map((l) => [...l].reverse().join('')).join('\n'),

  base64: (c, a) => {
    const [f, rest] = flags(a)
    const t = safeInputs(c, rest, 'base64').map(([, x]) => x).join('')
    try {
      if (f.d || f.D || f.decode) return decodeURIComponent(escape(atob(t.replace(/\s+/g, ''))))
      return btoa(unescape(encodeURIComponent(t)))
    } catch { throw new ShErr('invalid input') }
  },
  xxd: (c, a) => {
    const t = safeInputs(c, a.filter((x) => !x.startsWith('-')), 'xxd').map(([, x]) => x).join('')
    const out = []
    for (let i = 0; i < Math.min(t.length, 512); i += 16) {
      const chunk = t.slice(i, i + 16)
      const hex = [...chunk].map((ch) => ch.charCodeAt(0).toString(16).padStart(2, '0')).join('').replace(/(.{4})/g, '$1 ')
      out.push(`${i.toString(16).padStart(8, '0')}: ${hex.padEnd(40)} ${chunk.replace(/[^\x20-\x7e]/g, '.')}`)
    }
    return out.join('\n')
  },

  echo: (c, a) => {
    let n = false; let e = false
    while (a[0] === '-n' || a[0] === '-e' || a[0] === '-ne' || a[0] === '-en') { if (a[0].includes('n')) n = true; if (a[0].includes('e')) e = true; a = a.slice(1) }
    let s = a.join(' ')
    if (e) s = s.replace(/\\n/g, '\n').replace(/\\t/g, '\t')
    return n ? s : s + '\n'
  },
  printf: (c, a) => (a[0] || '').replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/%s/g, () => a.splice(1, 1)[0] ?? ''),

  env: (c) => Object.entries(c.env).filter(([k]) => k !== '?').map(([k, v]) => `${k}=${v}`).join('\n'),
  printenv: (c, a) => (a[0] ? c.env[a[0]] ?? '' : BUILTINS.env(c)),
  export: (c, a) => { for (const x of a) { const i = x.indexOf('='); if (i > 0) c.env[x.slice(0, i)] = x.slice(i + 1) } return '' },
  unset: (c, a) => { for (const x of a) delete c.env[x]; return '' },

  which: (c, a) => a.map((n) => c.sh.which(n) || (BUILTINS[n] ? `/usr/bin/${n}` : null)).filter(Boolean).join('\n'),

  file: (c, a) => a.map((t) => {
    const p = c.path(t); const n = c.m.get(p)
    if (!n) return `${t}: cannot open (No such file or directory)`
    if (n.type === 'd') return `${t}: directory`
    const s = c.m.read(c.user, p)
    if (n.kind) return `${t}: ${n.kind}`
    if (s.startsWith('\x7fELF') || c.m.bins[p]) return `${t}: ${n.mode & 0o4000 ? 'setuid ' : ''}ELF 64-bit LSB pie executable, x86-64, dynamically linked, not stripped`
    if (s.startsWith('#!')) return `${t}: ${s.split('\n')[0].slice(2).trim()} script, ASCII text executable`
    if (!s) return `${t}: empty`
    if (s.startsWith('-----BEGIN')) return `${t}: PEM ${/PRIVATE/.test(s) ? 'private key' : 'certificate'}`
    if (/^[\x09\x0a\x0d\x20-\x7e]*$/.test(s)) return `${t}: ASCII text`
    return `${t}: data`
  }).join('\n'),

  strings: (c, a) => safeInputs(c, a.filter((x) => !x.startsWith('-')), 'strings').flatMap(([, t]) => t.match(/[\x20-\x7e]{4,}/g) || []).join('\n'),

  stat: (c, a) => a.map((t) => {
    const p = c.path(t); const n = c.m.get(p)
    if (!n) throw new ShErr(`cannot stat '${t}': No such file or directory`)
    return `  File: ${t}\n  Size: ${n.type === 'd' ? 4096 : n.content.length}\t${n.type === 'd' ? 'directory' : 'regular file'}\nAccess: (${(n.mode & 0o7777).toString(8).padStart(4, '0')}/${modeString(n)})  Uid: (${c.m.users[n.owner]?.uid ?? '?'}/${n.owner})  Gid: (${n.group})`
  }).join('\n'),

  touch: (c, a) => { for (const t of a) { const p = c.path(t); if (!c.m.get(p)) c.m.write(c.user, p, '') } return '' },
  mkdir: (c, a) => {
    const [f, rest] = flags(a)
    for (const t of rest) {
      const p = c.path(t)
      if (c.m.get(p)) { if (!f.p) throw new ShErr(`cannot create directory '${t}': File exists`); continue }
      const parent = c.m.get(dirname(p))
      if (!parent && !f.p) throw new ShErr(`cannot create directory '${t}': No such file or directory`)
      let anc = dirname(p); while (!c.m.get(anc)) anc = dirname(anc)
      if (!c.m.can(c.user, c.m.get(anc), 2)) throw new ShErr(`cannot create directory '${t}': Permission denied`)
      c.m.mkdirp(p, c.user)
    }
    return ''
  },
  rm: (c, a) => {
    const [f, rest] = flags(a)
    for (const t of rest) {
      const p = c.path(t); const n = c.m.get(p)
      if (!n) { if (!f.f) c.err(`rm: cannot remove '${t}': No such file or directory`); continue }
      if (n.type === 'd' && !f.r && !f.R) { c.err(`rm: cannot remove '${t}': Is a directory`); continue }
      if (!c.m.can(c.user, c.m.get(dirname(p)), 2)) { c.err(`rm: cannot remove '${t}': Permission denied`); continue }
      c.m.remove(p)
    }
    return ''
  },
  cp: (c, a) => {
    const [, rest] = flags(a)
    if (rest.length < 2) throw new ShErr('missing file operand')
    const src = c.path(rest[0]); let dst = c.path(rest[1])
    const content = c.m.read(c.user, src)
    if (c.m.get(dst)?.type === 'd') dst += '/' + basename(src)
    const existed = !!c.m.get(dst)
    c.m.write(c.user, dst, content)
    if (!existed) c.m.get(dst).mode = c.m.get(src).mode & 0o777
    return ''
  },
  mv: (c, a) => {
    const [, rest] = flags(a)
    if (rest.length < 2) throw new ShErr('missing file operand')
    const src = c.path(rest[0]); let dst = c.path(rest[1])
    const n = c.m.get(src)
    if (!n) throw new ShErr(`cannot stat '${rest[0]}': No such file or directory`)
    if (n.type === 'd') throw new ShErr('moving directories is not supported in this simulator')
    if (c.m.get(dst)?.type === 'd') dst += '/' + basename(src)
    if (!c.m.can(c.user, c.m.get(dirname(src)), 2) || !c.m.can(c.user, c.m.get(dirname(dst)), 2)) throw new ShErr(`cannot move '${rest[0]}': Permission denied`)
    c.m.fs.delete(src); c.m.fs.set(dst, n)
    return ''
  },

  chmod: (c, a) => {
    const [spec, ...targets] = a.filter((x) => x !== '-R')
    for (const t of targets) {
      const p = c.path(t); const n = c.m.get(p)
      if (!n) throw new ShErr(`cannot access '${t}': No such file or directory`)
      if (c.user !== 'root' && n.owner !== c.user) throw new ShErr(`changing permissions of '${t}': Operation not permitted`)
      if (/^[0-7]{3,4}$/.test(spec)) { n.mode = parseInt(spec, 8); continue }
      for (const part of spec.split(',')) {
        const mm = part.match(/^([ugoa]*)([+-=])([rwxst]+)$/)
        if (!mm) throw new ShErr(`invalid mode: '${spec}'`)
        const who = mm[1] || 'a'
        let bits = 0
        for (const w of who === 'a' ? 'ugo' : who) {
          const shift = { u: 6, g: 3, o: 0 }[w]
          if (mm[3].includes('r')) bits |= 4 << shift
          if (mm[3].includes('w')) bits |= 2 << shift
          if (mm[3].includes('x')) bits |= 1 << shift
          if (mm[3].includes('s') && w === 'u') bits |= 0o4000
          if (mm[3].includes('s') && w === 'g') bits |= 0o2000
        }
        if (mm[3].includes('t')) bits |= 0o1000
        n.mode = mm[2] === '+' ? n.mode | bits : mm[2] === '-' ? n.mode & ~bits : bits
      }
    }
    return ''
  },
  chown: (c, a) => {
    if (c.user !== 'root') throw new ShErr('changing ownership: Operation not permitted')
    const [o, g] = a[0].split(':')
    for (const t of a.slice(1)) { const n = c.m.get(c.path(t)); if (!n) throw new ShErr(`cannot access '${t}'`); n.owner = o; if (g) n.group = g }
    return ''
  },

  grep: (c, a) => {
    const [f, rest] = flags(a, 'eAB')
    const pat = f.e || rest.shift()
    if (pat === undefined) throw new ShErr('usage: grep [-rinvlcE] PATTERN [FILE...]')
    let re
    try { re = new RegExp(f.F ? pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : f.E || f.P ? pat : pat.replace(/\\\|/g, '|').replace(/\\([()+?{}])/g, '$1'), f.i ? 'i' : '') } catch { throw new ShErr(`invalid regular expression: ${pat}`) }
    let files = []
    const recursive = f.r || f.R
    if (!rest.length && recursive) rest.push('.')
    for (const t of rest) {
      const p = c.path(t); const n = c.m.get(p)
      if (!n) { c.err(`grep: ${t}: No such file or directory`); continue }
      if (n.type === 'd') {
        if (!recursive) { c.err(`grep: ${t}: Is a directory`); continue }
        for (const d of c.m.descendants(p)) if (c.m.get(d).type === 'f') files.push([t.replace(/\/$/, '') + d.slice(p === '/' ? 0 : p.length), d])
      } else files.push([t, p])
    }
    const showName = files.length > 1 || recursive
    const out = []
    const scan = (label, text) => {
      let count = 0
      lines(text).forEach((l, i) => {
        if (re.test(l) === !f.v) {
          count++
          if (!f.l && !f.c) out.push((showName && label ? label + ':' : '') + (f.n ? i + 1 + ':' : '') + (f.o ? l.match(re)[0] : l))
        }
      })
      if (f.l && count) out.push(label)
      if (f.c) out.push((showName && label ? label + ':' : '') + count)
    }
    if (!rest.length) scan('', c.stdin)
    for (const [label, p] of files) {
      try { scan(label, c.m.read(c.user, p)) } catch (e) { c.err(`grep: ${label}: Permission denied`) }
    }
    return out.join('\n')
  },

  find: async (c, a) => {
    const roots = []
    let i = 0
    while (i < a.length && !a[i].startsWith('-') && a[i] !== '(' && a[i] !== '!') roots.push(a[i++])
    if (!roots.length) roots.push('.')
    const tests = []; let exec = null; let maxdepth = Infinity
    for (; i < a.length; i++) {
      const k = a[i]
      const next = () => a[++i]
      if (k === '-name' || k === '-iname') { const re = new RegExp(globToRe(next()).source, k === '-iname' ? 'i' : ''); tests.push((p) => re.test(basename(p))) }
      else if (k === '-path') { const re = globToRe(next()); tests.push((p, n, shown) => re.test(shown)) }
      else if (k === '-type') { const t = next(); tests.push((p, n) => n.type === t) }
      else if (k === '-user') { const u = next(); tests.push((p, n) => n.owner === u) }
      else if (k === '-group') { const g = next(); tests.push((p, n) => n.group === g) }
      else if (k === '-perm') {
        const v = next()
        const bits = parseInt(v.replace(/^[-/]/, '').replace('u=s', '4000').replace('g=s', '2000'), 8)
        if (v.startsWith('-')) tests.push((p, n) => (n.mode & bits) === bits)
        else if (v.startsWith('/')) tests.push((p, n) => (n.mode & bits) !== 0)
        else tests.push((p, n) => (n.mode & 0o7777) === bits)
      }
      else if (k === '-writable') tests.push((p, n) => c.m.can(c.ruser, n, 2))
      else if (k === '-readable') tests.push((p, n) => c.m.can(c.ruser, n, 4))
      else if (k === '-executable') tests.push((p, n) => c.m.can(c.ruser, n, 1))
      else if (k === '-maxdepth') maxdepth = Number(next())
      else if (k === '-size' || k === '-mtime' || k === '-newer' || k === '-mmin') next()
      else if (k === '-exec') { exec = []; while (++i < a.length && a[i] !== ';' && a[i] !== '+') exec.push(a[i]) }
      else if (k === '-print' || k === '-ls' || k === '-o' || k === '-quit') { /* accepted */ }
      else throw new ShErr(`unknown predicate '${k}'`)
    }
    const out = []
    for (const r of roots) {
      const base = c.path(r)
      const root = c.m.get(base)
      if (!root) { c.err(`find: '${r}': No such file or directory`); continue }
      const shown = (p) => (p === base ? r : r.replace(/\/$/, '') + '/' + p.slice(base === '/' ? 1 : base.length + 1))
      const denied = new Set()
      for (const p of [base, ...c.m.descendants(base)]) {
        const n = c.m.get(p)
        const depth = p === base ? 0 : p.slice(base.length).split('/').filter(Boolean).length
        if (depth > maxdepth) continue
        if ([...denied].some((d) => p.startsWith(d + '/'))) continue
        if (n.type === 'd' && !(c.m.can(c.user, n, 4) && c.m.can(c.user, n, 1))) {
          denied.add(p)
          c.err(`find: '${shown(p)}': Permission denied`)
        }
        if (!tests.every((t) => t(p, n, shown(p)))) continue
        if (exec) {
          if (['sh', 'bash', '/bin/sh', '/bin/bash'].includes(exec[0])) { out.push(await BUILTINS.sh(c, exec.slice(1))); break }
          const line = exec.map((x) => (x === '{}' ? `'${shown(p)}'` : /[\s;|&<>$]/.test(x) ? `'${x}'` : x)).join(' ')
          out.push((await c.run(line)).replace(/\n$/, ''))
        } else out.push(shown(p))
      }
    }
    return out.filter((x) => x !== '').join('\n')
  },

  ps: (c, a) => {
    const all = a.join('').replace(/-/g, '').match(/[aex]/)
    const procs = [
      { pid: 1, user: 'root', cmd: '/sbin/init' },
      ...c.m.processes,
      { pid: 4242, user: c.ruser, cmd: '-bash' },
      { pid: 4250, user: c.ruser, cmd: 'ps ' + a.join(' ') },
    ].filter((p) => all || p.user === c.ruser)
    return ['USER         PID COMMAND', ...procs.map((p) => `${p.user.padEnd(10)} ${String(p.pid).padStart(5)} ${p.cmd}`)].join('\n')
  },
  ss: (c) => ['Netid State  Local Address:Port   Process', ...c.m.listening.map((l) => `tcp   LISTEN ${(l.addr || '0.0.0.0') + ':' + l.port}`.padEnd(34) + (l.proc || ''))].join('\n'),
  netstat: (c) => BUILTINS.ss(c),
  ip: (c) => `1: lo: <LOOPBACK,UP>\n    inet 127.0.0.1/8 scope host lo\n2: eth0: <BROADCAST,MULTICAST,UP>\n    inet ${c.m.ip}/24 scope global eth0`,
  ifconfig: (c) => BUILTINS.ip(c),
  getcap: (c, a) => {
    const entries = Object.entries(c.m.caps)
    const roots = a.filter((x) => !x.startsWith('-')).map((x) => c.path(x))
    return entries.filter(([p]) => !roots.length || roots.some((r) => p === r || p.startsWith(r === '/' ? '/' : r + '/'))).map(([p, cap]) => `${p} ${cap}`).join('\n')
  },
  crontab: (c, a) => {
    if (!a.includes('-l')) throw new ShErr('only "crontab -l" is supported here; system jobs live in /etc/crontab and /etc/cron.d')
    const p = `/var/spool/cron/crontabs/${c.user}`
    if (!c.m.get(p)) return `no crontab for ${c.user}`
    return c.m.get(p).content
  },

  sh: async (c, a) => {
    const ci = a.indexOf('-c')
    const priv = a.includes('-p')
    // like real bash: a set-uid shell drops the borrowed identity unless -p is given
    const who = c.user !== c.ruser && !priv ? { user: c.ruser, ruser: c.ruser } : c.who
    if (ci >= 0) return (await c.sh.evalLine(a[ci + 1] || '', who)).out
    const script = a.find((x) => !x.startsWith('-'))
    if (script) return c.sh.runScript(c.read(script), who)
    c.sh.pushFrame(c.m, who.user, who.ruser, true)
    return ''
  },
  bash: (c, a) => BUILTINS.sh(c, a),
  dash: (c, a) => BUILTINS.sh(c, a),

  exit: (c) => {
    if (c.sh.frames.length > 1) { const old = c.sh.frames.pop(); return old.m !== c.sh.f.m ? `Connection to ${old.m.host} closed.` : 'exit' }
    return '(this is the base shell of the lab; there is nothing to exit to)'
  },
  logout: (c) => BUILTINS.exit(c),

  sudo: async (c, a) => {
    const rules = c.m.sudo[c.user] || []
    let as = 'root'
    if (a[0] === '-u') { as = a[1]; a = a.slice(2) }
    if (a[0] === '-l') {
      if (!rules.length) return `Sorry, user ${c.user} may not run sudo on ${c.m.host}.`
      return `User ${c.user} may run the following commands on ${c.m.host}:\n` + rules.map((r) => `    (${r.as || 'root'}) ${r.nopasswd === false ? '' : 'NOPASSWD: '}${r.cmd}`).join('\n')
    }
    if (c.user === 'root') return c.sh.exec(a, c.stdin, { user: as, ruser: as }, [])
    if (!a.length) throw new ShErr('usage: sudo [-l] [-u user] command')
    const full = a[0] === '-i' || a[0] === '-s' || a[0] === 'su' ? 'SHELL' : c.sh.which(a[0]) || `/usr/bin/${a[0]}`
    const rule = rules.find((r) => (r.as || 'root') === as && (r.cmd === 'ALL' || (full !== 'SHELL' && (r.cmd === full || r.cmd.split(' ')[0] === full || basename(r.cmd.split(' ')[0]) === basename(full)))))
    if (!rule) {
      if (!rules.length) throw new ShErr(`${c.user} is not in the sudoers file.  This incident will be reported.`)
      throw new ShErr(`Sorry, user ${c.user} is not allowed to execute '${a.join(' ')}' as ${as} on ${c.m.host}.`)
    }
    const go = async () => {
      if (full === 'SHELL') { c.sh.pushFrame(c.m, as, as, true); return '' }
      const errs = []
      try {
        const out = await c.sh.exec(a, c.stdin, { user: as, ruser: as }, errs)
        return errs.map((e) => e + '\n').join('') + (out || '')
      } catch (e) { if (e instanceof ShErr) return `${a[0]}: ${e.message}\n`; throw e }
    }
    if (rule.nopasswd === false) {
      c.sh.ask(`[sudo] password for ${c.user}: `, async (pw) => (pw === c.m.users[c.user].password ? go() : 'Sorry, try again.\n'), true)
      return ''
    }
    return go()
  },

  su: (c, a) => {
    const target = a.find((x) => !x.startsWith('-')) || 'root'
    if (!c.m.users[target]) throw new ShErr(`user ${target} does not exist`)
    const enter = () => { c.sh.pushFrame(c.m, target, target, !a.includes('-')); return '' }
    if (c.user === 'root') return enter()
    c.sh.ask('Password: ', (pw) => (c.m.users[target].password && pw === c.m.users[target].password ? enter() : 'su: Authentication failure\n'), true)
    return ''
  },

  ssh: (c, a) => {
    const [f, rest] = flags(a, 'pi')
    const dest = rest[0]
    if (!dest) throw new ShErr('usage: ssh [-p port] [-i keyfile] user@host')
    const [user, hostName] = dest.includes('@') ? dest.split('@') : [c.user, dest]
    const port = Number(f.p || 22)
    const found = resolveHost(c, hostName)
    if (!found) throw new ShErr(`Could not resolve hostname ${hostName}: Name or service not known`)
    const p = found.host.ports?.[port]
    if (!p || p.service !== 'ssh') throw new ShErr(`connect to host ${hostName} port ${port}: Connection refused`)
    const target = c.net.machineFor(found.ip)
    if (!target) throw new ShErr(`connect to host ${hostName} port ${port}: Connection refused`)
    const acct = target.users[user]
    const enter = () => { c.sh.pushFrame(target, user, user); return `Welcome to ${target.host}\n` }
    if (f.i) {
      const key = c.read(f.i).trim()
      if (acct && acct.sshKey && acct.sshKey.trim() === key) return enter()
      return `${dest}: Permission denied (publickey).`
    }
    c.sh.ask(`${dest}'s password: `, (pw) => (acct && acct.password && pw === acct.password ? enter() : 'Permission denied, please try again.\n'), true)
    return ''
  },

  ping: (c, a) => {
    const host = a.find((x) => !x.startsWith('-') && isNaN(Number(x)))
    if (!host) throw new ShErr('usage: ping HOST')
    const found = resolveHost(c, host)
    if (!found) throw new ShErr(`${host}: Name or service not known`)
    if (found.host.internal && found.ip !== c.m.ip && !c.net.hosts[c.m.ip]) return `PING ${host} (${found.ip}) 56(84) bytes of data.\n\n--- ${host} ping statistics ---\n3 packets transmitted, 0 received, 100% packet loss`
    return `PING ${host} (${found.ip}) 56(84) bytes of data.\n` + [1, 2, 3].map((n) => `64 bytes from ${found.ip}: icmp_seq=${n} ttl=64 time=0.${40 + n * 7} ms`).join('\n') + `\n\n--- ${host} ping statistics ---\n3 packets transmitted, 3 received, 0% packet loss`
  },

  dig: (c, a) => {
    const dns = c.net.scenario.dns || {}
    const server = a.find((x) => x.startsWith('@'))
    const rest = a.filter((x) => !x.startsWith('@') && !x.startsWith('+') && !x.startsWith('-'))
    const type = (rest.find((x) => /^(a|aaaa|txt|mx|ns|cname|axfr|any)$/i.test(x)) || 'A').toUpperCase()
    const name = rest.find((x) => !/^(a|aaaa|txt|mx|ns|cname|axfr|any)$/i.test(x))
    if (!name) throw new ShErr('usage: dig [@server] NAME [TYPE]')
    const rec = dns[name] || {}
    if (type === 'AXFR') {
      if (!rec.AXFR || (rec.axfrServer && server !== '@' + rec.axfrServer)) return `; <<>> DiG 9.18 <<>> ${a.join(' ')}\n; Transfer failed.`
      return `; <<>> DiG 9.18 <<>> ${a.join(' ')}\n` + rec.AXFR.join('\n')
    }
    let answers = []
    const types = type === 'ANY' ? Object.keys(rec).filter((k) => k !== 'AXFR' && k !== 'axfrServer') : [type]
    for (const t of types) for (const v of rec[t] || []) answers.push(`${name}.\t300\tIN\t${t}\t${v}`)
    if (type === 'A' && !answers.length) { const f = c.net.resolve(name); if (f) answers.push(`${name}.\t300\tIN\tA\t${f.ip}`) }
    return `; <<>> DiG 9.18 <<>> ${a.join(' ')}\n;; ->>HEADER<<- status: ${answers.length ? 'NOERROR' : 'NXDOMAIN'}\n\n;; ANSWER SECTION:\n${answers.join('\n')}`
  },
  nslookup: (c, a) => {
    const f = c.net.resolve(a[0])
    return f ? `Name:\t${a[0]}\nAddress: ${f.ip}` : `** server can't find ${a[0]}: NXDOMAIN`
  },
  host: (c, a) => { const f = c.net.resolve(a[0]); return f ? `${a[0]} has address ${f.ip}` : `Host ${a[0]} not found: 3(NXDOMAIN)` },

  nmap: (c, a) => {
    const [f, rest] = flags(a, 'pT')
    const allPorts = a.includes('-p-') || f.p === '-'
    const want = f.p && f.p !== '-' && f.p !== true ? new Set(String(f.p).split(',').flatMap((s) => { const [x, y] = s.split('-').map(Number); if (!y) return [x]; const r = []; for (let n = x; n <= Math.min(y, x + 70000); n++) r.push(n); return r })) : null
    const versions = f.s === true ? a.some((x) => /^-s\w*V/.test(x)) || f.A : f.A
    const showVer = versions || a.includes('-sV') || a.includes('-A')
    const target = rest[0]
    if (!target) throw new ShErr('usage: nmap [-sV] [-p PORTS | -p-] TARGET')
    let targets = []
    const cidr = target.match(/^(\d+\.\d+\.\d+)\.\d+\/24$/)
    if (cidr) targets = Object.keys(c.net.hosts).filter((ip) => ip.startsWith(cidr[1] + '.')).map((ip) => ({ ip, host: c.net.hosts[ip] }))
    else { const one = resolveHost(c, target); if (one) targets = [one] }
    const reachable = (t) => !(t.host.internal && !c.net.hosts[c.m.ip]) || t.ip === c.m.ip
    const out = [`Starting Nmap 7.94 ( https://nmap.org )`]
    let up = 0
    for (const t of targets) {
      if (!reachable(t)) continue
      up++
      out.push(`Nmap scan report for ${(t.host.names || [])[0] ? `${t.host.names[0]} (${t.ip})` : t.ip}`, 'Host is up (0.00042s latency).')
      const ports = Object.entries(t.host.ports || {}).map(([n, p]) => [Number(n), p])
        .filter(([n, p]) => !(p.localOnly && t.ip !== c.m.ip))
        .filter(([n, p]) => (want ? want.has(n) : allPorts ? true : !p.hidden && n <= 10000))
        .sort((x, y) => x[0] - y[0])
      if (!ports.length) { out.push(`All ${want ? want.size : allPorts ? 65535 : 1000} scanned ports are closed`, ''); continue }
      out.push(`PORT      STATE SERVICE${showVer ? '     VERSION' : ''}`)
      for (const [n, p] of ports) out.push(`${(n + '/tcp').padEnd(9)} open  ${(p.service || 'unknown').padEnd(11)}${showVer ? ' ' + (p.version || '') : ''}`)
      out.push('')
    }
    if (!up) out.push('Note: Host seems down. If it is really up, but blocking our ping probes, try -Pn')
    out.push(`Nmap done: ${cidr ? 256 : 1} IP address${cidr ? 'es' : ''} (${up} host${up === 1 ? '' : 's'} up) scanned`)
    return out.join('\n')
  },

  nc: async (c, a) => {
    const [f, rest] = flags(a, 'p')
    if (f.l) return 'Listening is not available in this simulator, so nothing can connect back to it.'
    const [hostName, portStr] = rest
    const found = hostName && resolveHost(c, hostName)
    const p = found && found.host.ports?.[Number(portStr)]
    // an internal host is only reachable from a machine that is itself on the network
    const unreachable = found && found.host.internal && found.ip !== c.m.ip && !c.net.hosts[c.m.ip]
    if (unreachable) throw new ShErr(`connect to ${hostName} port ${portStr} (tcp) failed: Connection timed out`)
    if (!p || (p.localOnly && found.ip !== c.m.ip)) throw new ShErr(`connect to ${hostName} port ${portStr} (tcp) failed: Connection refused`)
    if (f.z) return `Connection to ${hostName} ${portStr} port [tcp/${p.service || '*'}] succeeded!`
    if (p.nc) return p.nc(c.stdin, c.net)
    return p.banner || (p.version ? p.version : '') || `(connected to ${hostName}:${portStr}, but the service sent nothing)`
  },

  curl: async (c, a) => {
    const headers = {}; let method = null; let body = null; let url = null
    let show = false; let headOnly = false; let verbose = false; let follow = false; let outFile = null
    for (let i = 0; i < a.length; i++) {
      const k = a[i]
      const next = () => a[++i]
      if (k === '-X' || k === '--request') method = next()
      else if (k === '-H' || k === '--header') { const h = next(); const j = h.indexOf(':'); headers[h.slice(0, j).trim().toLowerCase()] = h.slice(j + 1).trim() }
      else if (k === '-d' || k === '--data' || k === '--data-raw' || k === '--data-binary') body = body ? body + '&' + next() : next()
      else if (k === '--data-urlencode') { const v = next(); const j = v.indexOf('='); const enc = j < 0 ? encodeURIComponent(v) : v.slice(0, j + 1) + encodeURIComponent(v.slice(j + 1)); body = body ? body + '&' + enc : enc }
      else if (k === '--json') { body = next(); headers['content-type'] = 'application/json' }
      else if (k === '-b' || k === '--cookie') headers.cookie = next()
      else if (k === '-A' || k === '--user-agent') headers['user-agent'] = next()
      else if (k === '-e' || k === '--referer') headers.referer = next()
      else if (k === '-u' || k === '--user') headers.authorization = 'Basic ' + btoa(next())
      else if (k === '-o' || k === '--output') outFile = next()
      else if (k === '-i' || k === '--include') show = true
      else if (k === '-I' || k === '--head') { headOnly = true; method = method || 'HEAD' }
      else if (k === '-L' || k === '--location') follow = true
      else if (k === '-v' || k === '--verbose') verbose = true
      else if (/^-[sSkLiv]+$/.test(k)) { if (k.includes('L')) follow = true; if (k.includes('i')) show = true; if (k.includes('v')) verbose = true }
      else if (k === '-c' || k === '--cookie-jar' || k === '-m' || k === '--max-time') next()
      else if (!k.startsWith('-')) url = k
    }
    if (!url) throw new ShErr('no URL specified')
    if (body != null && !headers['content-type']) headers['content-type'] = 'application/x-www-form-urlencoded'
    if (!headers['user-agent']) headers['user-agent'] = 'curl/8.4.0'
    method = method || (body != null ? 'POST' : 'GET')
    let res; let out = ''
    for (let hop = 0; hop < 6; hop++) {
      try {
        res = await httpRequest(c.net, { method: method === 'HEAD' ? 'GET' : method, url, headers, body: body || '', from: c.m.ip })
      } catch (e) { throw Object.assign(new ShErr(`(7) ${e.message}`), { code: 7 }) }
      if (verbose) {
        const u = parseUrl(url)
        out += `> ${method} ${u.path}${u.search ? '?' + u.search : ''} HTTP/1.1\n> Host: ${u.host}\n` + Object.entries(headers).map(([h, v]) => `> ${h}: ${v}\n`).join('') + '>\n' + rawResponse(res, false).split('\n').map((l) => '< ' + l).join('\n') + '\n<\n'
      } else if (show || headOnly) out += rawResponse(res, false) + '\n\n'
      if (follow && res.headers.location && res.status >= 300 && res.status < 400) {
        const loc = res.headers.location
        const u = parseUrl(url)
        url = /^https?:/.test(loc) ? loc : `${u.scheme}://${u.host}${u.port !== 80 && u.port !== 443 ? ':' + u.port : ''}${loc.startsWith('/') ? loc : '/' + loc}`
        method = 'GET'; body = null
        continue
      }
      break
    }
    if (headOnly) return out
    if (outFile) { c.m.write(c.user, c.path(outFile), res.body); return out }
    return out + res.body
  },
  wget: (c, a) => BUILTINS.curl(c, a.filter((x) => !/^-(q|O-|qO-|O)$/.test(x))),

  man: (c, a) => `No manual pages in the simulator. Type "help" for the command list, or try "${a[0] || 'ls'} --help" on a real machine.`,
  python3: () => { throw new ShErr('python3 is not installed on this lab machine') },
  python: () => { throw new ShErr('python is not installed on this lab machine') },
  vi: () => 'No interactive editors here. Write files with:  echo "text" > file   or   echo "more" >> file',
  vim: () => BUILTINS.vi(),
  nano: () => BUILTINS.vi(),
}

/* read each input, reporting unreadable ones as errors instead of aborting */
function safeInputs(c, files, name) {
  if (!files.length) return [['', c.stdin]]
  const out = []
  for (const p of files) {
    try { out.push([p, c.read(p)]) } catch (e) { c.err(`${name}: ${e.message.replace(c.path(p), p)}`) }
  }
  return out
}
