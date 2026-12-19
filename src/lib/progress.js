import { useState, useEffect, useCallback } from 'react'

const KEY = 'secacademy-progress-v1'
const empty = { solved: {}, hints: {}, last: null }

function read() {
  try { return { ...empty, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return { ...empty } }
}
let state = read()
const listeners = new Set()
function set(updater) {
  state = updater(state)
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* storage disabled */ }
  listeners.forEach((l) => l(state))
}

export function useProgress() {
  const [local, setLocal] = useState(state)
  useEffect(() => { listeners.add(setLocal); return () => listeners.delete(setLocal) }, [])
  const solve = useCallback((key) => set((s) => (s.solved[key] ? s : { ...s, solved: { ...s.solved, [key]: Date.now() } })), [])
  const useHint = useCallback((key, n) => set((s) => ({ ...s, hints: { ...s.hints, [key]: Math.max(s.hints[key] || 0, n) } })), [])
  const touch = useCallback((key) => set((s) => (s.last === key ? s : { ...s, last: key })), [])
  const reset = useCallback(() => set(() => ({ ...empty })), [])
  return { ...local, solve, useHint, touch, reset }
}

export const lessonKey = (m, l) => `${m.id}/${l.id}`

/* 100 points per challenge, minus 20 per hint opened (never below 40) */
export function pointsFor(progress, key) {
  if (!progress.solved[key]) return 0
  return Math.max(40, 100 - 20 * (progress.hints[key] || 0))
}
