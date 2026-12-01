import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const OUTCOME = {
  candidates: [
    {
      partNumber: '028115561E',
      kind: 'oem',
      verification: {
        status: 'confirmed',
        engineSupport: 1,
        reason: 'Номер знайдено поруч з авто на 2 незалежних сайтах',
        sources: [],
      },
    },
  ],
  completed: true,
  searchesUsed: 2,
  stepsUsed: 3,
  tokens: { prompt: 10, completion: 5 },
}

const MAKES = [{ id: 5, name: 'AUDI' }]
const MODELS = [{ id: 253, name: 'A4 (8D2, B5)', years: '11.1994 - 09.2001' }]
const VEHICLES = [
  {
    id: 4618,
    name: 'AUDI A4 (8D2, B5) 1.9 TDI',
    years: '01.1995 - 11.2000',
    powerKw: 66,
    capacityCcm: 1896,
    fuel: 'Дизель',
    engineCodes: ['1Z'],
  },
]

type Handler = (url: string, init?: RequestInit) => Promise<Response>

/** Routes fetch calls by URL. Anything not listed fails like a network error. */
function mockApi(overrides: Record<string, Handler> = {}) {
  const defaults: Record<string, Handler> = {
    '/api/health': async () => Response.json({ status: 'ok' }),
  }
  const routes = { ...defaults, ...overrides }
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const handler = routes[url]
    return handler ? handler(url, init) : Promise.reject(new TypeError('fetch failed'))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const json = (body: unknown, status = 200): Handler => async () => Response.json(body, { status })

const CATALOG_UP: Record<string, Handler> = {
  '/api/catalog/makes': json(MAKES),
  '/api/catalog/models?makeId=5': json(MODELS),
  '/api/catalog/vehicles?modelId=253': json(VEHICLES),
}

async function fillManualAndSubmit() {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Марка'), 'Audi')
  await user.type(screen.getByLabelText('Модель'), 'A4')
  await user.type(screen.getByLabelText('Що шукаємо'), 'оливний фільтр')
  await user.click(screen.getByRole('button', { name: 'Знайти' }))
}

async function chooseVehicle(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(await screen.findByLabelText('Марка авто'), 'AUDI')
  await user.selectOptions(await screen.findByLabelText('Модель авто'), 'A4')
  await user.click(await screen.findByRole('button', { name: /8D2, B5/ }))
  await user.click(await screen.findByRole('radio', { name: /1\.9 TDI/ }))
}

function lookupBody(fetchMock: ReturnType<typeof mockApi>): unknown {
  const call = fetchMock.mock.calls.find(([url]) => url === '/api/lookup')
  return JSON.parse(String(call?.[1]?.body))
}

describe('App', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the app title and server status', async () => {
    mockApi()
    render(<App />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'Підбір автозапчастин' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('Сервер доступний')).toBeInTheDocument()
  })

  it('shows that the server is unavailable when the health check fails', async () => {
    mockApi({ '/api/health': () => Promise.reject(new Error('down')) })
    render(<App />)

    expect(await screen.findByText('Сервер недоступний')).toBeInTheDocument()
  })

  describe('with the catalog', () => {
    it('lets the seller choose a vehicle and search by OE number', async () => {
      mockApi(CATALOG_UP)
      render(<App />)

      expect(await screen.findByLabelText('Марка авто')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Аналоги за OE-номером' })).toBeInTheDocument()
      expect(screen.queryByLabelText('Марка')).not.toBeInTheDocument()
    })

    it('keeps the search button disabled until a vehicle is chosen', async () => {
      mockApi(CATALOG_UP)
      const user = userEvent.setup()
      render(<App />)
      await user.type(await screen.findByLabelText('Що шукаємо'), 'оливний фільтр')
      const button = screen.getByRole('button', { name: 'Знайти' })
      expect(button).toBeDisabled()

      await chooseVehicle(user)

      expect(button).toBeEnabled()
    })

    it('searches with the vehicle taken from the catalog', async () => {
      const fetchMock = mockApi({
        ...CATALOG_UP,
        '/api/lookup': json(OUTCOME, 201),
      })
      const user = userEvent.setup()
      render(<App />)

      await chooseVehicle(user)
      await user.type(screen.getByLabelText('Що шукаємо'), 'оливний фільтр')
      await user.click(screen.getByRole('button', { name: 'Знайти' }))

      expect(await screen.findByText('028115561E')).toBeInTheDocument()
      expect(lookupBody(fetchMock)).toEqual({
        vehicle: {
          make: 'AUDI',
          model: 'A4 (8D2, B5)',
          engine: '1.9 TDI',
          fuel: 'Дизель',
          powerKw: 66,
        },
        part: 'оливний фільтр',
        vehicleId: 4618,
      })
    })
  })

  describe('without the catalog', () => {
    it('explains that and offers manual entry of the vehicle', async () => {
      mockApi()
      render(<App />)

      expect(await screen.findByLabelText('Марка')).toBeInTheDocument()
      expect(screen.getByText(/Каталог недоступний/)).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Аналоги за OE-номером' })).not.toBeInTheDocument()
    })

    it('keeps the search button disabled until the required fields are filled', async () => {
      mockApi()
      render(<App />)
      const user = userEvent.setup()
      await user.type(await screen.findByLabelText('Марка'), 'Audi')
      await user.type(screen.getByLabelText('Модель'), 'A4')
      const button = screen.getByRole('button', { name: 'Знайти' })
      expect(button).toBeDisabled()

      await user.type(screen.getByLabelText('Що шукаємо'), 'оливний фільтр')

      expect(button).toBeEnabled()
    })

    it('searches and shows the candidates', async () => {
      const fetchMock = mockApi({ '/api/lookup': json(OUTCOME, 201) })
      render(<App />)

      await fillManualAndSubmit()

      expect(await screen.findByText('028115561E')).toBeInTheDocument()
      expect(lookupBody(fetchMock)).toEqual({
        vehicle: { make: 'Audi', model: 'A4' },
        part: 'оливний фільтр',
      })
    })

    it('shows a progress message while the search runs', async () => {
      mockApi({ '/api/lookup': () => new Promise(() => {}) })
      render(<App />)

      await fillManualAndSubmit()

      expect(await screen.findByText(/Шукаю в інтернеті/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Шукаю…' })).toBeDisabled()
    })

    it('shows an error message when the search fails', async () => {
      mockApi({ '/api/lookup': json({ message: 'x' }, 502) })
      render(<App />)

      await fillManualAndSubmit()

      expect(await screen.findByRole('alert')).toHaveTextContent(/недоступн/i)
    })

    it('says so when nothing reliable was found', async () => {
      mockApi({ '/api/lookup': json({ ...OUTCOME, candidates: [] }, 201) })
      render(<App />)

      await fillManualAndSubmit()

      expect(await screen.findByText(/Нічого надійного не знайдено/)).toBeInTheDocument()
    })

    it('warns when the search was cut short', async () => {
      mockApi({
        '/api/lookup': json(
          { ...OUTCOME, completed: false, note: 'Досягнуто ліміт кроків агента' },
          201,
        ),
      })
      render(<App />)

      await fillManualAndSubmit()

      await waitFor(() => expect(screen.getByText(/Досягнуто ліміт кроків/)).toBeInTheDocument())
      expect(screen.getByText(/Результат неповний/)).toBeInTheDocument()
    })
  })
})
