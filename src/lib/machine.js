/* A tiny simulated Linux machine: an in-memory filesystem with owners and
   permission bits, users, and a few bits of system state. Nothing here touches
   the real computer — every lab runs against these objects only. */

export class ShErr extends Error {}

export function normPath(p, cwd = '/') {
  if (!p) return cwd
  const parts = (p.startsWith('/') ? p : `${cwd}/${p}`).split('/')
  const out = []
  for (const s of parts) {
    if (!s || s === '.') continue
    if (s === '..') out.pop()
    else out.push(s)
  }
  return '/' + out.join('/')
}

export const dirname = (p) => (p === '/' ? '/' : p.slice(0, p.lastIndexOf('/')) || '/')
export const basename = (p) => (p === '/' ? '/' : p.slice(p.lastIndexOf('/') + 1))

export function modeString(node) {
  const m = node.mode
  const t = node.type === 'd' ? 'd' : '-'
  const tri = (bits, special, ch) => {
    const r = bits & 4 ? 'r' : '-'
    const w = bits & 2 ? 'w' : '-'
    let x = bits & 1 ? 'x' : '-'
    if (special) x = bits & 1 ? ch : ch.toUpperCase()
    return r + w + x
  }
  return t + tri((m >> 6) & 7, m & 0o4000, 's') + tri((m >> 3) & 7, m & 0o2000, 's') + tri(m & 7, m & 0o1000, 't')
}

export class Machine {
  constructor(spec = {}) {
    this.spec = spec
    this.host = spec.host || 'lab'
    this.ip = spec.ip || '10.10.0.2'
    this.users = { root: { uid: 0, gid: 0, home: '/root', groups: ['root'] } }
    let uid = 1000
    for (const [name, u] of Object.entries(spec.users || {})) {
      if (name === 'root') { this.users.root = { ...this.users.root, ...u }; continue }
      this.users[name] = { uid: u.uid ?? uid++, home: u.home || `/home/${name}`, groups: [name, ...(u.groups || [])], ...u, groups: [name, ...(u.groups || [])] }
    }
    this.sudo = spec.sudo || {}
    this.bins = spec.bins || {}
    this.caps = spec.caps || {}
    this.processes = spec.processes || []
    this.listening = spec.listening || []
    this.cron = (spec.cron || []).map((c) => ({ every: 3, user: 'root', ...c, n: 0 }))
    this.uname = spec.uname || `Linux ${this.host} 5.15.0-91-generic #101-Ubuntu SMP x86_64 GNU/Linux`
    this.fs = new Map()
    this.fs.set('/', { type: 'd', mode: 0o755, owner: 'root', group: 'root' })
    for (const d of ['/bin', '/etc', '/home', '/root', '/tmp', '/usr', '/usr/bin', '/var', '/var/log', '/opt', '/dev']) this.mkdirp(d)
    this.fs.get('/tmp').mode = 0o1777
    this.fs.get('/root').mode = 0o700
    this.fs.set('/dev/null', { type: 'f', mode: 0o666, owner: 'root', group: 'root', content: '' })
    for (const [name, u] of Object.entries(this.users)) {
      if (name !== 'root') this.mkdirp(u.home, name, 0o755)
    }
    if (!spec.fs || !spec.fs['/etc/passwd']) {
      const lines = Object.entries(this.users).map(([n, u]) => `${n}:x:${u.uid}:${u.uid}:${n}:${u.home}:/bin/bash`)
      this.put('/etc/passwd', lines.join('\n') + '\n')
    }
    if (!spec.fs || !spec.fs['/etc/hostname']) this.put('/etc/hostname', this.host + '\n')
    for (const [path, v] of Object.entries(spec.fs || {})) this.put(path, v)
  }

  defaultOwner(path) {
    const m = path.match(/^\/home\/([^/]+)/)
    return m && this.users[m[1]] ? m[1] : 'root'
  }

  mkdirp(path, owner, mode = 0o755) {
    const parts = path.split('/').filter(Boolean)
    let cur = ''
    for (const p of parts) {
      cur += '/' + p
      if (!this.fs.has(cur)) {
        const o = owner || this.defaultOwner(cur)
        this.fs.set(cur, { type: 'd', mode, owner: o, group: o })
      }
    }
  }

  /* spec value: a string (file content) or { c, m, o, g, d } */
  put(path, v) {
    const s = typeof v === 'string' ? { c: v } : v
    const owner = s.o || this.defaultOwner(path)
    this.mkdirp(dirname(path))
    if (s.d) {
      this.fs.set(path, { type: 'd', mode: s.m ? parseInt(s.m, 8) : 0o755, owner, group: s.g || owner })
    } else {
      this.fs.set(path, { type: 'f', mode: s.m ? parseInt(s.m, 8) : 0o644, owner, group: s.g || owner, content: s.c ?? '', kind: s.kind })
    }
  }

  get(path) { return this.fs.get(path) }

  children(path) {
    const prefix = path === '/' ? '/' : path + '/'
    const out = []
    for (const k of this.fs.keys()) {
      if (k !== path && k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) out.push(k)
    }
    return out.sort()
  }

  descendants(path) {
    const prefix = path === '/' ? '/' : path + '/'
    return [...this.fs.keys()].filter((k) => k.startsWith(prefix)).sort()
  }

  can(user, node, bit) {
    if (!node) return false
    if (user === 'root') return true
    const u = this.users[user]
    let bits
    if (node.owner === user) bits = (node.mode >> 6) & 7
    else if (u && u.groups.includes(node.group)) bits = (node.mode >> 3) & 7
    else bits = node.mode & 7
    return (bits & bit) !== 0
  }

  /* every directory on the way must be searchable (x) */
  canReach(user, path) {
    let cur = dirname(path)
    while (true) {
      if (!this.can(user, this.fs.get(cur), 1)) return false
      if (cur === '/') return true
      cur = dirname(cur)
    }
  }

  read(user, path) {
    const node = this.fs.get(path)
    if (!node) throw new ShErr(`${path}: No such file or directory`)
    if (node.type === 'd') throw new ShErr(`${path}: Is a directory`)
    if (!this.canReach(user, path) || !this.can(user, node, 4)) throw new ShErr(`${path}: Permission denied`)
    return node.content
  }

  write(user, path, content, append = false) {
    if (path === '/dev/null') return
    const node = this.fs.get(path)
    if (node) {
      if (node.type === 'd') throw new ShErr(`${path}: Is a directory`)
      if (!this.canReach(user, path) || !this.can(user, node, 2)) throw new ShErr(`${path}: Permission denied`)
      node.content = append ? node.content + content : content
      return
    }
    const parent = this.fs.get(dirname(path))
    if (!parent) throw new ShErr(`${path}: No such file or directory`)
    if (!this.canReach(user, path) || !this.can(user, parent, 2)) throw new ShErr(`${path}: Permission denied`)
    this.fs.set(path, { type: 'f', mode: 0o644, owner: user, group: user, content })
  }

  remove(path) {
    for (const k of this.descendants(path)) this.fs.delete(k)
    this.fs.delete(path)
  }
}
