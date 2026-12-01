import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  CatalogError,
  fetchArticles,
  type CatalogArticle,
  type VehicleSelection,
} from '../api/catalog'
import { PartPhoto } from './PartPhoto'

type Props = {
  selection: VehicleSelection | null
}

type State =
  | { readonly phase: 'idle' }
  | { readonly phase: 'loading' }
  | { readonly phase: 'done'; readonly articles: readonly CatalogArticle[] }
  | { readonly phase: 'error'; readonly message: string }

const MIN_OE_LENGTH = 5
const UNKNOWN_ERROR = 'Не вдалося виконати пошук, спробуйте ще раз'

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/** Articles that fit the chosen vehicle first, then unchecked, then those that do not fit. */
function fitRank(fits: boolean | null): number {
  if (fits === true) return 0
  return fits === null ? 1 : 2
}

function FitBadge({ fits }: { fits: boolean | null }) {
  if (fits === true) return <span className="badge badge--confirmed">Підходить до авто</span>
  if (fits === false) return <span className="badge badge--unverified">Не підходить до цього авто</span>
  return <span className="badge badge--single_source">Сумісність не перевірено</span>
}

export function OeAnalogs({ selection }: Props) {
  const [oe, setOe] = useState('')
  const [state, setState] = useState<State>({ phase: 'idle' })
  const controller = useRef<AbortController | null>(null)

  useEffect(() => () => controller.current?.abort(), [])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const number = oe.trim()
    if (number.length < MIN_OE_LENGTH) return

    controller.current?.abort()
    const current = new AbortController()
    controller.current = current
    setState({ phase: 'loading' })

    try {
      const articles = await fetchArticles(number, selection?.vehicle.id, current.signal)
      if (!current.signal.aborted) setState({ phase: 'done', articles })
    } catch (error: unknown) {
      if (current.signal.aborted || isAbort(error)) return
      setState({
        phase: 'error',
        message: error instanceof CatalogError ? error.message : UNKNOWN_ERROR,
      })
    }
  }

  const busy = state.phase === 'loading'
  const sorted =
    state.phase === 'done'
      ? [...state.articles].sort((a, b) => fitRank(a.fitsVehicle) - fitRank(b.fitsVehicle))
      : []

  return (
    <section className="oe" aria-label="Аналоги за OE-номером">
      <h2>Аналоги за OE-номером</h2>
      {selection === null ? (
        <p className="oe__hint">Виберіть авто зліва, щоб побачити, які артикули йому підходять.</p>
      ) : null}

      <form className="oe__form" onSubmit={handleSubmit}>
        <label>
          OE-номер
          <input
            type="text"
            autoComplete="off"
            placeholder="028 115 561 E"
            value={oe}
            onChange={(event) => setOe(event.target.value)}
          />
        </label>
        <button type="submit" disabled={busy || oe.trim().length < MIN_OE_LENGTH}>
          {busy ? 'Шукаю…' : 'Знайти аналоги'}
        </button>
      </form>

      {state.phase === 'error' ? (
        <p className="notice notice--error" role="alert">
          {state.message}
        </p>
      ) : null}

      {state.phase === 'done' && sorted.length === 0 ? (
        <p className="notice">У каталозі немає артикулів для цього номера.</p>
      ) : null}

      {sorted.length > 0 ? (
        <ul className="oe__list">
          {sorted.map((article) => (
            <li key={`${article.supplierId}|${article.articleNumber}`} className="oe__item">
              <PartPhoto brand={article.supplier} partNumber={article.articleNumber} />
              <strong>{article.supplier}</strong>
              <span className="oe__number">{article.articleNumber}</span>
              <FitBadge fits={article.fitsVehicle} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
