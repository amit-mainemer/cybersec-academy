const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }

export const Logo = () => (
  <svg viewBox="0 0 512 512" aria-hidden="true">
    <defs>
      <linearGradient id="lg-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0f2a20" /><stop offset="1" stopColor="#060a0d" /></linearGradient>
      <radialGradient id="lg-glow" cx=".28" cy=".22" r=".75"><stop offset="0" stopColor="#3ee08f" stopOpacity=".36" /><stop offset="1" stopColor="#3ee08f" stopOpacity="0" /></radialGradient>
      <linearGradient id="lg-edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9af7c6" /><stop offset=".55" stopColor="#3ee08f" /><stop offset="1" stopColor="#ff9f5a" /></linearGradient>
    </defs>
    <rect width="512" height="512" rx="112" fill="url(#lg-bg)" />
    <rect width="512" height="512" rx="112" fill="url(#lg-glow)" />
    <path d="M256 84L398 134V246C398 338 336 396 256 430C176 396 114 338 114 246V134Z" fill="#11291f" stroke="url(#lg-edge)" strokeWidth="26" strokeLinejoin="round" />
    <path d="M186 206L262 258L186 310" fill="none" stroke="#3ee08f" strokeWidth="38" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M282 322H334" stroke="#ff9f5a" strokeWidth="38" strokeLinecap="round" />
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
