import type { Candidate, CatalogOutcome, CatalogSummary, LookupOutcome } from '../api/lookup'
import { CandidateCard } from './CandidateCard'

export type LookupState =
  | { readonly phase: 'idle' }
  /** `catalog` is the quick database step, shown while the web search is still running. */
  | { readonly phase: 'loading'; readonly catalog?: CatalogOutcome }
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

function CandidateGroups({ candidates }: { candidates: readonly Candidate[] }) {
  return (
    <>
      <CandidateGroup
        title="Оригінальні номери"
        candidates={candidates.filter((candidate) => candidate.kind === 'oem')}
      />
      <CandidateGroup
        title="Аналоги"
        candidates={candidates.filter((candidate) => candidate.kind === 'analog')}
      />
    </>
  )
}

/** What the database step said, so the seller knows how far the catalog could help. */
function CatalogNote({ summary }: { summary: CatalogSummary | undefined }) {
  if (summary === undefined) return null
  if (summary.status === 'matched') {
    return <p className="notice">Каталог TecDoc: {summary.products.join(', ')}.</p>
  }
  if (summary.status === 'no_match') {
    return (
      <p className="notice notice--warn">
        У каталозі TecDoc не знайдено такої запчастини для цього авто: показано лише результати з
        інтернету.
      </p>
    )
  }
  return (
    <p className="notice notice--warn">
      Каталог TecDoc недоступний: показано лише результати з інтернету, без звірки з каталогом.
    </p>
  )
}

function Waiting({ catalog }: { catalog: CatalogOutcome | undefined }) {
  const hasCatalogResults = catalog?.catalog.status === 'matched' && catalog.candidates.length > 0
  if (!hasCatalogResults) {
    return (
      <p className="notice">
        Шукаю в інтернеті та перевіряю знайдені номери… Зазвичай це 30–60 секунд.
      </p>
    )
  }
  return (
    <>
      <p className="notice">
        Знайдено в каталозі TecDoc ({catalog.catalog.products.join(', ')}). Шукаю додатково в
        інтернеті: це ще 30–60 секунд.
      </p>
      <CandidateGroups candidates={catalog.candidates} />
    </>
  )
}

function Outcome({ outcome }: { outcome: LookupOutcome }) {
  return (
    <>
      {outcome.completed ? null : (
        <p className="notice notice--warn">
          Результат неповний{outcome.note ? `: ${outcome.note}` : ''}
        </p>
      )}

      <CatalogNote summary={outcome.catalog} />

      {outcome.candidates.length === 0 ? (
        <p className="notice">
          Нічого надійного не знайдено. Уточніть запит (двигун, рік) або перевірте за каталогом
          вручну.
        </p>
      ) : (
        <>
          <p className="notice">
            «Підтверджено» означає, що номер привʼязаний до цього авто в каталозі TecDoc або знайдений
            в інтернеті поруч з авто на кількох сайтах. Це не гарантія сумісності: звіряйте цитату й
            за потреби каталог виробника.
          </p>
          <CandidateGroups candidates={outcome.candidates} />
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

      {state.phase === 'loading' ? <Waiting catalog={state.catalog} /> : null}

      {state.phase === 'error' ? (
        <p className="notice notice--error" role="alert">
          {state.message}
        </p>
      ) : null}

      {state.phase === 'done' ? <Outcome outcome={state.outcome} /> : null}
    </div>
  )
}
