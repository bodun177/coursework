import { useEffect, useRef, useState } from 'react'
import { fetchServerStatus, type ServerStatus } from './api/health'
import type { VehicleSelection } from './api/catalog'
import { LookupError, requestLookup, type LookupRequest } from './api/lookup'
import { LookupForm } from './components/LookupForm'
import { OeAnalogs } from './components/OeAnalogs'
import { PartBrowser } from './components/PartBrowser'
import { ResultsPanel, type LookupState } from './components/ResultsPanel'
import { VehiclePicker } from './components/VehiclePicker'

const STATUS_LABELS: Record<ServerStatus, string> = {
  checking: 'Перевірка сервера…',
  up: 'Сервер доступний',
  down: 'Сервер недоступний',
}

const UNKNOWN_ERROR = 'Сталася неочікувана помилка, спробуйте ще раз'

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function App() {
  const [serverStatus, setServerStatus] = useState<ServerStatus>('checking')
  const [lookup, setLookup] = useState<LookupState>({ phase: 'idle' })
  const [selection, setSelection] = useState<VehicleSelection | null>(null)
  const [catalogDown, setCatalogDown] = useState(false)
  const lookupController = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchServerStatus(controller.signal).then((result) => {
      if (!controller.signal.aborted) setServerStatus(result)
    })
    return () => controller.abort()
  }, [])

  useEffect(() => () => lookupController.current?.abort(), [])

  const handleSubmit = async (request: LookupRequest) => {
    lookupController.current?.abort()
    const controller = new AbortController()
    lookupController.current = controller
    setLookup({ phase: 'loading' })

    try {
      const outcome = await requestLookup(request, controller.signal)
      if (!controller.signal.aborted) setLookup({ phase: 'done', outcome })
    } catch (error: unknown) {
      if (controller.signal.aborted || isAbort(error)) return
      const message = error instanceof LookupError ? error.message : UNKNOWN_ERROR
      setLookup({ phase: 'error', message })
    }
  }

  const isBusy = lookup.phase === 'loading'

  return (
    <div className="app">
      <header className="app__header">
        <h1>Підбір автозапчастин</h1>
        <p className={`status status--${serverStatus}`} role="status">
          {STATUS_LABELS[serverStatus]}
        </p>
      </header>

      <main className="app__main">
        <aside className="app__form">
          {catalogDown ? (
            <>
              <p className="notice notice--warn">
                Каталог недоступний: введіть дані авто вручну. Пошук ШІ працюватиме без
                перевірки за каталогом.
              </p>
              <LookupForm isBusy={isBusy} onSubmit={handleSubmit} />
            </>
          ) : (
            <>
              <VehiclePicker onSelect={setSelection} onUnavailable={() => setCatalogDown(true)} />
              <LookupForm isBusy={isBusy} onSubmit={handleSubmit} vehicle={selection} />
            </>
          )}
        </aside>

        <div className="app__results">
          {catalogDown ? null : <PartBrowser selection={selection} />}
          {catalogDown ? null : <OeAnalogs selection={selection} />}
          <section aria-label="Результати пошуку ШІ">
            <ResultsPanel state={lookup} />
          </section>
        </div>
      </main>
    </div>
  )
}

export default App
