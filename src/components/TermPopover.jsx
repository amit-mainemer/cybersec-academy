import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { glossaryById } from '../data/glossary.js'

const TIP_ID = 'gterm-tip'
const GAP = 8 // between term and popup
const EDGE = 12 // minimum distance from the viewport edge

/* `code` inside glossary text, rendered without a markdown pass. */
export function GlossText({ text }) {
  return String(text).split(/(`[^`]+`)/).map((p, i) =>
    p.startsWith('`') && p.endsWith('`') && p.length > 1 ? <code key={i}>{p.slice(1, -1)}</code> : p)
}

/**
 * One popup for every glossary term on the page, driven by event delegation on
 * `.gterm[data-term]` elements (rendered by Markdown.jsx):
 *   mouse hover  opens after a short delay, closes on leave (the popup itself counts as inside)
 *   keyboard     focus opens, blur closes, Enter/Space pins, Escape closes
 *   click / tap  pins it open; tapping the term again, tapping elsewhere or Escape closes
 * It is position: fixed and clamped to the viewport, so it never widens the page.
 */
export default function TermPopover() {
  const [st, setSt] = useState(null) // { el, id, pinned }
  const stRef = useRef(null)
  stRef.current = st
  const popRef = useRef(null)
  const showTimer = useRef(0)
  const hideTimer = useRef(0)

  const open = useCallback((el, pinned) => {
    clearTimeout(showTimer.current); clearTimeout(hideTimer.current)
    const cur = stRef.current
    if (cur && cur.el === el && cur.pinned === pinned) return
    setSt({ el, id: el.dataset.term, pinned })
  }, [])
  const close = useCallback(() => {
    clearTimeout(showTimer.current); clearTimeout(hideTimer.current)
    if (stRef.current) setSt(null)
  }, [])

  const place = useCallback(() => {
    const cur = stRef.current
    const pop = popRef.current
    if (!cur || !pop) return
    if (!cur.el.isConnected) { close(); return }
    const r = cur.el.getBoundingClientRect()
    const vw = document.documentElement.clientWidth
    const vh = window.innerHeight
    if (r.bottom < 0 || r.top > vh) { close(); return }
    const width = Math.min(340, vw - EDGE * 2)
    pop.style.width = `${width}px`
    const h = pop.scrollHeight + (pop.offsetHeight - pop.clientHeight)
    const below = vh - r.bottom - GAP - EDGE
    const above = r.top - GAP - EDGE
    const down = h <= below || below >= above
    const room = Math.max(120, down ? below : above)
    const shown = Math.min(h, room)
    pop.style.maxHeight = `${room}px`
    pop.style.top = `${down ? r.bottom + GAP : r.top - GAP - shown}px`
    const left = r.left + r.width / 2 - width / 2
    pop.style.left = `${Math.max(EDGE, Math.min(left, vw - width - EDGE))}px`
    pop.dataset.side = down ? 'below' : 'above'
  }, [close])

  // describe the active term, position before paint
  useLayoutEffect(() => {
    if (!st) return undefined
    st.el.setAttribute('aria-describedby', TIP_ID)
    st.el.setAttribute('aria-expanded', 'true')
    place()
    return () => { st.el.removeAttribute('aria-describedby'); st.el.setAttribute('aria-expanded', 'false') }
  }, [st, place])

  useEffect(() => {
    const termOf = (n) => (n && n.closest ? n.closest('.gterm[data-term]') : null)
    const inPop = (n) => !!(n && popRef.current && popRef.current.contains(n))

    const onOver = (e) => {
      if (e.pointerType !== 'mouse') return
      const t = termOf(e.target)
      if (t) {
        clearTimeout(hideTimer.current)
        const cur = stRef.current
        if (cur && (cur.el === t || cur.pinned)) return
        clearTimeout(showTimer.current)
        showTimer.current = setTimeout(() => open(t, false), cur ? 0 : 110)
      } else if (inPop(e.target)) clearTimeout(hideTimer.current)
    }
    const onOut = (e) => {
      if (e.pointerType !== 'mouse') return
      if (!termOf(e.target) && !inPop(e.target)) return
      const to = e.relatedTarget
      if (termOf(to) === termOf(e.target) && termOf(to)) return
      if (inPop(to) && inPop(e.target)) return
      clearTimeout(showTimer.current)
      const cur = stRef.current
      if (!cur || cur.pinned || termOf(to) || inPop(to)) return
      if (document.activeElement === cur.el) return // keyboard focus keeps it open
      clearTimeout(hideTimer.current)
      hideTimer.current = setTimeout(close, 160)
    }
    const onFocusIn = (e) => {
      const t = termOf(e.target)
      if (t && stRef.current?.el !== t) open(t, false)
    }
    const onFocusOut = (e) => {
      const cur = stRef.current
      if (!cur || cur.pinned || e.target !== cur.el) return
      if (termOf(e.relatedTarget) || inPop(e.relatedTarget)) return
      close()
    }
    const toggle = (t) => {
      const cur = stRef.current
      if (cur && cur.el === t && cur.pinned) close()
      else open(t, true)
    }
    const onClick = (e) => {
      const t = termOf(e.target)
      if (t) { e.preventDefault(); toggle(t) }
    }
    const onDown = (e) => {
      if (!stRef.current) return
      if (termOf(e.target) || inPop(e.target)) return
      close()
    }
    const onKey = (e) => {
      const t = termOf(e.target)
      if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(t); return }
      if (e.key === 'Escape' && stRef.current) {
        const el = stRef.current.el
        close()
        if (inPop(document.activeElement)) el.focus()
      }
    }
    let raf = 0
    const onMove = (e) => { if (stRef.current && !inPop(e.target)) { cancelAnimationFrame(raf); raf = requestAnimationFrame(place) } }

    document.addEventListener('pointerover', onOver)
    document.addEventListener('pointerout', onOut)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('click', onClick)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    window.addEventListener('hashchange', close)
    return () => {
      document.removeEventListener('pointerover', onOver)
      document.removeEventListener('pointerout', onOut)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('click', onClick)
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('hashchange', close)
      cancelAnimationFrame(raf); clearTimeout(showTimer.current); clearTimeout(hideTimer.current)
    }
  }, [open, close, place])

  const g = st && glossaryById[st.id]
  if (!g) return null
  return (
    <div ref={popRef} id={TIP_ID} role="tooltip" className={`gterm-pop${st.pinned ? ' pinned' : ''}`}>
      <div className="gterm-pop-h">
        <span className="gterm-pop-t">{g.term}</span>
        <span className="gterm-pop-cat">{g.cat}</span>
      </div>
      <p className="gterm-pop-d"><GlossText text={g.def} /></p>
      {g.why && <p className="gterm-pop-why"><b>Why it matters</b><GlossText text={g.why} /></p>}
    </div>
  )
}
