/* Proves every challenge is solvable: replays each lab's `test` steps against
   the same simulator the site uses and checks the flag comes out.
   Also validates the shape of every module. Run: node tools/check-labs.mjs */
import initSqlJs from 'sql.js'
import { sqlConfig, Net, httpRequest } from '../src/lib/net.js'
import { Machine } from '../src/lib/machine.js'
import { Shell } from '../src/lib/shell.js'
import { modules } from '../src/data/index.js'

sqlConfig.load = () => initSqlJs()
const only = process.argv[2]
let fail = 0; let pass = 0
const bad = (where, msg) => { fail++; console.log(`  ✗ ${where}: ${msg}`) }

for (const m of modules) {
  if (only && !m.id.includes(only)) continue
  for (const k of ['id', 'num', 'title', 'summary', 'lessons']) if (m[k] == null) bad(m.id, `module missing ${k}`)
  if (m.status !== 'ready') continue
  console.log(`${m.id}`)
  const ids = new Set()
  for (const l of m.lessons) {
    const where = `${m.id}/${l.id}`
    if (ids.has(l.id)) bad(where, 'duplicate lesson id'); ids.add(l.id)
    if (!l.body || l.body.length < 400) bad(where, 'lesson body missing or very short')
    const c = l.challenge
    if (!c) { bad(where, 'no challenge'); continue }
    if (!['terminal', 'browser', 'quiz'].includes(c.type)) bad(where, `unknown type ${c.type}`)
    if (!c.title || !c.brief) bad(where, 'challenge needs title and brief')
    if (c.type === 'quiz') {
      if (!c.questions?.length) bad(where, 'quiz has no questions')
      c.questions?.forEach((q, i) => { if (!(q.answer >= 0 && q.answer < q.options.length)) bad(where, `q${i + 1} answer out of range`); if (!q.why) bad(where, `q${i + 1} has no explanation`) })
      pass++; console.log(`  ✓ ${l.id} (quiz, ${c.questions.length} q)`); continue
    }
    if (!/^FLAG\{[^}]+\}$/.test(c.flag || '')) bad(where, `bad flag format: ${c.flag}`)
    if (!c.hints?.length) bad(where, 'no hints')
    if (!c.solution) bad(where, 'no solution walkthrough')
    if (!c.test) { bad(where, 'no test steps — cannot prove it is solvable'); continue }
    const sc = c.scenario || {}
    const net = new Net(sc)
    let out = ''
    const notices = []
    net.listeners.add((type, data) => { if (type === 'notice') notices.push(String(data)) })
    try {
      if (c.test.shell) {
        if (!sc.machine) { bad(where, 'shell test but no machine'); continue }
        const sh = new Shell(new Machine(sc.machine), net, sc.machine.user)
        for (const line of c.test.shell) out += `${sh.prompt()}${line}\n` + (await sh.run(line))
      }
      if (c.test.http) {
        const jar = {}
        for (const r of c.test.http) {
          const host = new URL(r.url.startsWith('http') ? r.url : 'http://' + r.url).hostname
          const res = await httpRequest(net, { ...r, cookies: { ...(jar[host] || {}), ...(r.cookies || {}) }, from: 'learner' })
          for (const [k, v] of Object.entries(res.setCookies)) { jar[host] = jar[host] || {}; jar[host][k] = typeof v === 'object' ? v.value : v }
          out += `>>> ${r.method || 'GET'} ${r.url}\n${res.status}\n${res.body}\n`
        }
      }
    } catch (e) { bad(where, `test crashed: ${e.stack}`); continue }
    out += notices.join('\n')
    const expect = c.test.expect ? new RegExp(c.test.expect) : null
    const ok = expect ? expect.test(out) : out.includes(c.flag)
    if (!ok) { bad(where, `flag not produced by test steps. Output tail:\n${out.slice(-900)}`); continue }
    if (c.test.expect && sc.alertFlag !== c.flag) bad(where, 'expect-based test but alertFlag differs from flag')
    // the plain starting state must not hand out the flag without any work
    if (c.test.shell && sc.machine) {
      const sh = new Shell(new Machine(sc.machine), new Net(sc), sc.machine.user)
      const lazy = await sh.run('cat ' + (c.lazyCheck || '/root/flag.txt') + ' 2>/dev/null')
      if (lazy.includes(c.flag) && !c.allowLazy) bad(where, 'flag readable with no work at all')
    }
    pass++; console.log(`  ✓ ${l.id} (${c.type})`)
  }
}
console.log(`\n${pass} challenges ok, ${fail} problems`)
process.exit(fail ? 1 : 0)
