import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VehicleSelection } from '../api/catalog'
import { clearPartImageCache } from '../api/part-image'
import { PartBrowser } from './PartBrowser'

const SELECTION: VehicleSelection = {
  make: { id: 5, name: 'AUDI' },
  model: { id: 253, name: 'A4 (8D2, B5)', years: '' },
  vehicle: { id: 4618, name: 'AUDI A4 (8D2, B5) 1.9 TDI', years: '', engineCodes: [] },
}

const PRODUCTS = [
  { id: 7, name: 'Масляный фильтр', group: 'Смазывание', articleCount: 62 },
  { id: 260, name: 'Воздушный фильтр', group: 'Фильтр', articleCount: 80 },
  { id: 281, name: 'Тормозные колодки', group: 'Тормозная система', articleCount: 25 },
]

const PARTS = [
  { supplierId: 30, supplier: 'BOSCH', articleNumber: '0 451 103 346', oeNumbers: ['028 115 561 E'] },
  { supplierId: 4, supplier: 'MANN-FILTER', articleNumber: 'W 940/44', oeNumbers: [] },
]

function mockCatalog(overrides: Record<string, () => Response> = {}) {
  const routes: Record<string, () => Response> = {
    '/api/catalog/products?vehicleId=4618': () => Response.json(PRODUCTS),
    '/api/catalog/parts?vehicleId=4618&productId=7': () => Response.json(PARTS),
    ...overrides,
  }
  const fetchMock = vi.fn((url: string) => {
    const route = routes[url]
    return Promise.resolve(route ? route() : Response.json({ message: 'nf' }, { status: 404 }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('PartBrowser', () => {
  beforeEach(() => {
    clearPartImageCache()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('asks to choose a vehicle first when none is selected', () => {
    mockCatalog()
    render(<PartBrowser selection={null} />)

    expect(screen.getByText(/Виберіть авто/)).toBeInTheDocument()
  })

  it('loads the products of the chosen vehicle, grouped, with article counts', async () => {
    const fetchMock = mockCatalog()
    render(<PartBrowser selection={SELECTION} />)

    expect(await screen.findByRole('button', { name: /Смазывание/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Тормозная система/ })).toBeInTheDocument()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/catalog/products?vehicleId=4618')
  })

  it('opens a group to show its products', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<PartBrowser selection={SELECTION} />)

    await user.click(await screen.findByRole('button', { name: /Смазывание/ }))

    expect(screen.getByRole('button', { name: /Масляный фильтр/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Тормозные колодки/ })).not.toBeInTheDocument()
  })

  it('finds products by words typed in Ukrainian and opens the matching groups', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<PartBrowser selection={SELECTION} />)
    await screen.findByRole('button', { name: /Смазывание/ })

    await user.type(screen.getByLabelText('Пошук запчастини'), 'оливний фільтр')

    expect(screen.getByRole('button', { name: /Масляный фильтр/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Тормозные колодки/ })).not.toBeInTheDocument()
  })

  it('says so when the search matches nothing', async () => {
    mockCatalog()
    const user = userEvent.setup()
    render(<PartBrowser selection={SELECTION} />)
    await screen.findByRole('button', { name: /Смазывание/ })

    await user.type(screen.getByLabelText('Пошук запчастини'), 'телескоп')

    expect(screen.getByText(/Нічого не знайдено/)).toBeInTheDocument()
  })

  it('shows the articles that fit the vehicle, with the OE numbers they replace', async () => {
    const fetchMock = mockCatalog()
    const user = userEvent.setup()
    render(<PartBrowser selection={SELECTION} />)
    await user.type(await screen.findByLabelText('Пошук запчастини'), 'масл')

    await user.click(screen.getByRole('button', { name: /Масляный фильтр/ }))

    expect(await screen.findByText('0 451 103 346')).toBeInTheDocument()
    expect(screen.getByText('W 940/44')).toBeInTheDocument()
    expect(screen.getByText(/028 115 561 E/)).toBeInTheDocument()
    const catalogCalls = fetchMock.mock.calls
      .map(([url]) => url)
      .filter((url) => url.startsWith('/api/catalog'))
    expect(catalogCalls.at(-1)).toBe('/api/catalog/parts?vehicleId=4618&productId=7')
    expect(screen.getByRole('heading', { name: /Масляный фильтр/ })).toBeInTheDocument()
  })

  it('shows an approximate photo next to the number of an article', async () => {
    mockCatalog({
      '/api/part-image?brand=BOSCH&number=0%20451%20103%20346': () =>
        Response.json({ images: ['https://img.example.com/bosch.jpg'] }),
    })
    const user = userEvent.setup()
    render(<PartBrowser selection={SELECTION} />)
    await user.type(await screen.findByLabelText('Пошук запчастини'), 'масл')

    await user.click(screen.getByRole('button', { name: /Масляный фильтр/ }))

    const photo = await screen.findByRole('img', { name: /BOSCH 0 451 103 346/ })
    expect(photo).toHaveAttribute('src', 'https://img.example.com/bosch.jpg')
    expect(photo.closest('li')).toHaveTextContent('0 451 103 346')
  })

  it('says so when a product has no articles for this vehicle', async () => {
    mockCatalog({ '/api/catalog/parts?vehicleId=4618&productId=7': () => Response.json([]) })
    const user = userEvent.setup()
    render(<PartBrowser selection={SELECTION} />)
    await user.type(await screen.findByLabelText('Пошук запчастини'), 'масл')

    await user.click(screen.getByRole('button', { name: /Масляный фильтр/ }))

    expect(await screen.findByText(/немає артикулів/i)).toBeInTheDocument()
  })

  it('shows an error when the products cannot be loaded', async () => {
    mockCatalog({
      '/api/catalog/products?vehicleId=4618': () => Response.json({ message: 'x' }, { status: 502 }),
    })
    render(<PartBrowser selection={SELECTION} />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/тимчасово недоступний/i)
  })

  it('reloads when another vehicle is chosen and forgets the previous articles', async () => {
    const other: VehicleSelection = {
      ...SELECTION,
      vehicle: { ...SELECTION.vehicle, id: 4613 },
    }
    mockCatalog({
      '/api/catalog/products?vehicleId=4613': () =>
        Response.json([{ id: 9, name: 'Свеча зажигания', group: 'Зажигание', articleCount: 5 }]),
    })
    const user = userEvent.setup()
    const { rerender } = render(<PartBrowser selection={SELECTION} />)
    await user.type(await screen.findByLabelText('Пошук запчастини'), 'масл')
    await user.click(screen.getByRole('button', { name: /Масляный фильтр/ }))
    await screen.findByText('0 451 103 346')

    rerender(<PartBrowser selection={other} />)

    expect(await screen.findByRole('button', { name: /Зажигание/ })).toBeInTheDocument()
    expect(screen.queryByText('0 451 103 346')).not.toBeInTheDocument()
  })
})
