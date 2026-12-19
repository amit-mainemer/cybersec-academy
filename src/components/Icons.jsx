const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }

export const Logo = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="lg-shield" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6ee7b7" /><stop offset="1" stopColor="#22c55e" /></linearGradient>
    </defs>
    <path d="M11 9 H53 V30 C53 44 44 52 32 57 C20 52 11 44 11 30 Z" fill="url(#lg-shield)" />
    <path d="M25 21 L39 30 L25 39 M25 44 H40" fill="none" stroke="#07090d" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export const TerminalIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...s}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9l3 3-3 3M13 15h4" /></svg>
)
export const BrowserIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...s}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M6.5 6.5h.01M9 6.5h.01" /></svg>
)
export const QuizIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...s}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 17h.01" /></svg>
)
export const ClockIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...s}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
)
export const CheckIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...s} strokeWidth="2.4"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
)

export const KIND_ICON = { terminal: TerminalIcon, browser: BrowserIcon, quiz: QuizIcon, docker: TerminalIcon }
export const KIND_LABEL = { terminal: 'Terminal', browser: 'Browser', quiz: 'Quiz', docker: 'Docker' }

/* one cell per challenge, lit when solved */
export function Segs({ total, done }) {
  return <span className="segs" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={i < done ? 'on' : ''} />)}</span>
}
