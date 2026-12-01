import type { Candidate, LookupOutcome } from '../api/lookup'
import { CandidateCard } from './CandidateCard'

export type LookupState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'loading' }
  | { readonly phase: 'done'; readonly outcome: LookupOutcome }
  | { readonly phase: 'error'; readonly message: string }

type Props = {
  state: LookupState
}

function CandidateGroup({ title, candidates }: { title: string; candidates: readonly Candidate[] }) {
  if (candidates.length === 0) return null
  return (
    <section className="group">
      <h2>{title}</h2>
      <div className="group__list">
        {candidates.map((candidate) => (
          <CandidateCard key={candidate.partNumber} candidate={candidate} />
        ))}
      </div>
    </section>
  )
}

function Outcome({ outcome }: { outcome: LookupOutcome }) {
  const oem = outcome.candidates.filter((candidate) => candidate.kind === 'oem')
  const analogs = outcome.candidates.filter((candidate) => candidate.kind === 'analog')

  return (
    <>
      {outcome.completed ? null : (
        <p className="notice notice--warn">
          Результат неповний{outcome.note ? `: ${outcome.note}` : ''}
        </p>
      )}

      {outcome.candidates.length === 0 ? (
        <p className="notice">
          Нічого надійного не знайдено. Уточніть запит (двигун, рік) або перевірте за каталогом
          вручну.
        </p>
      ) : (
        <>
          <p className="notice">
            «Підтверджено» означає, що номер знайдено в інтернеті поруч з цим авто на кількох
            сайтах. Це не гарантія сумісності: звіряйте цитату й за потреби каталог виробника.
          </p>
          <CandidateGroup title="Оригінальні номери" candidates={oem} />
          <CandidateGroup title="Аналоги" candidates={analogs} />
        </>
      )}

      <p className="stats">
        Пошуків: {outcome.searchesUsed} · токенів: {outcome.tokens.prompt + outcome.tokens.completion}
      </p>
    </>
  )
}

export function ResultsPanel({ state }: Props) {
  return (
    <div className="results" aria-live="polite">
      {state.phase === 'idle' ? (
        <p className="placeholder">
          Введіть дані з техпаспорта й назву запчастини. Результати з джерелами зʼявляться тут.
        </p>
      ) : null}

      {state.phase === 'loading' ? (
        <p className="notice">
          Шукаю в інтернеті та перевіряю знайдені номери… Зазвичай це 30–60 секунд.
        </p>
      ) : null}

      {state.phase === 'error' ? (
        <p className="notice notice--error" role="alert">
          {state.message}
        </p>
      ) : null}

      {state.phase === 'done' ? <Outcome outcome={state.outcome} /> : null}
    </div>
  )
}
