import { useState, useEffect, useCallback } from 'react'

/* Progress lives only in this browser's localStorage: no account, no server.
   Shape: { solved: { "<module>/<lesson>": timestamp }, hints: { key: count }, last: key|null } */
const KEY = 'secacademy-progress-v1'
const empty = () => ({ solved: {}, hints: {}, last: null })

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)

/* Accept only known fields with the right types, so a corrupted entry or a bad
   backup file can never crash the app. */
function clean(raw) {
  const out = empty()
  if (!isObj(raw)) return out
  if (isObj(raw.solved)) for (const [k, v] of Object.entries(raw.solved)) if (typeof v === 'number' && v > 0) out.solved[k] = v
  if (isObj(raw.hints)) for (const [k, v] of Object.entries(raw.hints)) if (Number.isInteger(v) && v > 0) out.hints[k] = Math.min(v, 10)
  if (typeof raw.last === 'string') out.last = raw.last
  return out
}

function read() {
  try { return clean(JSON.parse(localStorage.getItem(KEY) || '{}')) } catch { return empty() }
}

let state = read()
const listeners = new Set()
const emit = () => listeners.forEach((l) => l(state))

let askedPersist = false
function set(updater) {
  // Start from what is stored, not from memory: another tab may have saved a solve since.
  state = updater(read())
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* storage disabled or full */ }
  emit()
  // Ask the browser not to evict this site's storage under pressure.
  if (!askedPersist && navigator.storage?.persist) { askedPersist = true; navigator.storage.persist().catch(() => {}) }
}

// Keep every open tab in step: a solve in one tab shows up in the others at once.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { state = read(); emit() } })
}

export function useProgress() {
  const [local, setLocal] = useState(state)
  useEffect(() => { listeners.add(setLocal); setLocal(state); return () => listeners.delete(setLocal) }, [])
  const solve = useCallback((key) => set((s) => (s.solved[key] ? s : { ...s, solved: { ...s.solved, [key]: Date.now() } })), [])
  const useHint = useCallback((key, n) => set((s) => ({ ...s, hints: { ...s.hints, [key]: Math.max(s.hints[key] || 0, n) } })), [])
  const touch = useCallback((key) => set((s) => (s.last === key ? s : { ...s, last: key })), [])
  const reset = useCallback(() => set(() => empty()), [])
  return { ...local, solve, useHint, touch, reset }
}

/* Backups: a small JSON file the learner keeps, because clearing site data (or
   Safari dropping storage for sites not visited in a while) erases progress. */
export function exportProgress() {
  return JSON.stringify({ app: 'secacademy', version: 1, exported: new Date().toISOString(), progress: read() }, null, 2)
}

/* Merges a backup into current progress. Returns how many solves it added. */
export function importProgress(text) {
  let parsed
  try { parsed = JSON.parse(text) } catch { throw new Error('That file is not valid JSON.') }
  if (!isObj(parsed) || parsed.app !== 'secacademy') throw new Error('That is not a Security Academy backup file.')
  const incoming = clean(parsed.progress)
  let added = 0
  set((s) => {
    const solved = { ...s.solved }
    for (const [k, t] of Object.entries(incoming.solved)) { if (!solved[k]) added++; solved[k] = solved[k] ? Math.min(solved[k], t) : t }
    const hints = { ...s.hints }
    for (const [k, n] of Object.entries(incoming.hints)) hints[k] = Math.max(hints[k] || 0, n)
    return { solved, hints, last: s.last || incoming.last }
  })
  return added
}

export const lessonKey = (m, l) => `${m.id}/${l.id}`

/* 100 points per challenge, minus 20 per hint opened (never below 40) */
export function pointsFor(progress, key) {
  if (!progress.solved[key]) return 0
  return Math.max(40, 100 - 20 * (progress.hints[key] || 0))
}
