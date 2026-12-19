import { useState } from 'react'
import Markdown from './Markdown.jsx'

const LETTERS = 'ABCDEFGH'

/* questions: [{ q, options: [..], answer: index, why }]. Every answer must be right to pass.
   A wrong pick is marked wrong without revealing the right option, so the learner still has to think.
   Once the lesson is solved (saved in progress), the quiz opens in review mode with the answers and explanations. */
export default function Quiz({ questions, onPass, solved }) {
  const [picked, setPicked] = useState(() => (solved ? Object.fromEntries(questions.map((q, i) => [i, q.answer])) : {}))
  const [checked, setChecked] = useState(() => (solved ? Object.fromEntries(questions.map((_, i) => [i, true])) : {}))
  const total = questions.length
  const answered = Object.keys(picked).length
  const correct = questions.filter((q, i) => picked[i] === q.answer).length
  const passed = solved || (correct === total && questions.every((_, i) => checked[i]))
  const anyChecked = Object.keys(checked).length > 0

  function pick(i, j) {
    if (passed) return
    setPicked((p) => ({ ...p, [i]: j }))
    setChecked((c) => { const n = { ...c }; delete n[i]; return n })
  }

  function check() {
    setChecked(Object.fromEntries(questions.map((_, i) => [i, true])))
    if (correct === total) onPass()
  }

  return (
    <div className={`quiz${passed ? ' passed' : ''}`}>
      <div className="quiz-top">
        <span className="segs" aria-hidden="true">
          {questions.map((q, i) => {
            const st = checked[i] ? (picked[i] === q.answer ? 'on' : 'bad') : picked[i] != null ? 'mid' : ''
            return <i key={i} className={st} />
          })}
        </span>
        <span className="quiz-count">{passed ? `${total}/${total} correct` : `${answered}/${total} answered`}</span>
      </div>

      {questions.map((q, i) => {
        const done = checked[i]
        const ok = done && picked[i] === q.answer
        return (
          <div key={i} className={`quiz-q${done ? (ok ? ' is-right' : ' is-wrong') : ''}`} role="radiogroup" aria-labelledby={`qq${i}`}>
            <div className="quiz-q-head" id={`qq${i}`}>
              <span className="quiz-num">Q{i + 1}</span>
              <Markdown text={q.q} className="quiz-prompt" />
            </div>
            <div className="quiz-opts">
              {q.options.map((o, j) => {
                const sel = picked[i] === j
                const st = done && sel ? (ok ? ' right' : ' wrong') : ''
                return (
                  <label key={j} className={`quiz-opt${sel ? ' sel' : ''}${st}`}>
                    <input type="radio" name={`q${i}`} checked={sel} disabled={passed} onChange={() => pick(i, j)} />
                    <span className="quiz-letter" aria-hidden="true">{st === ' right' ? '✓' : st === ' wrong' ? '✕' : LETTERS[j]}</span>
                    <span className="quiz-text">{o}</span>
                  </label>
                )
              })}
            </div>
            {done && (ok
              ? q.why && <div className="quiz-why"><b>Why</b><Markdown text={q.why} /></div>
              : <div className="quiz-why wrong"><b>Not quite</b><p>Read the question again and pick another option.</p></div>)}
          </div>
        )
      })}

      <div className="quiz-foot">
        {passed ? (
          <p className="quiz-done"><span aria-hidden="true">✓</span> Passed. Every answer is right, and the lesson is marked complete.</p>
        ) : (
          <>
            <button className="btn" disabled={answered < total} onClick={check}>Check answers</button>
            <span className={anyChecked ? 'bad' : 'muted'} role="status">
              {answered < total
                ? `Answer all ${total} to check`
                : anyChecked ? `${correct} of ${total} right. Change the red ones and check again.` : 'Ready when you are.'}
            </span>
          </>
        )}
      </div>
    </div>
  )
}
