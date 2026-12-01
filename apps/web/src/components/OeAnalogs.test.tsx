import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { VehicleSelection } from '../api/catalog'
import { OeAnalogs } from './OeAnalogs'

const SELECTION: VehicleSelection = {
  make: { id: 5, name: 'AUDI' },
  model: { id: 253, name: 'A4 (8D2, B5)', years: '' },
  vehicle: { id: 4618, name: 'AUDI A4 (8D2, B5) 1.9 TDI', years: '', engineCodes: [] },
}

const ARTICLES = [
  { supplierId: 21, supplier: 'VALEO', articleNumber: '586015', fitsVehicle: false },
  { supplierId: 4, supplier: 'MANN-FILTER', articleNumber: 'W 940/44', fitsVehicle: true },
]

function mockCatalog(response: Promise<Response>) {
  const fetchMock = vi.fn((_url: string, _init?: RequestInit) => response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function search(oe: string) {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('OE-номер'), oe)
  await user.click(screen.getByRole('button', { name: 'Знайти аналоги' }))
}

describe('OeAnalogs', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('asks to choose a vehicle first when none is selected', () => {
    render(<OeAnalogs selection={null} />)

    expect(screen.getByText(/Виберіть авто/)).toBeInTheDocument()
  })

  it('keeps the search button disabled until an OE number is typed', async () => {
    render(<OeAnalogs selection={SELECTION} />)
    const button = screen.getByRole('button', { name: 'Знайти аналоги' })
    expect(button).toBeDisabled()

    await userEvent.setup().type(screen.getByLabelText('OE-номер'), '028115561E')

    expect(button).toBeEnabled()
  })

  it('searches with the chosen vehicle and lists fitting articles first', async () => {
    const fetchMock = mockCatalog(Promise.resolve(Response.json(ARTICLES)))
    render(<OeAnalogs selection={SELECTION} />)

    await search('028115561E')

    expect(await screen.findByText('W 940/44')).toBeInTheDocument()
    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/catalog/articles?oe=028115561E&vehicleId=4618',
    )
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('MANN-FILTER')
    expect(items[1]).toHaveTextContent('VALEO')
  })

  it('labels each article as fitting or not fitting the vehicle, in words', async () => {
    mockCatalog(Promise.resolve(Response.json(ARTICLES)))
    render(<OeAnalogs selection={SELECTION} />)

    await search('028115561E')

    expect(await screen.findByText('Підходить до авто')).toBeInTheDocument()
    expect(screen.getByText('Не підходить до цього авто')).toBeInTheDocument()
  })

  it('shows a neutral label when no vehicle was chosen', async () => {
    mockCatalog(
      Promise.resolve(
        Response.json([{ supplierId: 4, supplier: 'MANN-FILTER', articleNumber: 'W 940/44', fitsVehicle: null }]),
      ),
    )
    render(<OeAnalogs selection={null} />)

    await search('028115561E')

    expect(await screen.findByText('Сумісність не перевірено')).toBeInTheDocument()
  })

  it('says so when the catalog has no articles for the number', async () => {
    mockCatalog(Promise.resolve(Response.json([])))
    render(<OeAnalogs selection={SELECTION} />)

    await search('028115561E')

    expect(await screen.findByText(/немає артикулів/i)).toBeInTheDocument()
  })

  it('shows an error when the catalog fails', async () => {
    mockCatalog(Promise.resolve(Response.json({ message: 'x' }, { status: 502 })))
    render(<OeAnalogs selection={SELECTION} />)

    await search('028115561E')

    expect(await screen.findByRole('alert')).toHaveTextContent(/тимчасово недоступний/i)
  })
})
