import { useState } from 'react'
import Markdown from './Markdown.jsx'

/* questions: [{ q, options: [..], answer: index, why }] — all must be right to pass */
export default function Quiz({ questions, onPass, solved }) {
  const [picked, setPicked] = useState({})
  const [checked, setChecked] = useState(false)
  const right = questions.filter((q, i) => picked[i] === q.answer).length
  return (
    <div className="quiz">
      {questions.map((q, i) => (
        <fieldset key={i} className="quiz-q">
          <legend><Markdown text={`**${i + 1}.** ${q.q}`} /></legend>
          {q.options.map((o, j) => {
            const state = checked ? (j === q.answer ? 'right' : picked[i] === j ? 'wrong' : '') : ''
            return (
              <label key={j} className={`quiz-opt ${state}`}>
                <input type="radio" name={`q${i}`} checked={picked[i] === j} onChange={() => { setPicked({ ...picked, [i]: j }); setChecked(false) }} />
                <span>{o}</span>
              </label>
            )
          })}
          {checked && q.why && <Markdown className="quiz-why" text={q.why} />}
        </fieldset>
      ))}
      <div className="quiz-foot">
        <button className="btn" disabled={Object.keys(picked).length < questions.length} onClick={() => { setChecked(true); if (right === questions.length) onPass() }}>Check answers</button>
        {checked && <span className={right === questions.length ? 'ok' : 'bad'}>{right} / {questions.length} correct{right < questions.length ? ' — fix the red ones and check again' : ''}</span>}
        {solved && !checked && <span className="ok">Already passed.</span>}
      </div>
    </div>
  )
}
