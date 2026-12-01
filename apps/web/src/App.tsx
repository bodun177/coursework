import { useEffect, useRef, useState } from 'react'
import { fetchServerStatus, type ServerStatus } from './api/health'
import type { VehicleSelection } from './api/catalog'
import { LookupError, requestCatalogLookup, requestLookup, type LookupRequest } from './api/lookup'
import { LookupForm } from './components/LookupForm'
import { OeAnalogs } from './components/OeAnalogs'
import { PartBrowser } from './components/PartBrowser'
import { ResultsPanel, type LookupState } from './components/ResultsPanel'
import { VehiclePicker } from './components/VehiclePicker'
import { BrandMark, CarSilhouette, GearIcon, SearchIcon } from './components/Decor'
import { SettingsPanel } from './components/SettingsPanel'

const STATUS_LABELS: Record<ServerStatus, string> = {
  checking: 'Перевірка сервера…',
  up: 'Сервер доступний',
  down: 'Сервер недоступний',
}

const UNKNOWN_ERROR = 'Сталася неочікувана помилка, спробуйте ще раз'

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

type View = 'search' | 'settings'

function navClass(isActive: boolean): string {
  return isActive ? 'nav__item nav__item--active' : 'nav__item'
}

function App() {
  const [view, setView] = useState<View>('search')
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

  /**
   * The quick database step runs beside the slow web search, so its numbers appear at once.
   * If it fails there is nothing to show: the full lookup asks the database again itself.
   */
  const showCatalogFirst = (vehicleId: number, part: string, signal: AbortSignal) => {
    requestCatalogLookup({ vehicleId, part }, signal)
      .then((catalog) => {
        if (signal.aborted) return
        // Only while the web search is still running: a finished result already includes it.
        setLookup((current) => (current.phase === 'loading' ? { phase: 'loading', catalog } : current))
      })
      .catch(() => {})
  }

  const handleSubmit = async (request: LookupRequest) => {
    lookupController.current?.abort()
    const controller = new AbortController()
    lookupController.current = controller
    setLookup({ phase: 'loading' })
    if (request.vehicleId !== undefined) {
      showCatalogFirst(request.vehicleId, request.part, controller.signal)
    }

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
      <aside className="sidebar" aria-label="Навігація">
        <div className="brand">
          <BrandMark />
          <div>
            <p className="brand__name">
              AutoParts <span>AI</span>
            </p>
            <p className="brand__tagline">Знайди. Підбери. Перевір.</p>
          </div>
        </div>

        <nav className="nav" aria-label="Розділи">
          <button
            type="button"
            className={navClass(view === 'search')}
            aria-current={view === 'search' ? 'page' : undefined}
            onClick={() => setView('search')}
          >
            <SearchIcon />
            Пошук деталей
          </button>
          <button
            type="button"
            className={navClass(view === 'settings')}
            aria-current={view === 'settings' ? 'page' : undefined}
            onClick={() => setView('settings')}
          >
            <GearIcon />
            Налаштування
          </button>
        </nav>

        <div className="sidebar__status">
          <p className="sidebar__label">Сервер</p>
          <p className={`status status--${serverStatus}`} role="status">
            {STATUS_LABELS[serverStatus]}
          </p>
          <p className="sidebar__label">Каталог</p>
          <p className={`status ${catalogDown ? 'status--down' : 'status--up'}`}>
            {catalogDown ? 'TecDoc недоступний' : 'TecDoc підключено'}
          </p>
        </div>
      </aside>

      <div className="app__content">
        <header className="hero">
          <div className="hero__text">
            <h1>Підбір автозапчастин</h1>
            <p>
              Каталог TecDoc і ШІ-агент: номер приймається лише тоді, коли він дослівно
              є в джерелі.
            </p>
          </div>
          <CarSilhouette />
        </header>

        {/* The search stays mounted while settings are open, so nothing typed or found is lost. */}
        <main className="app__main" id="search" hidden={view !== 'search'}>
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

        {view === 'settings' ? (
          <main id="settings">
            <SettingsPanel />
          </main>
        ) : null}
      </div>
    </div>
  )
}

export default App
